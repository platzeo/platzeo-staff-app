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
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';
import { ApiError, messageFor } from './errors';
import { netStatus } from './net-status';
import { toast } from './toast';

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
  /** Set to false to hold the query back (a sheet that is closed). */
  enabled?: boolean;
}

export function useQuery<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[],
  { refreshMs, enabled = true }: Options = {},
): QueryResult<T> {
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
  const loadedAt = useRef(0);
  const focused = useIsFocused();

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

  const reload = useCallback(() => {
    // One request at a time per query: a poll that fires while a slow load
    // is still running joins it instead of stacking up.
    if (inFlight.current) return inFlight.current;
    const p = run(false).finally(() => {
      if (inFlight.current === p) inFlight.current = null;
    });
    inFlight.current = p;
    return p;
  }, [run]);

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
    hasData.current = false;
    setDataState(undefined);
    setStale(false);
    setError(null);
    setOffline(false);
    setStatus('loading');
    if (!enabled) return;
    reload();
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
