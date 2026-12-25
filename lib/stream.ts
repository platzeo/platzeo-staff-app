/**
 * The server's event stream (`GET /api/admin/stream`, Server-Sent Events).
 *
 * The stream says that something changed and which id; it never carries
 * content. This client turns each change into the app event the screens
 * already listen to (`lib/events.ts`), so they load their data again the
 * moment a colleague, a guest or another tablet changes something.
 *
 * - One connection per device, read with the streaming `fetch` of Expo
 *   (React Native has no EventSource).
 * - It reconnects with the id of the last event it saw. The server then
 *   says in `ready.resync` whether something was missed; if so, every
 *   screen loads again.
 * - No frame for 70 seconds (the server pings every 25): the connection is
 *   taken for dead and opened again.
 * - Failures back off 3 s, 6 s, 12 s ... up to 60 s.
 * - It stops while the app is in the background and catches up on return.
 * - While it is not open the screens poll at their own interval; while it
 *   is open they poll slowly (`lib/use-query.ts`, option `live`).
 *
 * Contract: `.full-pass/reports/staff-realtime-push.md`, part 1.
 */
import { useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { fetch as streamingFetch } from 'expo/fetch';
import { apiBase } from './config';
import { appEvents, type AppEvent } from './events';
import { netStatus } from './net-status';
import { getSessionToken } from './session-store';

/** The topics of the server this app has a use for. */
export type StreamTopic = 'reservation' | 'table' | 'resource' | 'guest' | 'settings';

/**
 * - `off`: not started (logged out, restaurant locked).
 * - `connecting`: a request is on its way, or the next try is scheduled.
 * - `open`: `ready` arrived; changes come in as they happen.
 * - `paused`: the app is in the background.
 * - `refused`: the server said 401 or 403. Nothing is tried again until
 *   the session or the rights of the device change.
 */
export type StreamState = 'off' | 'connecting' | 'open' | 'paused' | 'refused';

export interface StreamSnapshot {
  state: StreamState;
  /** Topics this device receives, as the last `ready` frame listed them. */
  topics: readonly string[];
}

interface Handlers {
  /**
   * The server ended the stream because the rights of the device changed,
   * refused it, or the restaurant's settings changed: read the session
   * again.
   */
  onAccessChanged: () => void;
}

const BACKOFF_START_MS = 3000;
const BACKOFF_MAX_MS = 60_000;
// The server pings every 25 s. Twice that and a margin without any frame
// means the connection is dead although nobody closed it.
const SILENCE_LIMIT_MS = 70_000;
// How long the first answer may take.
const CONNECT_TIMEOUT_MS = 15_000;
// A change often arrives as two or three frames (a seated guest: the
// reservation and the table). The screens are told once.
const EMIT_DELAY_MS = 250;

const TOPIC_EVENTS: Record<string, AppEvent | undefined> = {
  reservation: 'reservations-changed',
  table: 'tables-changed',
  resource: 'bookings-changed',
  guest: 'guests-changed',
};
const ALL_EVENTS: AppEvent[] = ['reservations-changed', 'tables-changed', 'bookings-changed', 'guests-changed', 'settings-changed'];

let snapshot: StreamSnapshot = { state: 'off', topics: [] };
const listeners = new Set<() => void>();

let handlers: Handlers | null = null;
let running = false;
/** Bumped for every new connection; an old one that still talks is ignored. */
let generation = 0;
let abort: AbortController | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let silenceTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let lastEventId: string | null = null;
/** False until the first `ready` since `start`. */
let everOpened = false;
let appStateSub: { remove: () => void } | null = null;
let netSub: (() => void) | null = null;
const pendingEvents = new Set<AppEvent>();
let emitTimer: ReturnType<typeof setTimeout> | null = null;

function log(...parts: unknown[]) {
  if (__DEV__) console.log('[stream]', ...parts);
}

function setSnapshot(state: StreamState, topics: readonly string[] = snapshot.topics) {
  if (snapshot.state === state && snapshot.topics === topics) return;
  if (snapshot.state !== state) log(state);
  snapshot = { state, topics };
  listeners.forEach((l) => l());
}

function queueEvent(event: AppEvent) {
  pendingEvents.add(event);
  if (emitTimer) return;
  emitTimer = setTimeout(() => {
    emitTimer = null;
    const events = [...pendingEvents];
    pendingEvents.clear();
    events.forEach((e) => appEvents.emit(e));
  }, EMIT_DELAY_MS);
}

function clearTimers() {
  if (retryTimer) clearTimeout(retryTimer);
  if (silenceTimer) clearTimeout(silenceTimer);
  retryTimer = null;
  silenceTimer = null;
}

function closeConnection() {
  generation += 1;
  clearTimers();
  abort?.abort();
  abort = null;
}

/** Try again after the pause that fits the number of failures in a row. */
function scheduleRetry(afterMs?: number) {
  if (!running || snapshot.state === 'paused') return;
  const backoff = Math.min(BACKOFF_START_MS * 2 ** Math.max(0, failures - 1), BACKOFF_MAX_MS);
  const delay = afterMs ?? backoff;
  setSnapshot('connecting');
  if (retryTimer) clearTimeout(retryTimer);
  log(`next try in ${Math.round(delay / 1000)} s`);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void connect();
  }, delay);
}

