/**
 * "Tische im Blick" on Start: the things at the tables that need someone's
 * attention right now, worked out from today's reservations and the table
 * list the app already loads.
 *
 * - `overtime`: a party sits longer than its reservation was planned for
 * - `needed`:   a table with guests is booked again within the next minutes
 * - `late`:     a guest has not arrived a quarter of an hour after the time
 * - `blocked`:  a table is marked "Gesperrt"
 *
 * The server keeps a table's status in step with the party seated at it
 * (web/lib/table-state.ts), so the app does not second-guess a table that
 * is "Besetzt": staff may have marked it by hand for guests without a
 * reservation.
 *
 * "Waiting for the bill" is not here: the server has no such state for a
 * table or a reservation (see the findings of staff round 2).
 */
import { guestName, tableLabel, type Reservation, type Table } from './api';
import { waitsForGuest } from './reservation-state';
import { formatSince, formatTime, minutesUntil, seatedMoment } from './dates';

export type TableAlertKind = 'overtime' | 'needed' | 'late' | 'blocked';

export interface TableAlert {
  key: string;
  kind: TableAlertKind;
  title: string;
  detail: string;
  /** What a tap opens. */
  reservationId?: string;
  tableId?: string;
}

/** Planned length of a visit when the reservation does not carry one. */
const DEFAULT_DURATION_MIN = 120;
/** A guest counts as late after this many minutes. */
export const LATE_AFTER_MIN = 15;
/** Warn this long before a table with guests is needed again. */
export const NEEDED_WITHIN_MIN = 20;

const ORDER: Record<TableAlertKind, number> = { needed: 0, overtime: 1, late: 2, blocked: 3 };

function duration(min: number): string {
  if (min < 60) return `${min} Min.`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

function tablesOf(r: Reservation): string[] {
  const ids = new Set<string>();
  if (r.table?.id) ids.add(r.table.id);
  if (r.tableId) ids.add(r.tableId);
  for (const id of r.combinedTableIds ?? []) ids.add(id);
  return [...ids];
}

function persons(n: number): string {
  return n === 1 ? '1 Person' : `${n} Personen`;
}

/**
 * The alerts for today. `reservations` are today's and the parties still
 * seated from an earlier day, `tables` all tables;
 * pass an empty table list when the device may not see tables.
 */
export function tableAlerts(reservations: Reservation[], tables: Table[]): TableAlert[] {
  const alerts: TableAlert[] = [];
  const tableName = new Map(tables.map((t) => [t.id, t.name]));
  const nameOf = (r: Reservation) => {
    const ids = tablesOf(r);
    const names = ids.map((id) => tableName.get(id)).filter((n): n is string => !!n);
    if (names.length) return names.map((n) => tableLabel(n)).join(' + ');
    return r.table ? tableLabel(r.table.name) : 'Ohne Tisch';
  };

  const seated = reservations.filter((r) => r.status === 'seated');
  const waiting = reservations.filter((r) => r.status === 'confirmed' || r.status === 'pending');

  for (const r of seated) {
    // Since the party sat down when the server says so (S3DB-03).
    const since = seatedMoment(r);
    const sitting = -minutesUntil(since.date, since.time);
    const planned = r.durationMinutes ?? DEFAULT_DURATION_MIN;
    const ids = tablesOf(r);

    // The next party for one of this party's tables.
    const next = waiting
      .filter((w) => tablesOf(w).some((id) => ids.includes(id)))
      .map((w) => ({ w, inMin: minutesUntil(w.date, w.time) }))
      .filter((x) => x.inMin <= NEEDED_WITHIN_MIN)
      .sort((a, b) => a.inMin - b.inMin)[0];

    if (next) {
      alerts.push({
        key: `needed-${r.id}`,
        kind: 'needed',
        title: `${nameOf(r)} wird um ${formatTime(next.w.time)} Uhr gebraucht`,
        detail: `Am Tisch: ${guestName(r.guest)} ${formatSince(r)}. Danach: ${guestName(
          next.w.guest,
        )}, ${persons(next.w.partySize)}.`,
        reservationId: r.id,
        tableId: ids[0],
      });
    } else if (sitting > planned) {
      alerts.push({
        key: `overtime-${r.id}`,
        kind: 'overtime',
        title: `${nameOf(r)} ist seit ${duration(sitting)} besetzt`,
        detail: `${guestName(r.guest)}, ${persons(r.partySize)}. Geplant: ${duration(planned)}`,
        reservationId: r.id,
        tableId: ids[0],
      });
    }
  }

  for (const r of waiting) {
    // Still paying, or a table offered from the waitlist: nobody is late yet.
    if (waitsForGuest(r)) continue;
    const overdue = -minutesUntil(r.date, r.time);
    if (overdue < LATE_AFTER_MIN) continue;
    alerts.push({
      key: `late-${r.id}`,
      kind: 'late',
      title: `${guestName(r.guest)} ist ${duration(overdue)} überfällig`,
      detail: `${formatTime(r.time)} Uhr, ${persons(r.partySize)}, ${nameOf(r)}.`,
      reservationId: r.id,
    });
  }

  for (const t of tables) {
    if (t.status === 'maintenance') {
      alerts.push({
        key: `blocked-${t.id}`,
        kind: 'blocked',
        title: `${tableLabel(t.name)} ist gesperrt`,
        detail: 'Der Tisch wird bei Walk-ins und neuen Reservierungen nicht vorgeschlagen.',
        tableId: t.id,
      });
    }
  }

  return alerts.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}
