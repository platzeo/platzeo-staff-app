/**
 * Status changes of a reservation, shared by the detail view, the swipe
 * actions of the lists and the QR check-in: which change is offered for
 * which status and permission, the question before a cancellation or a
 * no-show, the request, and the feedback.
 */
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { api, guestName, isDeclined, type GuestNotified, ReservationStatus, statusLabel, UpcomingReservation, type UpdatedReservation } from './api';
import { useAuth } from './auth-context';
import { formatTime } from './dates';
import { messageFor } from './errors';
import { appEvents } from './events';
import { haptics } from './haptics';
import { PERMISSION } from './permissions';
import { toast } from './toast';

export const DONE_MESSAGE: Partial<Record<ReservationStatus, string>> = {
  confirmed: 'Reservierung bestätigt.',
  seated: 'Gast ist am Tisch.',
  completed: 'Besuch abgeschlossen.',
  cancelled: 'Reservierung abgesagt.',
  no_show: 'Als No-Show markiert.',
};

/** The words on the buttons. */
export const ACTION_LABEL: Partial<Record<ReservationStatus, string>> = {
  confirmed: 'Bestätigen',
  seated: 'An den Tisch',
  completed: 'Abschließen',
  cancelled: 'Absagen',
  no_show: 'No-Show',
};

/** The permission a change to `status` needs. */
export function permissionFor(status: ReservationStatus): string {
  return status === 'cancelled' ? PERMISSION.reservationsCancel : PERMISSION.reservationsStatus;
}

/**
 * The next step of a reservation (confirm, seat, complete), or null when
 * there is none.
 */
export function forwardStatus(current: ReservationStatus): ReservationStatus | null {
  if (current === 'pending') return 'confirmed';
  if (current === 'confirmed') return 'seated';
  if (current === 'seated') return 'completed';
  return null;
}

/** A reservation that can still be cancelled. */
export function canBeCancelled(current: ReservationStatus): boolean {
  return current === 'pending' || current === 'confirmed';
}

/**
 * Which status may follow which: the server's list
 * (`ALLOWED_TRANSITIONS` in web/app/api/admin/reservations/[id]/route.ts).
 * The forward steps are the life of a reservation; the backward ones exist
 * so a mis-tap can be taken back.
 */
const ALLOWED: Record<ReservationStatus, readonly ReservationStatus[]> = {
  pending: ['confirmed', 'cancelled', 'seated'],
  confirmed: ['seated', 'cancelled', 'no_show', 'pending'],
  seated: ['completed', 'confirmed'],
  completed: ['seated'],
  cancelled: ['confirmed', 'pending'],
  no_show: ['confirmed', 'seated'],
};

/** May a reservation go from `from` to `to`? */
export function canFollow(from: ReservationStatus, to: ReservationStatus): boolean {
  return ALLOWED[from]?.includes(to) ?? false;
}

/**
 * The way back the detail view offers for a status that was reached by
 * mistake, with the words on the button. Null when there is none.
 *
 * A cancelled request (declined by the restaurant, withdrawn by the guest or
 * run out) never was a reservation: the server takes it back to an open
 * request only, and answers 409 to "Bestätigt" (AO2-04).
 */
export function wayBack(
  current: ReservationStatus,
  request?: { declined?: boolean; withdrawn?: boolean; declinedAt?: string | null },
): { to: ReservationStatus; label: string } | null {
  switch (current) {
    case 'cancelled':
      if (request && isDeclined({ status: current, ...request })) return { to: 'pending', label: 'Ablehnung zurücknehmen' };
      if (request?.withdrawn) return { to: 'pending', label: 'Wieder als Anfrage öffnen' };
      return { to: 'confirmed', label: 'Absage zurücknehmen' };
    case 'no_show':
      return { to: 'confirmed', label: 'No-Show zurücknehmen' };
    case 'completed':
      return { to: 'seated', label: 'Wieder an den Tisch setzen' };
    case 'seated':
      return { to: 'confirmed', label: 'Doch noch nicht am Tisch' };
    default:
      return null;
  }
}

