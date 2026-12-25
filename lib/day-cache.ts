/**
 * Today's reservations as they were loaded last, in a file on the device, so
 * the day stays readable without a connection, also after a restart of the
 * app. Only ever today's list, without e-mail addresses. It goes when the
 * session ends, and it is not read any more on another day, for another
 * restaurant or after 24 hours, the time a device may work without the
 * server (MAX_OFFLINE_MS in lib/auth.ts).
 *
 * What is written here is described in app/(admin)/privacy.tsx.
 */
import { useSyncExternalStore } from 'react';
import { File, Paths } from 'expo-file-system';
import { api, type Reservation } from './api';
import { serverNow } from './clock';
import { todayISO } from './dates';
import { debugLog } from './debug-log';
import { ApiError } from './errors';
import { getSessionToken, onSessionCleared } from './session-store';

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface Stored {
  restaurantId: string;
  date: string;
  /** When the server sent the list (ISO instant). */
  at: string;
  rows: Reservation[];
}

const file = () => new File(Paths.document, 'day.json');

/** When the day on the screen is from. */
let at: string | null = null;
const listeners = new Set<() => void>();
function setAt(next: string | null) {
  if (at === next) return;
  at = next;
  listeners.forEach((l) => l());
}

export function useDayLoadedAt(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => at,
    () => at,
  );
}

function withoutAddress(r: Reservation): Reservation {
  return r.guest ? { ...r, guest: { ...r.guest, email: null } } : r;
}

function drop() {
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch (e) {
    debugLog('warn', 'day', `the stored day could not be deleted: ${String(e)}`);
  }
  setAt(null);
}
onSessionCleared(drop);

async function store(restaurantId: string, date: string, rows: Reservation[]) {
  const now = serverNow().toISOString();
  setAt(now);
  // Logged out while the answer was on its way: nothing may be left behind.
  if (!(await getSessionToken())) return drop();
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify({ restaurantId, date, at: now, rows: rows.map(withoutAddress) } satisfies Stored));
  } catch (e) {
    debugLog('warn', 'day', `the day could not be stored: ${String(e)}`);
  }
}

async function read(restaurantId: string): Promise<Stored | null> {
  try {
    const f = file();
    if (!f.exists) return null;
    const stored = JSON.parse(await f.text()) as Stored;
    const age = serverNow().getTime() - Date.parse(stored.at);
    if (stored.restaurantId !== restaurantId || stored.date !== todayISO() || !(age < MAX_AGE_MS)) {
      drop();
      return null;
    }
    return stored;
  } catch {
    drop();
    return null;
  }
}

/** The server cannot be asked right now; a refusal is an answer. */
const unreachable = (e: unknown) => e instanceof ApiError && (e.isConnectionProblem || e.kind === 'server');

/** For what a screen can do without while the server is away: null instead of an error. */
export const orNull = <T,>(request: Promise<T>): Promise<T | null> =>
  request.catch((e: unknown) => {
    if (unreachable(e)) return null;
    throw e;
  });

/** Today with the parties still seated from an earlier day: from the server, else as last loaded. */
export async function loadToday(restaurantId: string): Promise<Reservation[]> {
  const date = todayISO();
  try {
    const rows = await api.reservationsByDate(date, { withSeated: true });
    await store(restaurantId, date, rows);
    return rows;
  } catch (e) {
    const stored = unreachable(e) ? await read(restaurantId) : null;
    if (!stored) throw e;
    setAt(stored.at);
    return stored.rows;
  }
}

/** One reservation: from the server, else as it was in the day's list. */
export async function loadReservation(restaurantId: string, id: string): Promise<Reservation> {
  try {
    return await api.reservation(id);
  } catch (e) {
    const row = unreachable(e) ? (await read(restaurantId))?.rows.find((r) => r.id === id) : null;
    if (!row) throw e;
    return row;
  }
}
