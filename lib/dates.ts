/**
 * Date helpers for the staff app.
 *
 * All "today" logic must use the device's local clock, not UTC:
 * `new Date().toISOString()` flips to the next day at 22:00/23:00 CET,
 * which made the dashboard and reservation list show tomorrow's bookings
 * during late service. The tablets live in the restaurant, so the local
 * time zone is the restaurant's time zone.
 */

/** Format a Date as YYYY-MM-DD using the local time zone. */
export function toLocalISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/** Today's date as YYYY-MM-DD in the device's local time zone. */
export function todayISO(): string {
  return toLocalISODate(new Date());
}
