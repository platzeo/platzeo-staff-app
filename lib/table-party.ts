/**
 * Which party belongs to a table right now: the one that sits there, and the
 * next one that is still to come today. The table's detail and the drag on
 * the floor plan (SB-03) read the same answer.
 */
import { guestName, tableLabel, type Reservation, type Table } from './api';
import { formatTime, nowHHMM, todayISO } from './dates';

/** The tables a reservation holds: its table and, for a combination, the others. */
export function tablesOf(r: Pick<Reservation, 'tableId' | 'combinedTableIds' | 'table'>): string[] {
  const ids = new Set<string>();
  const main = r.tableId ?? r.table?.id ?? null;
  if (main) ids.add(main);
  for (const id of r.combinedTableIds ?? []) ids.add(id);
  return [...ids];
}

export function partiesAtTable(
  tableId: string,
  reservations: readonly Reservation[],
  now = nowHHMM(),
  today = todayISO(),
): { current: Reservation | null; next: Reservation | null } {
  const forTable = reservations
    .filter((r) => tablesOf(r).includes(tableId))
    .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));
  // The party that has been sitting longest, also one of the evening before.
  const current = forTable.find((r) => r.status === 'seated') ?? null;
  const next =
    forTable.find(
      (r) => r.date === today && (r.status === 'confirmed' || r.status === 'pending') && formatTime(r.time) >= now,
    ) ?? null;
  return { current, next };
}

/** The party a drag from this table moves: the one at the table, or else the next one. */
export function movableParty(tableId: string, reservations: readonly Reservation[]): Reservation | null {
  const { current, next } = partiesAtTable(tableId, reservations);
  return current ?? next;
}

/** "Tisch 3" or "Tisch 3 + 4" for the tables a reservation holds. */
export function tablesLabel(ids: readonly string[], tables: readonly Pick<Table, 'id' | 'name'>[]): string {
  const names = ids.map((id) => tables.find((t) => t.id === id)?.name).filter((n): n is string => !!n);
  if (names.length === 0) return 'ohne Tisch';
  if (names.length === 1) return tableLabel(names[0]);
  return `Tisch ${names.join(' + ')}`;
}

/** "Müller, 19:30 Uhr, 4 Pers." */
export function partyLine(r: Pick<Reservation, 'guest' | 'time' | 'partySize'>): string {
  return `${guestName(r.guest)}, ${formatTime(r.time)} Uhr, ${r.partySize} Pers.`;
}
