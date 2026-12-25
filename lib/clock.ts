/**
 * The restaurant's clock.
 *
 * The server keeps every reservation as a date and a wall-clock time in the
 * restaurant's time zone (Europe/Berlin, `DEFAULT_TIMEZONE` in
 * web/lib/dates.ts). A tablet whose time zone or clock is wrong would
 * otherwise show the wrong day, so:
 *
 * - "now" is the device clock corrected by the server's `Date` response
 *   header (lib/api.ts calls `noteServerTime` for every answer), and
 * - date and time of day are read in the restaurant's zone, not the
 *   device's.
 */

export const RESTAURANT_TIME_ZONE = zone();

/** The emulator runs move the evening to where it is right now (.github/workflows/emulator.yml). Metro drops the branch from a release. */
function zone(): string {
  if (__DEV__) return process.env.EXPO_PUBLIC_TIME_ZONE || 'Europe/Berlin';
  return 'Europe/Berlin';
}

// Ignore differences below this: the Date header has a resolution of one
// second and the answer spent some time on the wire.
const MIN_SKEW_MS = 30_000;

let skewMs = 0;

/** Called with the `Date` header of every server answer. */
export function noteServerTime(header: string | null | undefined, receivedAt = Date.now()) {
  if (!header) return;
  const serverMs = Date.parse(header);
  if (!Number.isFinite(serverMs)) return;
  const diff = serverMs - receivedAt;
  skewMs = Math.abs(diff) >= MIN_SKEW_MS ? diff : 0;
}

/** Difference between server and device clock in ms (0 when they agree). */
export function clockSkewMs() {
  return skewMs;
}

/** Current instant as the server sees it. */
export function serverNow(): Date {
  return new Date(Date.now() + skewMs);
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
}

let formatter: Intl.DateTimeFormat | null | undefined;

function getFormatter() {
  if (formatter !== undefined) return formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: RESTAURANT_TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    });
  } catch {
    // No time zone data on this engine: fall back to the device's zone.
    formatter = null;
  }
  return formatter;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Calendar fields of an instant in the restaurant's time zone. */
export function zonedParts(at: Date = serverNow()): ZonedParts {
  const fmt = getFormatter();
  if (fmt) {
    try {
      const parts: Record<string, string> = {};
      for (const p of fmt.formatToParts(at)) parts[p.type] = p.value;
      const hour = Number(parts.hour) % 24;
      const out = {
        year: Number(parts.year),
        month: Number(parts.month),
        day: Number(parts.day),
        hour,
        minute: Number(parts.minute),
        weekday: WEEKDAYS.indexOf(parts.weekday),
      };
      if (Object.values(out).every((n) => Number.isFinite(n) && n >= 0)) return out;
    } catch {
      // fall through to the device's zone
    }
  }
  return {
    year: at.getFullYear(),
    month: at.getMonth() + 1,
    day: at.getDate(),
    hour: at.getHours(),
    minute: at.getMinutes(),
    weekday: at.getDay(),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Today in the restaurant, as YYYY-MM-DD. */
export function restaurantToday(): string {
  const p = zonedParts();
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Minutes since midnight in the restaurant, now. */
export function restaurantMinutesNow(): number {
  const p = zonedParts();
  return p.hour * 60 + p.minute;
}

/** Wall-clock time in the restaurant, now, as HH:MM. */
export function restaurantTimeNow(): string {
  const p = zonedParts();
  return `${pad(p.hour)}:${pad(p.minute)}`;
}