const NOTIFIED = ' Der Gast wurde per E-Mail informiert.';
/** What the guest was told, as a sentence after the result (S2CE-1). */
function toldSentence(notified: GuestNotified | undefined): string {
  if (!notified) return '';
  if (notified === 'unconfirmed') {
    return ' Der Gast wurde informiert, dass die Reservierung noch nicht bestätigt ist.';
  }
  return NOTIFIED;
}
/** Cancelling a request that was never confirmed turns it down. */
const DECLINED_MESSAGE = 'Anfrage abgelehnt.';

type Row = Pick<UpcomingReservation, 'id' | 'time' | 'partySize' | 'guest' | 'status'>;

/**
 * `change(reservation, status)` asks first where a slip would hurt
 * (cancelling tells the guest by e-mail, a no-show counts against them),
 * sends the change and reports the result, with "Rückgängig" in the
 * message where the server allows the way back. Resolves to the updated
 * row, or null when the user said no or the request failed.
 */
export function useReservationActions(onChanged?: (updated: UpdatedReservation) => void) {
  const { can } = useAuth();
  const [working, setWorking] = useState<{ id: string; status: ReservationStatus } | null>(null);

  const apply = useCallback(
    async (r: Row, status: ReservationStatus, isUndo = false): Promise<UpdatedReservation | null> => {
      setWorking({ id: r.id, status });
      try {
        const updated = await api.updateReservation(r.id, { status });
        haptics.success();
        const told = toldSentence(updated.guestNotified);
        if (isUndo) {
          toast.success(`Zurückgenommen: wieder „${statusLabel(status)}“.${told}`);
        } else {
          const previous = r.status;
          // Taking it back is itself a status change, and bringing a
          // cancelled reservation back is only offered to who may cancel.
          const undoable =
            canFollow(status, previous) &&
            can(PERMISSION.reservationsStatus) &&
            (status !== 'cancelled' || can(PERMISSION.reservationsCancel));
          const done = isDeclined(updated) ? DECLINED_MESSAGE : (DONE_MESSAGE[status] ?? 'Gespeichert.');
          toast.success(
            `${done}${told}`,
            undoable
              ? { label: 'Rückgängig', onPress: () => void apply({ ...r, status }, previous, true) }
              : undefined,
          );
        }
        appEvents.emit('reservations-changed');
        onChanged?.(updated);
        return updated;
      } catch (e) {
        haptics.warning();
        toast.error(messageFor(e, 'Die Änderung konnte nicht gespeichert werden.'));
        return null;
      } finally {
        setWorking(null);
      }
    },
    [onChanged, can],
  );

  const change = useCallback(
    (r: Row, status: ReservationStatus): Promise<UpdatedReservation | null> => {
      const who = `${guestName(r.guest)}, ${formatTime(r.time)} Uhr, ${r.partySize} Pers.`;
      if (status !== 'cancelled' && status !== 'no_show') return apply(r, status);
      return new Promise((resolve) => {
        const cancel = status === 'cancelled';
        // A request that waits for an answer is turned down, not cancelled:
        // the guest's mail says so too.
        const decline = cancel && r.status === 'pending';
        Alert.alert(
          decline ? 'Anfrage ablehnen?' : cancel ? 'Reservierung absagen?' : 'Als No-Show markieren?',
          who,
          [
            {
              text: decline ? 'Nicht ablehnen' : cancel ? 'Nicht absagen' : 'Abbrechen',
              style: 'cancel',
              onPress: () => resolve(null),
            },
            {
              text: decline ? 'Ablehnen' : cancel ? 'Absagen' : 'No-Show',
              style: 'destructive',
              onPress: () => resolve(apply(r, status)),
            },
          ],
          { cancelable: true, onDismiss: () => resolve(null) },
        );
      });
    },
    [apply],
  );

  return {
    change,
    working,
    /** May this device set `status`? */
    allowed: (status: ReservationStatus) => can(permissionFor(status)),
  };
}
