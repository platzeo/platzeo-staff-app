/**
 * Date helpers for the staff app.
 *
 * "Today" and "now" are the restaurant's, not the device's: see lib/clock.ts.
 * `new Date().toISOString()` (UTC) flips to the next day at 22:00/23:00 CET,
 * and the device's own zone is wrong on a tablet that was never set up, so
 * neither is used for deciding which day it is.
 *
 * Dates travel as `YYYY-MM-DD` and times as `HH:MM`, both wall-clock values
 * without a zone. The formatters below only use a Date for the calendar
 * arithmetic of a plain date, never to shift it between zones.
 */
import { restaurantMinutesNow, restaurantTimeNow, restaurantToday, zonedParts } from './clock';

const pad = (n: number) => String(n).padStart(2, '0');

/** Format a Date's own calendar fields as YYYY-MM-DD. */
export function toLocalISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today in the restaurant as YYYY-MM-DD. */
export function todayISO(): string {
  return restaurantToday();
}

/** Current time in the restaurant as HH:MM. */
export function nowHHMM(): string {
  return restaurantTimeNow();
}

/** A plain date as a Date at noon, safe from DST edges. */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

/** `iso` plus `days` calendar days. */
export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
}

/** Minutes since midnight of an HH:MM(:SS) time. */
export function timeToMinutes(time: string | null | undefined): number {
  if (!time) return 0;
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** HH:MM of an HH:MM(:SS) time. */
export function formatTime(time: string | null | undefined): string {
  return time ? time.substring(0, 5) : '';
}

/**
 * Minutes from now until a reservation at `date` `time`, by the
 * restaurant's clock. Negative when it lies in the past.
 */
export function minutesUntil(date: string, time: string): number {
  const today = todayISO();
  const dayDiff = Math.round(
    (parseISODate(date).getTime() - parseISODate(today).getTime()) / 86_400_000,
  );
  return dayDiff * 1440 + timeToMinutes(time) - restaurantMinutesNow();
}

const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WEEKDAYS_SHORT = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

// Written out by hand instead of toLocaleDateString: the emulators and some
// tablets run with an English system locale, and the result then depends on
// which locale data the JS engine was built with.

/** "Do., 08.10.2026" */
export function formatDateLong(iso: string): string {
  const d = parseISODate(iso);
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** "Donnerstag, 8. Oktober" (with the year when `withYear`) */
export function formatDateFull(iso: string, withYear = false): string {
  const d = parseISODate(iso);
  const base = `${WEEKDAYS_LONG[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
  return withYear ? `${base} ${d.getFullYear()}` : base;
}

/** "08.10." */
export function formatDateShort(iso: string): string {
  const d = parseISODate(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
}

/** "Heute", "Morgen", "Gestern" or "Do., 08.10." */
export function formatDateRelative(iso: string): string {
  const today = todayISO();
  if (iso === today) return 'Heute';
  if (iso === addDays(today, 1)) return 'Morgen';
  if (iso === addDays(today, -1)) return 'Gestern';
  const d = parseISODate(iso);
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${formatDateShort(iso)}`;
}

/**
 * When a party sat down: `seatedAt` as the server records it (S3DB-03),
 * in the restaurant's zone. A server without that field, and a party seated
 * before it existed, has none: then the reserved date and time.
 */
export function seatedMoment(r: { date: string; time: string; seatedAt?: string | null }): {
  date: string;
  time: string;
} {
  if (r.seatedAt) {
    const at = new Date(r.seatedAt);
    if (!Number.isNaN(at.getTime())) return { date: instantToISODate(at), time: formatInstantTime(at) };
  }
  return { date: r.date, time: r.time };
}

/**
 * Since when a party sits: "seit 22:30 Uhr", for a party of the evening
 * before "seit gestern 22:30 Uhr", for an older one "seit Mi., 07.10.,
 * 22:30 Uhr". Pass the row: its `seatedAt` when the server sends one,
 * otherwise its reserved date and time.
 */
export function formatSince(r: { date: string; time: string; seatedAt?: string | null }): string {
  const { date, time } = seatedMoment(r);
  const today = todayISO();
  const at = `${formatTime(time)} Uhr`;
  if (date >= today) return `seit ${at}`;
  if (date === addDays(today, -1)) return `seit gestern ${at}`;
  const d = parseISODate(date);
  return `seit ${WEEKDAYS_SHORT[d.getDay()]}, ${formatDateShort(date)}, ${at}`;
}

/** An instant as "08.10.2026, 19:30" in the restaurant's zone. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '–';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '–';
  const p = zonedParts(d);
  return `${pad(p.day)}.${pad(p.month)}.${p.year}, ${pad(p.hour)}:${pad(p.minute)}`;
}

/** The time of day of an instant as "19:30" in the restaurant's zone. */
export function formatInstantTime(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  const p = zonedParts(d);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** The calendar date of an instant in the restaurant's zone, YYYY-MM-DD. */
export function instantToISODate(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const p = zonedParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}
