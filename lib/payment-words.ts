/**
 * How the card or deposit of a reservation stands, in the words of the web
 * admin (web/lib/payments/words.ts). Collecting and giving back stay there;
 * the app shows the state and marks a deposit as taken off the bill.
 */
import type { PaymentBrief } from './api';
import { formatDateRelative, formatInstantTime, instantToISODate, todayISO } from './dates';

/** "80 €", "12,50 €" */
export function formatEuro(cents: number): string {
  const amount = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
  return `${amount}\u00a0€`;
}

/** Inside a sentence: "19:40 Uhr", on another day "morgen, 12:00 Uhr" or "Mo., 28.12., 12:00 Uhr". */
export function untilLabel(instant: string): string {
  const day = instantToISODate(instant);
  const time = `${formatInstantTime(instant)} Uhr`;
  if (day === todayISO()) return time;
  return `${formatDateRelative(day).replace(/^(Morgen|Gestern)$/, (word) => word.toLowerCase())}, ${time}`;
}

export function paymentWords(p: PaymentBrief): string {
  const [amount, of] = [formatEuro(p.amount), formatEuro(p.stateAmount)];
  switch (p.state) {
    case 'paying':
      if (p.kind === 'ticket') return `Der Gast bezahlt gerade ${amount}`;
      return p.kind === 'card' ? 'Der Gast hinterlegt gerade eine Karte' : `Der Gast zahlt gerade ${amount} an`;
    case 'invited': {
      const until = p.until ? `, Zeit bis ${untilLabel(p.until)}` : '';
      return p.kind === 'card' ? `Wartet auf die Karte des Gastes${until}` : `Wartet auf ${amount} vom Gast${until}`;
    }
    case 'card':
      return `Karte hinterlegt, bis ${amount}`;
    case 'deposit':
      return p.deducted ? `${of} angezahlt, von der Rechnung abgezogen` : `${of} angezahlt, bei der Rechnung abziehen`;
    case 'ticket':
      return `${of} bezahlt`;
    case 'kept':
      return p.kind === 'ticket' ? `${of} bezahlt, nicht erstattet` : `Anzahlung von ${of} einbehalten`;
    case 'collecting':
      return `Gebühr von ${of} wird eingezogen`;
    case 'waits_for_guest':
      return `Gebühr von ${of}: wartet auf den Gast${p.until ? ` bis ${untilLabel(p.until)}` : ''}`;
    case 'collected':
      return `Gebühr von ${of} eingezogen`;
    case 'not_collected':
      return `Gebühr von ${of} nicht eingezogen`;
    case 'refund_sent':
      return `Erstattung von ${of} veranlasst`;
    case 'refunded':
      return p.refunded < p.paid ? `${of} von ${formatEuro(p.paid)} erstattet` : `${of} erstattet`;
    case 'refund_failed':
      return `Erstattung von ${of} fehlgeschlagen`;
    case 'disputed':
      return `${of} vom Gast bei der Bank beanstandet`;
    case 'dispute_lost':
      return `${of} nach Beanstandung an den Gast zurückgebucht`;
    case 'released':
      return 'Karte gelöscht, nichts berechnet';
    case 'missing':
      return p.kind === 'card' ? 'Ohne hinterlegte Karte angenommen' : 'Ohne Anzahlung angenommen';
  }
}

/** For a row of the list: what the host needs at the door. Null: nothing. */
export function paymentShort(p: PaymentBrief | null | undefined): string | null {
  if (!p) return null;
  switch (p.state) {
    case 'card':
      return `Karte bis ${formatEuro(p.amount)}`;
    case 'deposit':
      return p.deducted ? 'Anzahlung abgezogen' : `${formatEuro(p.stateAmount)} angezahlt`;
    case 'waits_for_guest':
      return `Gebühr von ${formatEuro(p.stateAmount)} noch nicht bezahlt`;
    // The row says it as what it waits for (lib/reservation-state.ts).
    case 'paying':
    case 'invited':
    case 'released':
      return null;
    case 'missing':
      return p.kind === 'card' ? 'Keine Karte' : 'Keine Anzahlung';
    default:
      return paymentWords(p);
  }
}

/**
 * What a cancellation does with a card or deposit. `mayKeep`: the free period
 * is over, so the restaurant decides whether the money goes back.
 */
export function onCancel(p: PaymentBrief | null | undefined): { text: string; mayKeep: boolean } | null {
  if (!p || (p.state !== 'card' && p.state !== 'deposit' && p.state !== 'ticket')) return null;
  const amount = formatEuro(p.kind === 'card' ? p.amount : p.stateAmount);
  const free = p.freeUntil ?? p.deadline;
  const late = !!free && Date.now() > Date.parse(free);
  if (!late) {
    return { mayKeep: false, text: p.kind === 'card' ? 'Die hinterlegte Karte wird gelöscht.' : `Der Gast bekommt ${amount} zurück.` };
  }
  return {
    mayKeep: true,
    text:
      p.kind === 'card'
        ? `Die kostenlose Frist ist abgelaufen. Karte behalten (bis ${amount} möglich) oder löschen?`
        : `Die kostenlose Frist ist abgelaufen. ${amount} behalten oder zurückgeben?`,
  };
}
