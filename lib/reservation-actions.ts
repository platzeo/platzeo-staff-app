/**
 * Status changes of a reservation, shared by the detail view, the swipe
 * actions of the lists and the QR check-in: which change is offered for
 * which status and permission, the question before a cancellation or a
 * no-show, the request, and the feedback.
 */
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import {
  api,
  guestName,
  isDeclined,
  type GuestNotified,
  ReservationStatus,
  statusLabel,
  UpcomingReservation,
  type UpdatedReservation,
} from './api';
import { useAuth } from './auth-context';
import { formatTime } from './dates';
import { ApiError, messageFor } from './errors';
import { appEvents } from './events';
import { haptics } from './haptics';
import { onCancel } from './payment-words';
import { PERMISSION } from './permissions';
import { askAfterChange, changedMeanwhile } from './reservation-changes';
import { waitingFor, waitsForGuest } from './reservation-state';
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

/** Offered in a list: a table offered from the waitlist and a running payment end in the detail, which says what happens. */
export function canBeCancelled(r: UpcomingReservation): boolean {
  return (r.status === 'pending' && !waitsForGuest(r)) || r.status === 'confirmed';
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

/** After a yes that needs a card or a deposit. */
export const waitsForPayment = (hasTable: boolean) =>
  `Zugesagt. Der Gast hat per E-Mail einen Link bekommen, um Karte oder Anzahlung zu hinterlegen.${
    hasTable ? ' Bis dahin ist der Tisch gehalten.' : ' Ein Tisch ist noch nicht gewählt.'
  }`;

/** After somebody else changed the reservation: the button that goes on. */
const AGAIN: Partial<Record<ReservationStatus, string>> = {
  pending: 'Trotzdem öffnen',
  confirmed: 'Trotzdem bestätigen',
  seated: 'Trotzdem an den Tisch',
  completed: 'Trotzdem abschließen',
  cancelled: 'Trotzdem absagen',
  no_show: 'Trotzdem No-Show',
};

type Row = UpcomingReservation;
interface Extra {
  isUndo?: boolean;
  /** After the free period: keep the deposit, or the right to a fee. */
  keepPayment?: boolean;
}

/** Asks with the given answers; the value of the pressed one, or null. */
export function ask<T>(title: string, text: string, no: string, yes: { text: string; value: T }[]): Promise<T | null> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      text,
      [
        { text: no, style: 'cancel', onPress: () => resolve(null) },
        ...yes.map((y) => ({ text: y.text, style: 'destructive' as const, onPress: () => resolve(y.value) })),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * `change(reservation, status)` asks first where a slip would hurt
 * (cancelling tells the guest by e-mail, a no-show counts against them),
 * sends the change and reports the result, with "Rückgängig" in the
 * message where the server allows the way back. When a colleague was
 * faster, it says what changed and asks whether to go on. Resolves to the
 * updated row, or null when the user said no or the request failed.
 */
export function useReservationActions(onChanged?: (updated: UpdatedReservation) => void) {
  const { can } = useAuth();
  const [working, setWorking] = useState<{ id: string; status: ReservationStatus } | null>(null);

  const apply = useCallback(
    async (r: Row, status: ReservationStatus, extra: Extra = {}): Promise<UpdatedReservation | null> => {
      setWorking({ id: r.id, status });
      try {
        const updated = await api.updateReservation(r.id, {
          status,
          revision: r.revision,
          keepPayment: extra.keepPayment,
        });
        haptics.success();
        const told = toldSentence(updated.guestNotified);
        if (status === 'confirmed' && updated.waitingFor === 'payment') {
          // The yes is given, the reservation is not confirmed before the guest has paid.
          toast.success(waitsForPayment(!!updated.tableId));
        } else if (updated.offerEnded) {
          toast.success('Angebot zurückgezogen. Der Gast steht wieder auf der Warteliste.');
        } else if (extra.isUndo) {
          toast.success(`Zurückgenommen: wieder „${statusLabel(status)}“.${told}`);
        } else {
          const previous = r.status;
          // Taking it back is itself a status change, and bringing a
          // cancelled reservation back is only offered to who may cancel.
          // Money that went back does not return with it.
          const moneyLeft = status === 'cancelled' && !!onCancel(r.payment) && !extra.keepPayment;
          const undoable =
            canFollow(status, previous) &&
            !waitsForGuest(r) &&
            !moneyLeft &&
            can(PERMISSION.reservationsStatus) &&
            (status !== 'cancelled' || can(PERMISSION.reservationsCancel));
          const done = isDeclined(updated) ? DECLINED_MESSAGE : (DONE_MESSAGE[status] ?? 'Gespeichert.');
          toast.success(
            `${done}${told}`,
            undoable
              ? {
                  label: 'Rückgängig',
                  onPress: () => void apply({ ...r, status, revision: updated.revision }, previous, { isUndo: true }),
                }
              : undefined,
          );
        }
        appEvents.emit('reservations-changed');
        onChanged?.(updated);
        return updated;
      } catch (e) {
        haptics.warning();
        const now = changedMeanwhile(e);
        // What is on the screen is old either way.
        if (now || (e instanceof ApiError && (e.kind === 'conflict' || e.kind === 'not_found'))) {
          appEvents.emit('reservations-changed');
        }
        if (!now) {
          toast.error(messageFor(e, 'Die Änderung konnte nicht gespeichert werden.'));
          return null;
        }
        setWorking(null);
        const possible = canFollow(now.status, status) && (status === 'cancelled' || !waitsForGuest(now));
        const goOn = await askAfterChange(r, now, possible ? (AGAIN[status] ?? 'Trotzdem speichern') : null);
        return goOn ? apply(now, status, extra) : null;
      } finally {
        setWorking(null);
      }
    },
    [onChanged, can],
  );

  const change = useCallback(
    async (r: Row, status: ReservationStatus): Promise<UpdatedReservation | null> => {
      const who = `${guestName(r.guest)}, ${formatTime(r.time)} Uhr, ${r.partySize} Pers.`;
      if (status === 'no_show') {
        const yes = await ask('Als No-Show markieren?', who, 'Abbrechen', [{ text: 'No-Show', value: true }]);
        return yes ? apply(r, status) : null;
      }
      if (status !== 'cancelled') return apply(r, status);

      const waiting = waitingFor(r);
      if (waiting === 'offer') {
        const yes = await ask('Angebot zurückziehen?', `${who}\nDer Gast bleibt auf der Warteliste.`, 'Abbrechen', [
          { text: 'Zurückziehen', value: true },
        ]);
        return yes ? apply(r, status) : null;
      }
      if (waiting === 'payment') {
        const invited = r.payment?.state === 'invited';
        const yes = await ask(
          invited ? 'Zusage zurücknehmen?' : 'Reservierung absagen?',
          invited
            ? `${who}\nDer Tisch wird frei.`
            : `${who}\nDer Gast bezahlt gerade. Der Tisch wird frei, und was schon bezahlt ist, geht zurück.`,
          invited ? 'Abbrechen' : 'Nicht absagen',
          [{ text: invited ? 'Zurücknehmen' : 'Absagen', value: true }],
        );
        return yes ? apply(r, status) : null;
      }
      if (r.status === 'pending') {
        // A request is turned down, not cancelled: the guest's mail says so too.
        const yes = await ask('Anfrage ablehnen?', who, 'Nicht ablehnen', [{ text: 'Ablehnen', value: true }]);
        return yes ? apply(r, status) : null;
      }
      const money = onCancel(r.payment);
      const text = [who, money?.text].filter(Boolean).join('\n');
      if (money?.mayKeep) {
        const card = r.payment?.kind === 'card';
        const keep = await ask('Reservierung absagen?', text, 'Nicht absagen', [
          { text: card ? 'Karte löschen' : 'Zurückgeben', value: 'back' },
          { text: 'Behalten', value: 'keep' },
        ]);
        return keep ? apply(r, status, { keepPayment: keep === 'keep' }) : null;
      }
      const yes = await ask('Reservierung absagen?', text, 'Nicht absagen', [{ text: 'Absagen', value: true }]);
      return yes ? apply(r, status) : null;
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
