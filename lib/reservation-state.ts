/**
 * What a reservation waits for, and for whom. A pending reservation is not
 * always a request: its guest may still be paying, may not have clicked the
 * link in the mail, or may have been offered a table from the waitlist. In
 * those cases there is nothing for the restaurant to confirm.
 */
import { isDeclined, statusLabel, type Reservation, type ReservationStatus, type UpcomingReservation } from './api';
import { paymentWords, untilLabel } from './payment-words';

type Row = Pick<UpcomingReservation, 'status' | 'waitingFor' | 'offeredUntil' | 'guestComingAt' | 'changeRequest' | 'payment'>;

export type Waiting = 'offer' | 'payment' | 'verification' | 'request' | null;

export function waitingFor(r: Row): Waiting {
  if (r.status !== 'pending') return null;
  if (r.offeredUntil) return 'offer';
  if (r.waitingFor === 'payment' || r.waitingFor === 'verification') return r.waitingFor;
  return 'request';
}

/** The guest has to act: no "Bestätigen", no "Verspätet". */
export function waitsForGuest(r: Row): boolean {
  const waiting = waitingFor(r);
  return waiting === 'offer' || waiting === 'payment';
}

/** Counted and listed under "Offen": the restaurant has to answer. */
export function needsAnswer(r: Row): boolean {
  return !!r.changeRequest || (r.status === 'pending' && !waitsForGuest(r));
}

/** The word next to a reservation. */
export function stateLabel(r: Row & Partial<Pick<Reservation, 'declined' | 'declinedAt'>>): string {
  if (isDeclined(r)) return 'Abgelehnt';
  const waiting = waitingFor(r);
  if (waiting === 'offer') return 'Angeboten';
  if (waiting === 'payment') return 'Wartet auf Zahlung';
  if (r.changeRequest) return 'Möchte ändern';
  if (r.status === 'confirmed' && r.guestComingAt) return 'Hat zugesagt';
  return statusLabel(r.status);
}

/** The status whose colour it gets: a guest who wants to change waits like a request. */
export const colorStatus = (r: Row): ReservationStatus => (r.changeRequest ? 'pending' : r.status);

/** Who has to do what, when the word is not enough. Null: nothing to add. */
export function waitingSentence(r: Row): string | null {
  switch (waitingFor(r)) {
    case 'offer':
      return `Wartet auf den Gast bis ${untilLabel(r.offeredUntil!)}`;
    case 'payment':
      return r.payment ? paymentWords(r.payment) : 'Der Gast bezahlt gerade';
    case 'verification':
      return 'E-Mail-Adresse noch nicht bestätigt';
    default:
      return null;
  }
}

/** The next step of a reservation (confirm, seat, complete), or null when there is none. */
export function nextStep(r: Row): ReservationStatus | null {
  if (r.status === 'pending') return waitsForGuest(r) ? null : 'confirmed';
  if (r.status === 'confirmed') return 'seated';
  if (r.status === 'seated') return 'completed';
  return null;
}
