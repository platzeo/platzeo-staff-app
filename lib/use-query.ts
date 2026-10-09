/**
 * Loads data for a screen and keeps track of what the screen should show:
 *
 * - `loading`: first load, nothing to show yet (draw skeletons)
 * - `error`:   first load failed, nothing to show (draw the error state)
 * - `ready`:   there is data. `stale` is true when the latest reload failed,
 *              so the data on screen may be old (the offline banner says so).
 *
 * A reload never throws data away: a failed poll keeps the list on screen.
 * Every mounted query loads again when the banner's "Erneut versuchen" is
 * pressed and when the connection comes back.
 *
 * Polling only runs while the screen is in front. The tab navigator keeps
 * every visited screen mounted; without this, six screens kept asking the
 * server in the background (the floor plan alone sent seven requests every
 * ten seconds). A screen that comes back into view reloads when its data is
 * older than half its interval.
 *
 * A query that names the topics of the server's event stream it depends on
 * (`live`) is told about changes the moment they happen (`lib/stream.ts`
 * emits the app events the screens reload on). While the stream is open and
 * carries those topics, the poll is only a safety net and runs every five
 * minutes; while it is not, the screen polls at `refreshMs` as before.
 *
 * `reload` only asks the server for a screen that is in front. The tab
 * navigator keeps every visited screen mounted and all of them listen for
 * the same changes: one "Gast erschienen" in the dashboard made five visited
 * screens send 38 requests within 2.5 seconds. A screen that is not in front
 * remembers that its data is old and loads when it comes back into view.
 * Calls that arrive together (one change is often two events, a reservation
 * and its table) are answered by one load.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';
import { ApiError, messageFor } from './errors';
import { netStatus } from './net-status';
import { useStreamCovers, type StreamTopic } from './stream';
import { toast } from './toast';

/** The poll of a query whose changes arrive over the event stream. */
export const LIVE_REFRESH_MS = 5 * 60_000;
/** Reloads asked for within this time are one request. */
const COALESCE_MS = 120;

export type QueryStatus = 'loading' | 'error' | 'ready';

export interface QueryResult<T> {
  data: T | undefined;
  status: QueryStatus;
  /** Sentence for the error state. Only set while `status` is `error`. */
  error: string | null;
  /** True when the first load failed for lack of a connection. */
  offline: boolean;
  /** The latest reload failed; `data` is from an earlier load. */
  stale: boolean;
  /** Pull-to-refresh is running. */
  refreshing: boolean;
  /** Reload quietly (after a write, from a poll). Never rejects. */
  reload: () => Promise<void>;
  /** Reload from a user gesture: sets `refreshing`, shows a toast on failure. */
  refresh: () => Promise<void>;
  /** Replace the data locally, e.g. with the row a write returned. */
  setData: (next: T | ((prev: T | undefined) => T)) => void;
}

interface Options {
  /** Reload this often while the app is in the foreground. */
  refreshMs?: number;
  /**
   * Topics of the event stream that cover this data. While the stream
   * delivers all of them, the query polls every five minutes instead.
   */
  live?: readonly StreamTopic[];
  /** Set to false to hold the query back (a sheet that is closed). */
  enabled?: boolean;
}

