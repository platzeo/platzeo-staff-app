import { useCallback, useState } from 'react';
import { api, tableLabel, tableStatusLabel, type Table, type TableStatus } from './api';
import { messageFor } from './errors';
import { appEvents } from './events';
import { haptics } from './haptics';
import { toast } from './toast';

/**
 * Change a table's status from any screen that shows the table sheet.
 * `onUpdated` gets the table as the server stored it.
 */
export function useTableStatus(onUpdated: (table: Table) => void) {
  const [working, setWorking] = useState(false);

  const changeStatus = useCallback(
    async (id: string, status: TableStatus) => {
      setWorking(true);
      try {
        const updated = await api.setTableStatus(id, status);
        haptics.success();
        onUpdated(updated);
        // Setting a table to "Frei" completes the party that sat there.
        appEvents.emit('reservations-changed');
        // Say whose visit that was, also on a screen that did not know the
        // party (one seated on an earlier day, with an older server).
        const visits = updated.completedVisits;
        const ended = visits.length
          ? ` Besuch von ${visits.map((v) => v.guestName).join(' und ')} abgeschlossen.`
          : '';
        toast.success(`${tableLabel(updated.name)}: ${tableStatusLabel(updated.status)}.${ended}`);
      } catch (e) {
        haptics.warning();
        toast.error(messageFor(e, 'Der Tischstatus konnte nicht geändert werden.'));
      } finally {
        setWorking(false);
      }
    },
    [onUpdated],
  );

  return { changeStatus, working };
}
