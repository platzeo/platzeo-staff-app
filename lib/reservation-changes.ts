/**
 * Two devices, one reservation. Every change carries the `revision` that was
 * on the screen. When somebody else changed the same thing since, the server
 * answers 409 RESERVATION_CHANGED with the reservation as it is now. This
 * turns that answer into lines a host can decide on.
 */
import { Alert } from 'react-native';
import { statusLabel, tableLabel, isDeclined, guestName, type Reservation, type Table } from './api';
import { formatDateLong, formatTime } from './dates';
import { ApiError } from './errors';
import { tablesOf } from './table-party';

/** The reservation as it is now, when the server refused a change because of somebody else's. */
export function changedMeanwhile(err: unknown): Reservation | null {
  if (!(err instanceof ApiError) || err.code !== 'RESERVATION_CHANGED') return null;
  return (err.body?.reservation as Reservation | undefined) ?? null;
}

type Shown = Pick<Reservation, 'date' | 'time' | 'partySize' | 'status' | 'table'> &
  Partial<Pick<Reservation, 'tableId' | 'combinedTableIds' | 'notes' | 'occasion' | 'declined' | 'declinedAt'>>;

function where(r: Shown, tables: readonly Pick<Table, 'id' | 'name'>[]): string {
  const names = tablesOf(r)
    .map((id) => tables.find((t) => t.id === id)?.name ?? (id === r.table?.id ? r.table?.name : undefined))
    .filter((n): n is string => !!n);
  return names.length ? names.map(tableLabel).join(' + ') : 'kein Tisch';
}

/** What is different, one line each: "Uhrzeit: 19:00 → 20:00". */
export function differences(before: Shown, after: Shown, tables: readonly Pick<Table, 'id' | 'name'>[] = []): string[] {
  const lines: string[] = [];
  const compare = (label: string, from: string, to: string) => {
    if (from !== to) lines.push(`${label}: ${from} → ${to}`);
  };
  const status = (r: Shown) => (isDeclined(r) ? 'Abgelehnt' : statusLabel(r.status));
  compare('Status', status(before), status(after));
  compare('Datum', formatDateLong(before.date), formatDateLong(after.date));
  compare('Uhrzeit', formatTime(before.time), formatTime(after.time));
  compare('Personen', String(before.partySize), String(after.partySize));
  if (tablesOf(before).sort().join() !== tablesOf(after).sort().join()) {
    lines.push(`Tisch: ${where(before, tables)} → ${where(after, tables)}`);
  }
  if (before.occasion !== undefined) compare('Anlass', before.occasion || 'keiner', after.occasion || 'keiner');
  // In full: whoever saves their own note over it has to have read this one.
  if (before.notes !== undefined && (before.notes ?? '') !== (after.notes ?? '')) {
    lines.push(after.notes ? `Notizen jetzt: „${after.notes}“` : 'Notizen gelöscht');
  }
  return lines;
}

/**
 * Says what a colleague changed and asks whether to go on. `again` is what
 * the button says ("Trotzdem absagen"); without it there is nothing left to
 * decide. Resolves to true when the host wants the change anyway.
 */
export function askAfterChange(before: Shown, now: Reservation, again: string | null, tables?: readonly Table[]): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      'Inzwischen geändert',
      [guestName(now.guest), ...differences(before, now, tables)].join('\n'),
      again
        ? [
            { text: 'Abbrechen', style: 'cancel', onPress: () => resolve(false) },
            { text: again, onPress: () => resolve(true) },
          ]
        : [{ text: 'OK', onPress: () => resolve(false) }],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
