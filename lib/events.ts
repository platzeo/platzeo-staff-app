/**
 * App-wide "this changed, load it again" signals between screens that do
 * not share a parent. Every screen that shows one of these kinds of data
 * registers its `reload` with `useAppEvent`, so there is one call per
 * screen that refetches its list:
 *
 * - `reservations-changed`: a reservation was created or its status changed.
 *   Start, Reservierungen, Kalender, Tische, Raumplan, Schichtübergabe and
 *   the number on the Reservierungen tab reload.
 * - `tables-changed`: a table's status changed. Start, Tische and Raumplan
 *   reload.
 * - `bookings-changed`: an activity booking changed. Aktivitäten and
 *   Raumplan reload.
 * - `guests-changed`: a guest was edited. Gäste reloads.
 * - `settings-changed`: opening hours, special days, the rules of the
 *   restaurant or the sale of vouchers changed in the browser. What the app
 *   knows of them loads again.
 * - `open-reservation`: a deep link asked for a reservation; Reservierungen
 *   opens the one that waits in `peekPendingReservation()`.
 *
 * Today the app emits them after its own writes. A server event stream
 * (round 3) only has to call `appEvents.emit(...)` for the matching event
 * to refresh every screen that is mounted.
 */
import { useEffect, useRef } from 'react';

export type AppEvent =
  | 'reservations-changed'
  | 'tables-changed'
  | 'bookings-changed'
  | 'guests-changed'
  | 'settings-changed'
  | 'open-reservation';

const listeners: Record<AppEvent, Set<(payload?: string) => void>> = {
  'reservations-changed': new Set(),
  'tables-changed': new Set(),
  'bookings-changed': new Set(),
  'guests-changed': new Set(),
  'settings-changed': new Set(),
  'open-reservation': new Set(),
};

export const appEvents = {
  emit(event: AppEvent, payload?: string) {
    listeners[event].forEach((l) => l(payload));
  },
  on(event: AppEvent, listener: (payload?: string) => void): () => void {
    listeners[event].add(listener);
    return () => {
      listeners[event].delete(listener);
    };
  },
};

/** Run `listener` whenever `event` is emitted while the component is mounted. */
export function useAppEvent(event: AppEvent, listener: (payload?: string) => unknown) {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => appEvents.on(event, (payload) => void ref.current(payload)), [event]);
}

/**
 * A reservation that a deep link asked for. Reservierungen takes it when
 * the screen comes into view, which also works after a login in between.
 * A route parameter did not survive the way through the login reliably.
 */
let pendingReservationId: string | null = null;

export function setPendingReservation(id: string | null) {
  pendingReservationId = id;
}

/** The reservation that waits to be opened, without taking it. */
export function peekPendingReservation(): string | null {
  return pendingReservationId;
}
