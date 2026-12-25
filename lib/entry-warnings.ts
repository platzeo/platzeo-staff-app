/**
 * What staff are told when they enter a reservation the booking page would
 * not take: a day the restaurant is closed, a time outside the opening
 * hours, a moment that has passed. The server accepts all three from staff
 * (a private party on the closed day, an entry made after the fact), so
 * these are warnings to confirm, not refusals.
 *
 * Same rules and sentences as web/lib/staff-entry-warnings.ts.
 */
import type { Shift, SpecialDay } from './api';
import { restaurantMinutesNow } from './clock';
import { addDays, parseISODate, todayISO } from './dates';
import { specialDayOn } from './day-facts';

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

/** More guests at one start time than the restaurant takes online: the kitchen gets them all at once. */
export function startLimitWarning(
  limit: { time: string; limit: number; guests: number } | null | undefined,
  partySize: number,
): string | null {
  if (!limit || limit.guests + partySize <= limit.limit) return null;
  return `Um ${limit.time} Uhr kommen damit ${limit.guests + partySize} Gäste. Online sind höchstens ${limit.limit} je Startzeit möglich.`;
}

export function entryWarnings(input: {
  date: string;
  time: string;
  /** null while the opening hours are not known: no statement about them. */
  shifts: Shift[] | null;
  /** Closed days and days with hours of their own around `date`. */
  specialDays?: readonly SpecialDay[];
}): string[] {
  const { date, time, shifts, specialDays = [] } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time)) return [];
  const out: string[] = [];
  const at = minutes(time);

  const today = todayISO();
  // A quarter of an hour of grace: the guest who is just being entered.
  if (date < today || (date === today && at < restaurantMinutesNow() - 15)) {
    out.push('Dieser Termin liegt in der Vergangenheit.');
  }

  // A closed day says more than the weekly hours of its weekday.
  const special = specialDayOn(specialDays, date);
  if (special && !special.hours) {
    const reason = special.note?.trim();
    out.push(`An diesem Tag ist das Restaurant geschlossen${reason ? ` (${reason})` : ''}.`);
    return out;
  }

  if (shifts || special) {
    const dow = weekday(date);
    const hoursOf = (day: string): { startTime: string; endTime: string }[] => {
      const own = specialDayOn(specialDays, day);
      if (own) return own.hours ?? [];
      return (shifts ?? []).filter((s) => s.isActive && s.dayOfWeek === weekday(day));
    };
    const todays = hoursOf(date);
    // A shift of the evening before that runs past midnight still counts.
    const lateNight = hoursOf(addDays(date, -1)).some((s) => at + 1440 < minutes(s.endTime));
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
