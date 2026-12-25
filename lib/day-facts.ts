/**
 * What is special about a day: closed, or open at other times than usual,
 * with the reason the restaurant wrote ("Heiligabend", "Betriebsferien").
 * Same rules and words as web/lib/calendar-closures.ts.
 */
import { api, type SpecialDay } from './api';
import { useAuth } from './auth-context';
import { parseISODate } from './dates';
import { useAppEvent } from './events';
import { PERMISSION } from './permissions';
import { useQuery } from './use-query';

const length = (d: SpecialDay) => parseISODate(d.endDate).getTime() - parseISODate(d.startDate).getTime();

/** The entry that decides about `date`: the shorter one, of two equally long ones the closed one. */
export function specialDayOn(entries: readonly SpecialDay[], date: string): SpecialDay | null {
  const found = entries.filter((e) => e.startDate <= date && date <= e.endDate);
  found.sort(
    (a, b) =>
      length(a) - length(b) ||
      Number(!!a.hours) - Number(!!b.hours) ||
      a.startDate.localeCompare(b.startDate) ||
      a.id.localeCompare(b.id),
  );
  return found[0] ?? null;
}

/** "26:00" is two o'clock in the night. */
function clock(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** "Geschlossen: Betriebsferien", "Sonderöffnung: Heiligabend, 11:00–14:00 Uhr" */
export function specialDayText(day: SpecialDay): string {
  const parts = [
    day.note?.trim(),
    day.hours?.length ? `${day.hours.map((h) => `${clock(h.startTime)}–${clock(h.endTime)}`).join(', ')} Uhr` : '',
  ].filter(Boolean);
  return [day.hours ? 'Sonderöffnung' : 'Geschlossen', parts.join(', ')].filter(Boolean).join(': ');
}

/** The special days of a range. Empty while they load and for a device that may not read them. */
export function useSpecialDays(from: string, to: string, enabled = true): SpecialDay[] {
  const { can } = useAuth();
  const query = useQuery(() => api.specialDays(from, to), [from, to], {
    enabled: enabled && can(PERMISSION.settingsRead),
  });
  useAppEvent('settings-changed', query.reload);
  return query.data ?? [];
}