export function useQuery<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[],
  { refreshMs: fallbackMs, live, enabled = true }: Options = {},
): QueryResult<T> {
  const covered = useStreamCovers(live);
  const refreshMs = fallbackMs && covered ? Math.max(fallbackMs, LIVE_REFRESH_MS) : fallbackMs;
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [status, setStatus] = useState<QueryStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  // Bumped whenever the deps change, so an answer for old deps is dropped.
  const generation = useRef(0);
  const hasData = useRef(false);
  const inFlight = useRef<Promise<void> | null>(null);
  // A reload was asked for while one was running: its answer may be older
  // than the change that asked, so one more follows.
  const again = useRef(false);
  const loadedAt = useRef(0);
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  // A reload was asked for while the screen was behind another one.
  const missed = useRef(false);
  // A reload that waits a moment for others to join it.
  const scheduled = useRef<Promise<void> | null>(null);

  const run = useCallback(async (byUser: boolean) => {
    const gen = generation.current;
    try {
      const result = await fetcherRef.current();
      if (gen !== generation.current) return;
      hasData.current = true;
      loadedAt.current = Date.now();
      setDataState(result);
      setStatus('ready');
      setError(null);
      setOffline(false);
      setStale(false);
    } catch (err) {
      if (gen !== generation.current) return;
      const message = messageFor(err, 'Die Daten konnten nicht geladen werden.');
      if (hasData.current) {
        setStale(true);
        if (byUser) toast.error(message);
      } else {
        setStatus('error');
        setError(message);
        setOffline(err instanceof ApiError && err.isConnectionProblem);
      }
    }
  }, []);

  /** Load now. One request at a time per query. */
  const start = useCallback((): Promise<void> => {
    const gen = generation.current;
    const p: Promise<void> = run(false).finally(() => {
      if (inFlight.current !== p) return;
      inFlight.current = null;
      if (again.current && gen === generation.current) {
        again.current = false;
        return reloadRef.current();
      }
    });
    inFlight.current = p;
    return p;
  }, [run]);

  const reload = useCallback((): Promise<void> => {
    // Behind another screen: nobody looks at this data. Load it when the
    // screen is in front again (the focus effect below).
    if (!focusedRef.current && hasData.current) {
      missed.current = true;
      return Promise.resolve();
    }
    // A poll or a change that arrives while a load is still running joins
    // it instead of stacking up; one more load follows, because the answer
    // on its way may be older than the change.
    if (inFlight.current) {
      again.current = true;
      return inFlight.current;
    }
    // Wait a moment, so that the calls of one burst share one load.
    if (scheduled.current) return scheduled.current;
    const gen = generation.current;
    const p = new Promise<void>((resolve) => {
      setTimeout(() => {
        if (scheduled.current === p) scheduled.current = null;
        if (gen !== generation.current) resolve();
        else if (inFlight.current) {
          again.current = true;
          resolve(inFlight.current);
        } else resolve(start());
      }, COALESCE_MS);
    });
    scheduled.current = p;
    return p;
  }, [start]);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    if (!hasData.current) {
      setStatus('loading');
      setError(null);
    }
    try {
      await run(true);
    } finally {
      setRefreshing(false);
    }
  }, [run]);

  // First load, and again whenever the deps change.
  useEffect(() => {
    generation.current += 1;
    inFlight.current = null;
    scheduled.current = null;
    again.current = false;
    missed.current = false;
    hasData.current = false;
    setDataState(undefined);
    setStale(false);
    setError(null);
    setOffline(false);
    setStatus('loading');
    if (!enabled) return;
    // The first load does not wait.
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  // The offline banner's retry, and the moment the connection is back.
  useEffect(() => {
    if (!enabled) return;
    return netStatus.onRetry(() => {
      if (!hasData.current) {
        setStatus('loading');
        setError(null);
      }
      reload();
    });
  }, [enabled, reload]);

  // In front again after a change that was not loaded.
  useEffect(() => {
    if (!enabled || !focused || !missed.current) return;
    missed.current = false;
    reload();
  }, [enabled, focused, reload]);

  // Polling, paused while the app is in the background or the screen is
  // behind another one.
  useEffect(() => {
    if (!enabled || !refreshMs || !focused) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer) timer = setInterval(reload, refreshMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    // Back in view with old data: catch up now instead of at the next tick.
    if (loadedAt.current && Date.now() - loadedAt.current > refreshMs / 2) reload();
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        reload();
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [enabled, refreshMs, focused, reload]);

  const setData = useCallback((next: T | ((prev: T | undefined) => T)) => {
    hasData.current = true;
    setDataState((prev) => (typeof next === 'function' ? (next as (p: T | undefined) => T)(prev) : next));
    setStatus('ready');
  }, []);

  return { data, status, error, offline, stale, refreshing, reload, refresh, setData };
}
