/**
 * What staff are told when they enter a reservation the booking page would
 * not take: a day the restaurant is closed, a time outside the opening
 * hours, a moment that has passed. The server accepts all three from staff
 * (a private party on the closed day, an entry made after the fact), so
 * these are warnings to confirm, not refusals.
 *
 * Same rules and sentences as web/lib/staff-entry-warnings.ts.
 */
import type { Shift } from './api';
import { restaurantMinutesNow } from './clock';
import { addDays, parseISODate, todayISO } from './dates';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

function minutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function clock(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Monday-based weekday of a YYYY-MM-DD string. */
function weekday(date: string): number {
  const js = parseISODate(date).getDay(); // 0 = Sunday
  return js === 0 ? 6 : js - 1;
}

export function entryWarnings(input: {
  date: string;
  time: string;
  /** null while the opening hours are not known: no statement about them. */
  shifts: Shift[] | null;
}): string[] {
  const { date, time, shifts } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time)) return [];
  const out: string[] = [];
  const at = minutes(time);

  const today = todayISO();
  // A quarter of an hour of grace: the guest who is just being entered.
  if (date < today || (date === today && at < restaurantMinutesNow() - 15)) {
    out.push('Dieser Termin liegt in der Vergangenheit.');
  }

  if (shifts) {
    const active = shifts.filter((s) => s.isActive);
    const dow = weekday(date);
    const todays = active.filter((s) => s.dayOfWeek === dow);
    // A shift of the evening before that runs past midnight still counts.
    const before = weekday(addDays(date, -1));
    const lateNight = active.some(
      (s) => s.dayOfWeek === before && minutes(s.endTime) > 1440 && at + 1440 < minutes(s.endTime),
    );
    const inside = todays.some((s) => at >= minutes(s.startTime) && at < minutes(s.endTime));
    if (!inside && !lateNight) {
      if (todays.length === 0) {
        out.push(`Am ${WEEKDAYS[dow]} ist das Restaurant laut Öffnungszeiten geschlossen.`);
      } else {
        const ranges = todays
          .slice()
          .sort((a, b) => minutes(a.startTime) - minutes(b.startTime))
          .map((s) => `${clock(minutes(s.startTime))}–${clock(minutes(s.endTime))}`)
          .join(', ');
        out.push(`${time.slice(0, 5)} Uhr liegt außerhalb der Öffnungszeiten (${ranges} Uhr).`);
      }
    }
  }
  return out;
}
