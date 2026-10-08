/**
 * What the last requests said about the connection to the server.
 *
 * `lib/api.ts` reports every outcome here. The offline banner reads the
 * state, and "Erneut versuchen" asks every mounted screen to load again.
 */
import { useSyncExternalStore } from 'react';

/** `offline`: no HTTP answer at all. `server`: the server answered 5xx. */
export type NetState = 'online' | 'offline' | 'server';

let state: NetState = 'online';
const stateListeners = new Set<() => void>();
const retryListeners = new Set<() => void>();

function setState(next: NetState) {
  if (state === next) return;
  const wasDown = state !== 'online';
  state = next;
  stateListeners.forEach((l) => l());
  // Back online: let every screen replace what it could not load.
  if (wasDown && next === 'online') retryListeners.forEach((l) => l());
}

export const netStatus = {
  get: () => state,
  reportSuccess: () => setState('online'),
  reportOffline: () => setState('offline'),
  reportServerError: () => setState('server'),
  subscribe(listener: () => void) {
    stateListeners.add(listener);
    return () => {
      stateListeners.delete(listener);
    };
  },
  /** Screens register their loader here; it runs on retry and on recovery. */
  onRetry(listener: () => void) {
    retryListeners.add(listener);
    return () => {
      retryListeners.delete(listener);
    };
  },
  /** The banner's "Erneut versuchen": every mounted screen loads again. */
  retry() {
    retryListeners.forEach((l) => l());
  },
};

export function useNetState(): NetState {
  return useSyncExternalStore(netStatus.subscribe, netStatus.get, netStatus.get);
}