interface Frame {
  id: string | null;
  event: string;
  data: string;
}

/** Split what has arrived into complete frames; the rest stays in `buffer`. */
export function parseFrames(buffer: string): { frames: Frame[]; rest: string } {
  const frames: Frame[] = [];
  const text = buffer.replace(/\r\n?/g, '\n');
  let start = 0;
  for (;;) {
    const end = text.indexOf('\n\n', start);
    if (end === -1) break;
    const block = text.slice(start, end);
    start = end + 2;
    let id: string | null = null;
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      // A line that starts with a colon is a comment (the padding).
      if (!line || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'id') id = value;
      else if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (id !== null || data.length > 0) frames.push({ id, event, data: data.join('\n') });
  }
  return { frames, rest: text.slice(start) };
}

function parseData(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

/** Returns false when the server said goodbye and the loop should end. */
function handleFrame(frame: Frame): boolean {
  // A ping has no id on purpose: it must not move the place in the stream.
  if (frame.id !== null && frame.id !== '') lastEventId = frame.id;
  const data = parseData(frame.data);

  switch (frame.event) {
    case 'ready': {
      const topics = Array.isArray(data.topics) ? data.topics.filter((t): t is string => typeof t === 'string') : [];
      const first = !everOpened;
      everOpened = true;
      failures = 0;
      setSnapshot('open', topics);
      log(`ready, resync ${data.resync === true}, topics ${topics.join(',')}`);
      // Missed something, or loaded before the stream was open: every
      // screen loads once more. A load that is still running is joined.
      if (data.resync === true || first) ALL_EVENTS.forEach(queueEvent);
      return true;
    }
    case 'ping':
      return true;
    case 'bye': {
      log(`bye, ${String(data.reason)}`);
      if (data.reason === 'access-changed') handlers?.onAccessChanged();
      return false;
    }
    case 'settings':
      queueEvent('settings-changed');
      // The platform may have locked or released the restaurant: the session says so.
      handlers?.onAccessChanged();
      return true;
    default: {
      const appEvent = TOPIC_EVENTS[frame.event];
      if (appEvent) {
        log(`${frame.event} ${String(data.action ?? '')}`);
        queueEvent(appEvent);
      }
      return true;
    }
  }
}

function armSilenceTimer(gen: number) {
  if (silenceTimer) clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => {
    if (gen !== generation) return;
    log('no frame for 70 s, reconnecting');
    closeConnection();
    failures += 1;
    scheduleRetry(0);
  }, SILENCE_LIMIT_MS);
}

