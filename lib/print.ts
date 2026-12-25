/**
 * Printing through the system print dialog (expo-print): the reservation
 * list of a day and the shift handover. The page is plain black on white
 * HTML built here; nothing is sent anywhere but to the printer the user
 * picks.
 */
import * as Print from 'expo-print';
import { guestName, tableLabel, type UpcomingReservation } from './api';
import { stateLabel } from './reservation-state';
import { formatDateFull, formatDateRelative, formatDateTime, formatTime } from './dates';
import { messageFor } from './errors';
import { serverNow } from './clock';
import { toast } from './toast';

/** Text as it may stand inside HTML. Guest names and notes are typed by people. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STYLE = `
  @page { margin: 14mm; }
  body { font-family: sans-serif; color: #000; font-size: 11pt; }
  h1 { font-size: 16pt; margin: 0 0 2mm; }
  h2 { font-size: 12pt; margin: 6mm 0 2mm; }
  p.meta { margin: 0 0 5mm; color: #333; font-size: 10pt; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 9pt; border-bottom: 1.5pt solid #000; padding: 1.5mm 2mm 1.5mm 0; }
  td { border-bottom: 0.5pt solid #999; padding: 1.8mm 2mm 1.8mm 0; vertical-align: top; }
  td.num, th.num { text-align: right; }
  td.note { font-size: 9.5pt; color: #222; }
  ul { margin: 0; padding-left: 5mm; }
  li { margin-bottom: 1mm; }
  dl { display: grid; grid-template-columns: auto 1fr; column-gap: 6mm; row-gap: 1mm; margin: 0; }
  dt { color: #333; }
  dd { margin: 0; font-weight: bold; }
`;

function page(title: string, meta: string, body: string): string {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(
    title,
  )}</title><style>${STYLE}</style></head><body><h1>${escapeHtml(title)}</h1><p class="meta">${escapeHtml(
    meta,
  )}</p>${body}</body></html>`;
}

function printedAt(): string {
  return `Gedruckt am ${formatDateTime(serverNow())} Uhr`;
}

/** The rows of a reservation list as an HTML table. */
export function reservationTableHtml(reservations: UpcomingReservation[], withDate: boolean): string {
  const rows = reservations
    .map((r) => {
      const note = [r.occasion, r.notes].filter(Boolean).join(' · ');
      return `<tr>
        <td>${withDate ? `${escapeHtml(formatDateRelative(r.date))}, ` : ''}${escapeHtml(formatTime(r.time))}</td>
        <td>${escapeHtml(guestName(r.guest, 'Ohne Namen'))}${
          r.guest?.phone ? `<br><span class="note">${escapeHtml(r.guest.phone)}</span>` : ''
        }</td>
        <td class="num">${escapeHtml(r.partySize)}</td>
        <td>${escapeHtml(r.table ? tableLabel(r.table.name) : '–')}</td>
        <td>${escapeHtml(stateLabel(r))}</td>
        <td class="note">${escapeHtml(note)}</td>
      </tr>`;
    })
    .join('');
  return `<table><thead><tr><th>Zeit</th><th>Gast</th><th class="num">Pers.</th><th>Tisch</th><th>Status</th><th>Notizen</th></tr></thead><tbody>${rows}</tbody></table>`;
}

async function print(html: string) {
  try {
    await Print.printAsync({ html });
  } catch (e) {
    // Closing the print dialog is not an error.
    const message = (e as { message?: string } | null)?.message ?? '';
    if (/cancel|did not complete/i.test(message)) return;
    toast.error(messageFor(e, 'Der Druckdialog konnte nicht geöffnet werden.'));
  }
}

export function printReservationList(input: {
  title: string;
  restaurant: string;
  /** The day the list is for; null when it spans several days. */
  date: string | null;
  reservations: UpcomingReservation[];
}) {
  const covers = input.reservations
    .filter((r) => r.status !== 'cancelled' && r.status !== 'no_show')
    .reduce((sum, r) => sum + (r.partySize ?? 0), 0);
  const meta = [
    input.restaurant,
    input.date ? formatDateFull(input.date, true) : null,
    `${input.reservations.length} Reservierungen, ${covers} Gäste`,
    printedAt(),
  ]
    .filter(Boolean)
    .join(' · ');
  return print(page(input.title, meta, reservationTableHtml(input.reservations, !input.date)));
}

export function printHandover(input: {
  restaurant: string;
  date: string;
  /** Label and value pairs of the numbers. */
  numbers: { label: string; value: string }[];
  /** Tables that still have guests. */
  openTables: string[];
  /** Notes of today's reservations. */
  notes: { who: string; text: string }[];
  /** Requests nobody has answered yet. */
  pending: UpcomingReservation[];
}) {
  const numbers = `<dl>${input.numbers
    .map((n) => `<dt>${escapeHtml(n.label)}</dt><dd>${escapeHtml(n.value)}</dd>`)
    .join('')}</dl>`;
  const list = (items: string[], none: string) =>
    items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : `<p>${escapeHtml(none)}</p>`;
  const body = [
    numbers,
    '<h2>Noch besetzte Tische</h2>',
    list(input.openTables.map(escapeHtml), 'Kein Tisch ist mehr besetzt.'),
    '<h2>Offene Anfragen</h2>',
    input.pending.length ? reservationTableHtml(input.pending, true) : '<p>Keine offenen Anfragen.</p>',
    '<h2>Notizen des Tages</h2>',
    list(
      input.notes.map((n) => `<strong>${escapeHtml(n.who)}:</strong> ${escapeHtml(n.text)}`),
      'Keine Notizen.',
    ),
  ].join('');
  const meta = [input.restaurant, formatDateFull(input.date, true), printedAt()].filter(Boolean).join(' · ');
  return print(page('Schichtübergabe', meta, body));
}
