/**
 * Moving a party to another table by dragging it on the floor plan (SB-03).
 *
 * The move is the same request as "Zeit, Tisch oder Notizen ändern": a PATCH
 * of the reservation's tables, so the server runs the same checks (no double
 * booking, a seated party not onto a table where somebody sits or that is
 * marked or blocked, S3FL-02) and refuses with the reason. Before it the app
 * asks, after it the toast offers "Rückgängig", which puts the party back on
 * the tables it had, combination included.
 */
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { api, tableLabel, type Reservation, type Table } from './api';
import { ApiError, messageFor } from './errors';
import { appEvents } from './events';
import { haptics } from './haptics';
import { askAfterChange, changedMeanwhile } from './reservation-changes';
import { partyLine, tablesLabel, tablesOf } from './table-party';
import { toast } from './toast';

/** What the question before the move says about the new table. */
export function moveWarnings(party: Pick<Reservation, 'partySize' | 'status'>, to: Table): string[] {
  const out: string[] = [];
  if (party.partySize > to.maxCapacity) {
    out.push(`${tableLabel(to.name)} hat Platz für höchstens ${to.maxCapacity} Personen.`);
  }
  if (party.status === 'seated' && to.status !== 'free') {
    out.push(`${tableLabel(to.name)} ist gerade nicht frei.`);
  }
  return out;
}

export function usePartyMove(tables: readonly Table[], onMoved?: () => void) {
  const [moving, setMoving] = useState<string | null>(null);

  const send = useCallback(
    async (party: Reservation, ids: string[], undo: string[] | null): Promise<boolean> => {
      setMoving(party.id);
      try {
        const updated = await api.updateReservation(party.id, {
          tableId: ids[0] ?? null,
          ...(ids.length > 1 ? { combinedTableIds: ids } : {}),
          revision: party.revision,
        });
        haptics.success();
        appEvents.emit('reservations-changed');
        onMoved?.();
        const where = tablesLabel(ids, tables);
        if (undo) {
          toast.success(`Umgesetzt an ${where}.`, {
            label: 'Rückgängig',
            onPress: () => void send(
                { ...party, tableId: ids[0] ?? null, combinedTableIds: ids, revision: updated.revision },
                undo,
                null,
              ),
          });
        } else {
          toast.success(`Zurückgenommen: wieder an ${where}.`);
        }
        return true;
      } catch (e) {
        haptics.warning();
        const now = changedMeanwhile(e);
        if (now || (e instanceof ApiError && e.kind === 'conflict')) appEvents.emit('reservations-changed');
        if (!now) {
          toast.error(messageFor(e, 'Die Gruppe konnte nicht umgesetzt werden.'));
          return false;
        }
        // Somebody else moved or changed the party since the plan was drawn.
        const open = ['pending', 'confirmed', 'seated'].includes(now.status);
        const goOn = await askAfterChange(
          party,
          now,
          open && !tablesOf(now).includes(ids[0]) ? `Trotzdem an ${tablesLabel(ids, tables)}` : null,
          tables,
        );
        return goOn ? send(now, ids, tablesOf(now)) : false;
      } finally {
        setMoving(null);
      }
    },
    [tables, onMoved],
  );

  /** Asks, then moves `party` from where it sits to `to`. */
  const move = useCallback(
    (party: Reservation, from: Table, to: Table) => {
      const before = tablesOf(party);
      if (before.includes(to.id)) return;
      const warnings = moveWarnings(party, to);
      const seated = party.status === 'seated';
      Alert.alert(
        seated ? 'An einen anderen Tisch setzen?' : 'Tisch der Reservierung ändern?',
        [
          partyLine(party),
          `Von ${tablesLabel(before.length ? before : [from.id], tables)} an ${tableLabel(to.name)}.`,
          ...warnings,
        ].join('\n'),
        [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Umsetzen', onPress: () => void send(party, [to.id], before) },
        ],
        { cancelable: true },
      );
    },
    [send, tables],
  );

  return { move, moving };
}