async function connect() {
  if (!running || snapshot.state === 'paused') return;
  closeConnection();
  const gen = generation;
  const controller = new AbortController();
  abort = controller;
  setSnapshot('connecting');

  const token = await getSessionToken().catch(() => null);
  if (gen !== generation) return;
  if (!token) {
    setSnapshot('refused', []);
    return;
  }

  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
    Authorization: `Bearer ${token}`,
    'Cache-Control': 'no-cache',
  };
  if (lastEventId) headers['Last-Event-ID'] = lastEventId;

  const connectTimer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
  let byeSeen = false;
  try {
    const res = await streamingFetch(`${apiBase()}/api/admin/stream`, { headers, signal: controller.signal });
    clearTimeout(connectTimer);
    if (gen !== generation) return;

    if (res.status === 401 || res.status === 403) {
      // The session is gone, the restaurant is locked, or the device reads
      // nothing. The session route knows which; nothing is tried again
      // until its answer changes (see `retryIfRefused`).
      log(`refused with ${res.status}`);
      setSnapshot('refused', []);
      handlers?.onAccessChanged();
      return;
    }
    if (res.status !== 200 || !res.body) {
      // 429: an older connection of this device is still counted. 503: the
      // server cannot listen for events right now. Both say when to return.
      const retryAfter = Number(res.headers.get('retry-after'));
      failures += 1;
      log(`status ${res.status}`);
      scheduleRetry(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 120_000) : undefined);
      return;
    }

    armSilenceTimer(gen);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (gen !== generation) return;
      if (done) break;
      armSilenceTimer(gen);
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseFrames(buffer);
      buffer = parsed.rest;
      for (const frame of parsed.frames) {
        if (!handleFrame(frame)) byeSeen = true;
      }
      if (byeSeen) break;
    }
  } catch (err) {
    clearTimeout(connectTimer);
    if (gen !== generation) return;
    log('connection lost', err instanceof Error ? err.message : '');
  }

  if (gen !== generation) return;
  closeConnection();
  if (byeSeen) {
    // The server closed on purpose (15 minutes are over, or the rights
    // changed): open the next connection at once.
    scheduleRetry(0);
  } else {
    failures += 1;
    scheduleRetry();
  }
}

function onAppState(state: AppStateStatus) {
  if (!running) return;
  if (state === 'active') {
    if (snapshot.state !== 'paused') return;
    // Back in front: connect with the last id. `ready.resync` says whether
    // the screens have to load again.
    failures = 0;
    setSnapshot('connecting');
    void connect();
  } else if (snapshot.state !== 'refused') {
    closeConnection();
    setSnapshot('paused');
  }
}

export const eventStream = {
  /** Open the stream and keep it open. Returns the function that stops it. */
  start(next: Handlers): () => void {
    handlers = next;
    if (!running) {
      running = true;
      failures = 0;
      everOpened = false;
      appStateSub = AppState.addEventListener('change', onAppState);
      // The connection is back (the offline banner went away): do not wait
      // for the rest of the pause.
      netSub = netStatus.onRetry(() => {
        if (running && snapshot.state === 'connecting' && retryTimer) {
          failures = 0;
          scheduleRetry(0);
        }
      });
      if (AppState.currentState === 'active') void connect();
      else setSnapshot('paused');
    }
    return () => eventStream.stop();
  },

  /** Close the stream and forget the place in it (logout, locked). */
  stop() {
    if (!running) return;
    running = false;
    handlers = null;
    closeConnection();
    appStateSub?.remove();
    appStateSub = null;
    netSub?.();
    netSub = null;
    lastEventId = null;
    pendingEvents.clear();
    setSnapshot('off', []);
  },

  /** The session or the rights changed: a refused stream may work now. */
  retryIfRefused() {
    if (!running || snapshot.state !== 'refused') return;
    failures = 0;
    if (AppState.currentState === 'active') void connect();
    else setSnapshot('paused');
  },

  get: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/**
 * True while the stream is open and delivers every topic in `topics` to
 * this device. A screen then hears of changes at once and only polls as a
 * safety net.
 */
export function useStreamCovers(topics: readonly StreamTopic[] | undefined): boolean {
  const current = useSyncExternalStore(eventStream.subscribe, eventStream.get, eventStream.get);
  if (!topics || topics.length === 0) return false;
  return current.state === 'open' && topics.every((t) => current.topics.includes(t));
}
