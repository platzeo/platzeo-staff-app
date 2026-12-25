// The host's evening: what version 1.2 added. Methods of the `Run` class in
// flows.mjs (mixed in there), one flow per point:
//
//   world       writes the guests and reservations the other flows use
//   conflict    a second device changes the reservation this one is editing
//   waiting     payment, unconfirmed address, request, a guest who wants to change
//   waitlist    offer a table, accept for the guest, remove an entry
//   phoneform   a call from a known guest and from a new one
//   deposit     "Anzahlung abgezogen", a no-show without a question about money
//   voucher     redeem a part, an answer that gets lost, more than is left, take it back
//   door        read a ticket at an event: there, there already, money back, take it back
//   dayfacts    special opening above the list and in the calendar
//   offline     the day stays readable, nothing pretends to be saved
//   evening     the screens of a service one after the other
//   host        all of them
//
// They write to the LOCAL database named by STAFF_E2E_DB. Everything of theirs
// belongs to guests with an address at mail.example and is replaced by
// the next `world`.

import { createHmac, randomInt } from 'node:crypto';
import { adb, findAll, findById, forceStop, keyboardTop, launch, openDeepLink, SCHEME, shell, sleep, swipe, tap, tapId, typeText, visibleText, waitForId, waitForText } from './adb.mjs';
import { mintToken } from './mint-token.mjs';
import { sql } from './flows-r2.mjs';
import { fileURLToPath } from 'node:url';

const SERVER = `http://localhost:${process.env.STAFF_E2E_TARGET_PORT || 3000}`;
const FAULT_PORT = Number(process.env.STAFF_E2E_FAULT_PORT || 13302);
const DOMAIN = 'mail.example';

/** The restaurant's time zone in this run (.github/workflows/emulator.yml). */
export const ZONE = process.env.STAFF_E2E_ZONE || 'Europe/Berlin';

const clock = (date = new Date()) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
const isoDay = (offset = 0) => {
  const p = clock();
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day + offset)).toISOString().slice(0, 10);
};
const quote = (v) => (v === null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

async function fault(query) {
  const res = await fetch(`http://127.0.0.1:${FAULT_PORT}/__fault?${query}`);
  if (!res.ok) throw new Error(`fault proxy answered ${res.status}`);
}

export const hostFlows = {
  slug() {
    return this.opts.slug || 'alte-muehle';
  },

  /** Ids of the reservations `world` wrote, by the first name of their guest. */
  own(firstName) {
    const id = sql(
      `select r.id from reservations r join guests g on g.id = r.guest_id
       where g.email = '${firstName.toLowerCase()}@${DOMAIN}' and r.status not in ('completed') order by r.created_at desc limit 1`,
    )[0];
    if (!id) throw new Error(`no reservation of ${firstName}: run the flow "world" first`);
    return id;
  },
  field(id, column) {
    return sql(`select coalesce(${column}::text, '') from reservations where id = '${id}'`)[0] ?? '';
  },
  /** Poll the database until `read` gives what `wanted` accepts. */
  async becomes(read, wanted, tries = 25) {
    let value = '';
    for (let i = 0; i < tries; i++) {
      value = read();
      if (wanted(value)) return { ok: true, value };
      await sleep(800);
    }
    return { ok: false, value };
  },
  async textOf(id) {
    const node = findById(await this.nodes(), id)[0];
    if (!node) return '';
    const inside = (n) =>
      n.bounds.x1 >= node.bounds.x1 && n.bounds.x2 <= node.bounds.x2 && n.bounds.y1 >= node.bounds.y1 && n.bounds.y2 <= node.bounds.y2;
    return visibleText((await this.nodes()).filter(inside)).join(' | ');
  },

  /** The colleague with another device: a session of its own at the same server. */
  async colleague(path, method = 'GET', body = undefined) {
    if (!this.colleagueToken) {
      const { token } = mintToken({ slug: this.opts.slug });
      const res = await fetch(`${SERVER}/api/admin/staff-app/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Not `android`: deviceId() of flows-r2 takes the android device seen last for this one.
        body: JSON.stringify({ token, device: { fingerprint: `host-flow-${this.kind}`, name: 'Zweites Tablet', platform: 'ios' } }),
      });
      if (!res.ok) throw new Error(`exchange for the second device: ${res.status} ${await res.text()}`);
      this.colleagueToken = (await res.json()).sessionToken;
    }
    const res = await fetch(`${SERVER}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.colleagueToken}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.json();
  },

  // ── The world ────────────────────────────────────────────────────

  async world() {
    const slug = this.slug();
    const [restaurantId, orgId] = sql(`select id || ' ' || org_id from restaurants where slug = '${slug}'`)[0].split(' ');
    sql(`delete from guest_payments where guest_id in (select id from guests where email like '%@${DOMAIN}')`);
    sql(`delete from guests where email like '%@${DOMAIN}'`);
    sql(`delete from waitlist_entries where email like '%@${DOMAIN}'`);
    sql(`update restaurants set waitlist_enabled = true where id = '${restaurantId}'`);

    // A party of last night that nobody closed: other flows need it, this evening does not.
    sql(`update reservations set status = 'completed' where restaurant_id = '${restaurantId}' and status = 'seated' and date < '${isoDay()}'`);
    sql(
      `update tables t set status = 'free' where t.restaurant_id = '${restaurantId}' and t.status = 'occupied'
         and not exists (select 1 from reservations r where r.restaurant_id = t.restaurant_id and r.status = 'seated'
           and (r.table_id = t.id or r.combined_table_ids ? t.id::text))`,
    );

    // Tables with room for four that nobody uses today.
    const tables = sql(
      `select t.id from tables t where t.restaurant_id = '${restaurantId}' and t.status = 'free' and t.max_capacity >= 4
         and not exists (select 1 from reservations r where r.restaurant_id = t.restaurant_id and r.date = '${isoDay()}'
           and r.status in ('pending', 'confirmed', 'seated') and (r.table_id = t.id or r.combined_table_ids ? t.id::text))
       order by t.name`,
    );
    // An evening, also when the flows run in the morning; later in the day right after now.
    const p = clock();
    const now = +p.hour * 60 + +p.minute;
    const start = now < 17 * 60 ? 18 * 60 + 30 : now + 15;
    const at = (i) => {
      const m = Math.min(start + i * 15, 23 * 60 + 50);
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    };

    const add = (i, { first, last, party = 2, guest = {}, set = {} }) => {
      const g = { restaurant_id: restaurantId, first_name: first, last_name: last, email: `${first.toLowerCase()}@${DOMAIN}`, phone: `+49 30 5550${10 + i}`, ...guest };
      const guestId = sql(`insert into guests (${Object.keys(g)}) values (${Object.values(g).map(quote)}) returning id`)[0];
      const r = {
        restaurant_id: restaurantId, guest_id: guestId, table_id: tables[i % Math.max(1, tables.length)] ?? null,
        date: isoDay(), time: at(i), party_size: party, duration_minutes: 90, status: 'confirmed', source: 'online', ...set,
      };
      return { guestId, id: sql(`insert into reservations (${Object.keys(r)}) values (${Object.values(r).map(quote)}) returning id`)[0] };
    };

    const vera = add(0, {
      first: 'Vera', last: 'Haller',
      guest: { vip: true, allergies: 'Haselnuss, Walnuss', no_show_count: 1, notes: 'Sitzt gern am Fenster.' },
      set: { guest_coming_at: new Date().toISOString(), source: 'directory' },
    });
    for (const days of [30, 75, 140]) {
      sql(
        `insert into reservations (restaurant_id, guest_id, date, time, party_size, duration_minutes, status, source)
         values ('${restaurantId}', '${vera.guestId}', '${isoDay(-days)}', '19:00', 2, 90, 'completed', 'online')`,
      );
    }
    add(1, { first: 'Udo', last: 'Petersen', guest: { no_show_count: 3 } });
    add(2, { first: 'Karin', last: 'Albrecht', party: 6, set: { status: 'pending', waiting_for: 'payment' } });
    add(3, { first: 'Emil', last: 'Stein', set: { status: 'pending', waiting_for: 'verification' } });
    add(4, { first: 'Rosa', last: 'Baumann', party: 3, set: { status: 'pending', waiting_for: 'request', notes: 'Kinderstuhl' } });
    const wants = add(5, { first: 'Otto', last: 'Maurer' });
    sql(
      `insert into reservation_change_requests (restaurant_id, reservation_id, date, time, party_size)
       values ('${restaurantId}', '${wants.id}', '${isoDay()}', '${at(7)}', 4)`,
    );
    add(6, { first: 'Carla', last: 'Jansen' });
    const deposit = add(7, { first: 'Anton', last: 'Franke', party: 4 });
    sql(
      `insert into payment_accounts (org_id, livemode, idempotency_key) values ('${orgId}', false, 'host-flow') on conflict do nothing`,
    );
    const paymentId = sql(
      `insert into guest_payments (restaurant_id, account_id, kind, subject_type, subject_id, guest_id, amount, taken, paid, status, settled_at)
       select '${restaurantId}', a.id, 'deposit', 'reservation', '${deposit.id}', '${deposit.guestId}', 8000, 8000, 8000, 'paid', now()
       from payment_accounts a where a.org_id = '${orgId}' and not a.livemode and a.replaced_at is null returning id`,
    )[0];
    const terms = { kind: 'deposit', visit: new Date().toISOString(), deadline: new Date(Date.now() - 3_600_000).toISOString(), partySize: 4, centsPerPerson: 2000, amount: 8000, request: false, lang: 'de', text: 'Testbedingungen', button: 'Anzahlen' };
    sql(`insert into payment_terms (payment_id, terms) values ('${paymentId}', ${quote(JSON.stringify(terms))}::jsonb)`);

    // Today has hours of its own, and the house closes for two days.
    sql(`delete from restaurant_closures where restaurant_id = '${restaurantId}' and note in ('Live-Musik', 'Betriebsruhe')`);
    sql(
      `insert into restaurant_closures (restaurant_id, start_date, end_date, hours, note) values
       ('${restaurantId}', '${isoDay()}', '${isoDay()}', '[{"startTime":"17:00","endTime":"25:00","guestsPerStart":2}]'::jsonb, 'Live-Musik'),
       ('${restaurantId}', '${isoDay(4)}', '${isoDay(5)}', null, 'Betriebsruhe')`,
    );
    // A group above the online limit: after the yes it has to pay a deposit (lib/payments/after-yes.ts in web).
    sql(
      `update payment_accounts set stripe_account_id = 'acct_hostflow', charges_enabled = true, card_payments = 'active', details_submitted = true
       where idempotency_key = 'host-flow'`,
    );
    const limit = Number(
      sql(
        `update restaurants set guarantee_mode = 'deposit', guarantee_cents_per_person = 2000, guarantee_from_party_size = 6
         where id = '${restaurantId}' returning max_party_size`,
      )[0],
    );
    add(8, { first: 'Gerda', last: 'Lorenz', party: limit + 2, set: { status: 'pending', waiting_for: 'request', table_id: null, date: isoDay(1), time: '19:00' } });

    const ida = add(9, { first: 'Ida', last: 'Busch', set: { date: isoDay(1), time: '12:00' } });
    sql(
      `insert into reservation_change_requests (restaurant_id, reservation_id, date, time, party_size)
       values ('${restaurantId}', '${ida.id}', '${isoDay(1)}', '12:00', 6)`,
    );

    // Written past the server, so nobody told the app: it starts anew.
    await this.launch();
    this.log(`world: 8 reservations today at ${slug}, special opening today`);
  },

  /** Open a reservation the way a notification does. */
  async open(id) {
    if (await this.has('reservation-sheet-close').catch(() => false)) await this.closeSheet('reservation-sheet');
    openDeepLink(this.serial, `${SCHEME}://reservation/${id}`);
    await waitForId(this.serial, 'reservation-status', { timeout: 40000 });
    await this.settle();
  },
  /** The button of an Android dialog. */
  async press(label) {
    const node = await waitForText(this.serial, new RegExp(`^${label}$`, 'i'), { timeout: 15000 });
    const all = findAll(await this.nodes(), new RegExp(`^${label}$`, 'i'));
    const hit = all[all.length - 1] ?? node;
    tap(this.serial, hit.cx, hit.cy);
  },
  /** Until the form is gone; a question about the opening hours is answered on the way. */
  async formCloses(sheet, confirm) {
    for (let i = 0; i < 20; i++) {
      const nodes = await this.nodes(2).catch(() => null);
      if (nodes) {
        const button = findAll(nodes, confirm).find((n) => /^android:id\/button\d$/.test(n.id));
        if (button) tap(this.serial, button.cx, button.cy);
        else if (!findById(nodes, `${sheet}-title`).length) return;
      }
      await sleep(500);
    }
  },
  async inForm(id) {
    await this.tapIdScrolling(id, await this.paneScroll('new-reservation-sheet'));
    await this.settle();
  },
  async inDetail(id) {
    return this.tapIdScrolling(id, await this.paneScroll('reservation-sheet'));
  },
  /** Everything a sheet says, from its top to its end. */
  async readSheet(sheet) {
    const seen = new Set();
    for (let i = 0; i < 4; i++) {
      const nodes = await this.nodes();
      const before = seen.size;
      visibleText(nodes).forEach((t) => seen.add(t));
      if (i > 0 && seen.size === before) break;
      const area = findById(nodes, `${sheet}-scroll`)[0]?.bounds ?? nodes[0].bounds;
      const h = area.y2 - area.y1;
      swipe(this.serial, (area.x1 + area.x2) / 2, area.y1 + h * 0.7, (area.x1 + area.x2) / 2, area.y1 + h * 0.4, 400);
      await sleep(700);
    }
    return [...seen].join(' | ');
  },

  // ── Two devices ──────────────────────────────────────────────────

  async conflict() {
    await this.ensureDashboard();
    const id = this.own('Carla');
    await this.open(id);
    await tapId(this.serial, 'action-edit');
    await waitForId(this.serial, 'edit-reservation-sheet-title');
    await this.settle();
    const pane = await this.paneScroll('edit-reservation-sheet');
    await this.tapIdScrolling('party-4', pane);

    // Meanwhile somebody else makes it three.
    await this.colleague(`/api/admin/reservations/${id}`, 'PATCH', { partySize: 3 });
    await sleep(2500);
    await this.tapSubmit('edit-reservation-submit', 'edit-reservation-sheet');
    const told = await waitForId(this.serial, 'changed-meanwhile', { timeout: 30000 }).catch(() => null);
    const text = told ? visibleText(await this.nodes()).join(' | ') : '';
    this.check('conflict: the form says what the other device changed', /Personen: 2 → 3/.test(text), text.slice(0, 300));
    this.check('conflict: nothing was overwritten', this.field(id, 'party_size') === '3', this.field(id, 'party_size'));
    await this.shot('konflikt-bearbeiten', { settle: false });
    await this.tapSubmit('edit-reservation-submit', 'edit-reservation-sheet');
    const saved = await this.becomes(() => this.field(id, 'party_size'), (v) => v === '4');
    this.check('conflict: what was typed is still there and is saved on the second press', saved.ok, saved.value);
    await sleep(2000);

    // A status change: the row on the screen is old, because nobody told the app.
    const before = this.field(id, 'time').slice(0, 5);
    const moved = before === '23:55' ? '23:45' : '23:55';
    sql(`update reservations set time = '${moved}' where id = '${id}'`);
    await tapId(this.serial, 'action-cancel');
    await this.press('Absagen');
    const asked = await waitForText(this.serial, 'Inzwischen geändert', { timeout: 30000 }).catch(() => null);
    const lines = visibleText(await this.nodes()).join(' | ');
    this.check('conflict: "Absagen" on an old row asks with the new time', !!asked && lines.includes(`${before} → ${moved}`), lines.slice(0, 300));
    this.check('conflict: not cancelled before the host decided', this.field(id, 'status') === 'confirmed');
    await this.shot('konflikt-absagen', { settle: false });
    await this.press('Trotzdem absagen');
    const done = await this.becomes(() => this.field(id, 'status'), (v) => v === 'cancelled');
    this.check('conflict: cancelled after "Trotzdem absagen"', done.ok, done.value);
    await sleep(1500);
    await this.closeSheet('reservation-sheet');
  },

  // ── What waits for whom ──────────────────────────────────────────

  async waiting() {
    await this.ensureDashboard();
    await this.open(this.own('Karin'));
    let nodes = await this.nodes();
    this.check('payment: nothing to confirm or to edit', !findById(nodes, 'action-confirm').length && !findById(nodes, 'action-edit').length);
    this.check('payment: the sheet says who is waited for', /Der Gast bezahlt gerade/.test(await this.textOf('reservation-waiting')));
    await this.shot('wartet-zahlung');

    await this.open(this.own('Emil'));
    this.check('address: the sheet says it is not confirmed', /noch nicht bestätigt/.test(await this.textOf('reservation-waiting')));
    await this.shot('wartet-adresse');

    await this.open(this.own('Rosa'));
    nodes = await this.nodes();
    this.check('request: can be confirmed and declined', findById(nodes, 'action-confirm').length > 0 && findById(nodes, 'action-cancel').length > 0);
    const full = await this.textOf('start-is-full');
    this.check('request: says that the start time is full', /kommen damit \d+ Gäste\. Online sind höchstens 2 je Startzeit/.test(full), full);
    await this.shot('wartet-anfrage');

    const gerda = this.own('Gerda');
    await this.open(gerda);
    await tapId(this.serial, 'action-confirm');
    // The message stays a few seconds: a picture at once, then one plain dump at a time.
    await sleep(1500);
    await this.shot('zusage-meldung', { settle: false });
    let said = '';
    for (let i = 0; i < 4 && !said; i++) {
      shell(this.serial, 'uiautomator dump /sdcard/host_quick.xml', { allowFail: true });
      const xml = adb(this.serial, ['exec-out', 'cat', '/sdcard/host_quick.xml'], { allowFail: true });
      said = /Zugesagt[^"]*/.exec(xml)?.[0] ?? '';
    }
    this.check('group: after the yes the app says that the guest still has to pay', /Zugesagt\. Der Gast hat per E-Mail einen Link/.test(said), said.slice(0, 200));
    const invited = await this.becomes(() => `${this.field(gerda, 'status')} ${this.field(gerda, 'waiting_for')}`, (v) => v === 'pending payment');
    this.check('group: the reservation waits for the payment', invited.ok, invited.value);
    await this.open(gerda);
    this.check('group: the sheet says what is missing and until when', /Wartet auf .* vom Gast, Zeit bis/.test(await this.textOf('reservation-waiting')), await this.textOf('reservation-waiting'));
    this.check('group: nothing to confirm any more', !(await this.has('action-confirm')));
    await this.shot('wartet-zusage');

    // A change that needs a deposit: the yes sends the link, the reservation waits.
    const ida = this.own('Ida');
    await this.open(ida);
    this.check('change with a deposit: said before the yes', /Mit Ihrer Zusage bekommt der Gast den Link/.test(await this.textOf('change-request')), await this.textOf('change-request'));
    await this.inDetail('change-accept');
    const moved = await this.becomes(() => `${this.field(ida, 'status')} ${this.field(ida, 'waiting_for')} ${this.field(ida, 'party_size')}`, (v) => v === 'pending payment 6');
    this.check('change with a deposit: the reservation waits for the payment', moved.ok, moved.value);
    await this.open(ida);
    const only = await this.nodes();
    this.check(
      'change with a deposit: staff can only cancel now',
      findById(only, 'action-cancel').length > 0 && !findById(only, 'action-seat').length && !findById(only, 'action-edit').length && !findById(only, 'action-confirm').length,
    );
    await this.shot('wartet-aenderung-anzahlung');

    const otto = this.own('Otto');
    await this.open(otto);
    this.check('change: the sheet says what the guest wants', /4 Personen/.test(await this.readSheet('reservation-sheet')));
    await this.open(otto);
    await this.shot('wartet-aenderung');
    await this.inDetail('change-decline');
    const answered = await this.becomes(
      () => sql(`select status from reservation_change_requests where reservation_id = '${otto}' order by created_at desc limit 1`)[0],
      (v) => v === 'declined',
    );
    this.check('change: declined, the reservation stays', answered.ok && this.field(otto, 'party_size') === '2', answered.value);
    await sleep(1500);
    await this.closeSheet('reservation-sheet');

    await this.openTab('tab-reservierungen');
    await this.settle();
    await tapId(this.serial, 'status-pending');
    await this.settle();
    const open = (await this.nodes()).filter((n) => /^reservation-[0-9a-f-]{36}$/.test(n.id)).map((n) => n.desc).join(' | ');
    this.check('"Offen" lists the request and not the payment', /Rosa Baumann/.test(open) && !/Karin Albrecht/.test(open), open.slice(0, 300));
    await this.shot('liste-offen');
    await tapId(this.serial, 'status-all');
  },

  // ── Waitlist ─────────────────────────────────────────────────────

  async waitlist() {
    await this.ensureDashboard();
    const restaurantId = sql(`select id from restaurants where slug = '${this.slug()}'`)[0];
    sql(`delete from waitlist_entries where email like '%@${DOMAIN}'`);
    const join = (day, first, from, to, party) =>
      sql(
        `insert into waitlist_entries (restaurant_id, date, time_from, time_to, party_size, first_name, last_name, email, phone)
         values ('${restaurantId}', '${day}', '${from}', '${to}', ${party}, '${first}', 'Arndt', '${first.toLowerCase()}@${DOMAIN}', '+49 30 555099') returning id`,
      )[0];
    // The next day with a table for two and enough seats, but no table, for a party larger than
    // the largest one: the server knows, and wants to hear from staff which tables to hold.
    const largest = Number(sql(`select max(max_capacity) from tables where restaurant_id = '${restaurantId}'`)[0]);
    let day = null;
    let mia = null;
    let nina = null;
    for (let d = 1; d <= 10 && !day; d++) {
      mia = join(isoDay(d), 'Mia', '18:00', '20:00', 2);
      nina = join(isoDay(d), 'Nina', '18:00', '20:00', largest + 1);
      const { entries } = await this.colleague(`/api/admin/waitlist?date=${isoDay(d)}`);
      const [two, party] = [mia, nina].map((id) => entries.find((e) => e.id === id));
      if (two?.fitsAt && party?.fitsAt && party.seatsOnly.includes(party.fitsAt)) day = isoDay(d);
      else sql(`delete from waitlist_entries where id in ('${mia}', '${nina}')`);
    }
    this.check('waitlist: a day with a free table, and seats for a large party', !!day, day ?? 'none in ten days');
    if (!day) return;
    const jan = join(day, 'Jan', '18:00', '20:00', 60);

    await this.openTab('tab-kalender');
    await this.settle();
    if (day.slice(0, 7) !== isoDay().slice(0, 7)) await tapId(this.serial, 'month-next');
    await sleep(1500);
    await this.tapIdScrolling(`day-${day}`);
    await waitForId(this.serial, 'waitlist', { timeout: 30000 });
    await this.settle();
    let nodes = await this.nodes();
    this.check('waitlist: who has no table is folded away', !findById(nodes, `waitlist-${jan}`).length && findById(nodes, 'waitlist-toggle').length > 0);
    await this.shot('warteliste');
    await this.tapIdScrolling(`waitlist-offer-${mia}`, await this.paneScroll('day-sheet'));
    const offered = await waitForId(this.serial, `waitlist-offered-${mia}`, { timeout: 30000 }).catch(() => null);
    this.check('waitlist: offered, and the row says until when the guest can answer', /wartet auf den Gast bis/.test(offered?.text ?? ''), offered?.text ?? '');
    await this.settle();
    await this.shot('warteliste-angeboten');
    await this.tapIdScrolling(`waitlist-offer-${nina}`, await this.paneScroll('day-sheet'));
    await waitForId(this.serial, 'waitlist-pick', { timeout: 30000 });
    const pane = await this.paneScroll('day-sheet');
    await this.tapIdScrolling(/^tag-/, pane);
    await sleep(600);
    await this.shot('warteliste-tische-waehlen', { settle: false });
    await this.tapIdScrolling('waitlist-offer-picked', pane);
    const held = await this.becomes(
      () => sql(`select count(r.table_id) from waitlist_entries w join reservations r on r.id = w.reservation_id where w.id = '${nina}'`)[0],
      (v) => v === '1',
    );
    this.check('waitlist: a large party is offered the picked table', held.ok, held.value);

    const id = sql(`select reservation_id from waitlist_entries where id = '${mia}'`)[0];
    await this.open(id);
    nodes = await this.nodes();
    this.check('offer: nothing to confirm in the reservation', !findById(nodes, 'action-confirm').length && findById(nodes, 'action-accept-offer').length > 0);
    await this.shot('angebot');
    await tapId(this.serial, 'action-accept-offer');
    await this.press('Ja, annehmen');
    const accepted = await this.becomes(() => this.field(id, 'status'), (v) => v === 'confirmed');
    this.check('offer: accepted for the guest', accepted.ok, accepted.value);
    await sleep(1500);
    await this.closeSheet('reservation-sheet');

    await this.openTab('tab-kalender');
    await this.settle();
    if (!(await this.has('waitlist-toggle'))) await this.tapIdScrolling(`day-${day}`);
    await tapId(this.serial, 'waitlist-toggle');
    await tapId(this.serial, `waitlist-remove-${jan}`);
    await this.press('Entfernen');
    const gone = await this.becomes(() => sql(`select count(*) from waitlist_entries where id = '${jan}'`)[0], (v) => v === '0');
    this.check('waitlist: an entry is removed', gone.ok);
    await sleep(1500);
    if (await this.has('day-sheet-close')) await this.closeSheet('day-sheet');
  },

  // ── The phone ────────────────────────────────────────────────────

  async phoneform() {
    await this.ensureDashboard();
    await this.tapIdScrolling('quick-reservation', 'dashboard-scroll');
    await waitForId(this.serial, 'new-reservation-sheet-title');
    await this.settle();
    await this.shot('telefon-leer');
    await tapId(this.serial, 'party-3');
    await this.tapIdScrolling('field-guest', await this.paneScroll('new-reservation-sheet'));
    await sleep(600);
    typeText(this.serial, 'haller');
    const found = await waitForId(this.serial, /^guest-result-/, { timeout: 20000 }).catch(() => null);
    this.check('phone form: a known guest shows up while typing', /Vera Haller/.test(found?.desc ?? ''), found?.desc ?? '');
    const top = keyboardTop(this.serial);
    this.check('phone form: the match is above the keyboard', !!found && (top == null || found.bounds.y2 <= top), `${found?.bounds.y2} <= ${top}`);
    await this.shot('telefon-suche', { settle: false });
    if (!found) return;
    tap(this.serial, found.cx, found.cy);
    await waitForId(this.serial, 'guest-picked');
    this.check('phone form: allergies and visits of the guest', /Haselnuss.*3 Besuche/s.test(await this.readSheet('new-reservation-sheet')));
    // In a full house the form names the next time with a table. For a table that is
    // occupied right now that time moves on with the clock, so it may name another one.
    for (let i = 0; i < 4 && (await this.has('take-next-time')); i++) await this.inForm('take-next-time');
    await this.shot('telefon-gast');
    const count = () => sql(`select count(*) from reservations r join guests g on g.id = r.guest_id where g.email = 'vera@${DOMAIN}' and r.source = 'phone' and r.party_size = 3`)[0];
    const before = Number(count());
    await this.tapSubmit('new-reservation-submit', 'new-reservation-sheet');
    await this.formCloses('new-reservation-sheet', /^Anlegen$/i);
    const made = await this.becomes(count, (v) => Number(v) === before + 1);
    this.check('phone form: the reservation belongs to the known guest', made.ok, made.value);
    await sleep(1500);

    // A new guest: the name first, then the form asks for the number.
    await this.ensureDashboard();
    await this.tapIdScrolling('quick-reservation', 'dashboard-scroll');
    await waitForId(this.serial, 'new-reservation-sheet-title');
    const name = `Neu${Date.now().toString(36)}`;
    await this.fill('new-reservation-sheet', 'field-guest', `Paula ${name}`);
    await this.tapSubmit('new-reservation-submit', 'new-reservation-sheet');
    const asks = await waitForId(this.serial, 'field-guest-rest', { timeout: 15000 }).catch(() => null);
    this.check('phone form: asks for the number that is missing', !!asks);
    await this.hideKeyboard();
    await this.fill('new-reservation-sheet', 'field-guest-rest', '030 5550123');
    await this.shot('telefon-neuer-gast', { settle: false });
    await this.tapSubmit('new-reservation-submit', 'new-reservation-sheet');
    await this.formCloses('new-reservation-sheet', /^Anlegen$/i);
    const row = await this.becomes(
      () => sql(`select first_name || ' ' || last_name || ' ' || phone from guests where last_name = '${name}'`)[0] ?? '',
      (v) => v !== '',
    );
    this.check('phone form: the new guest is stored with first name, last name and number', row.value === `Paula ${name} 030 5550123`, row.value);
  },

  // ── No-show protection ───────────────────────────────────────────

  async deposit() {
    await this.ensureDashboard();
    const id = this.own('Anton');
    await this.open(id);
    const text = await this.readSheet('reservation-sheet');
    this.check('deposit: the sheet says what is paid', /80\s€ angezahlt, bei der Rechnung abziehen/.test(text), text.slice(0, 300));
    await this.open(id);
    await this.shot('anzahlung');
    await this.inDetail('payment-deducted');
    const marked = await this.becomes(
      () => sql(`select deducted_at is not null from guest_payments where subject_id = '${id}'`)[0],
      (v) => v === 't',
    );
    this.check('deposit: marked as taken off the bill', marked.ok);
    await this.settle();
    await this.shot('anzahlung-abgezogen');
    await tapId(this.serial, 'action-noshow');
    await waitForText(this.serial, 'Als No-Show markieren?', { timeout: 15000 });
    const dialog = visibleText(await this.nodes()).join(' | ');
    this.check('no-show: no question about money', !/€|Anzahlung/.test(dialog), dialog);
    await this.press('No-Show');
    const done = await this.becomes(() => this.field(id, 'status'), (v) => v === 'no_show');
    this.check('no-show: marked', done.ok, done.value);
    await sleep(1500);
    await this.shot('no-show', { settle: false });
    await this.closeSheet('reservation-sheet');
  },

  // ── Codes ────────────────────────────────────────────────────────

  /** Type a code instead of showing it to a camera the emulator does not have. */
  async enterCode(code) {
    await tapId(this.serial, 'checkin-manual', { timeout: 30000 });
    await waitForId(this.serial, 'checkin-manual-input', { timeout: 30000 });
    // The field takes the focus by itself once the sheet stands; what is typed before is lost.
    await sleep(1500);
    for (let i = 0; i < 3; i++) {
      typeText(this.serial, code);
      await sleep(600);
      const text = findById(await this.nodes(), 'checkin-manual-input')[0]?.text ?? '';
      if (text === code) break;
      this.log(`typed ${text.length} of ${code.length} characters, once more`);
      shell(this.serial, 'input keyevent KEYCODE_MOVE_END');
      shell(this.serial, `input keyevent ${Array(90).fill('KEYCODE_DEL').join(' ')}`);
    }
    // The key "Los" of the keyboard.
    shell(this.serial, 'input keyevent KEYCODE_ENTER');
  },

  async voucher() {
    const [restaurantId, orgId] = sql(`select id || ' ' || org_id from restaurants where slug = '${this.slug()}'`)[0].split(' ');
    sql(`insert into voucher_settings (restaurant_id, enabled) values ('${restaurantId}', true) on conflict (restaurant_id) do update set enabled = true`);
    // Entries of a voucher cannot be deleted, so every run has its own.
    const code = Array.from({ length: 12 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(32)]).join('');
    const id = sql(
      `insert into vouchers (org_id, restaurant_id, code, value, status, sold_by, paid_with, issued_at, valid_until)
       values ('${orgId}', '${restaurantId}', '${code}', 10000, 'active', 'counter', 'cash', now(), '${isoDay(1000)}') returning id`,
    )[0];
    sql(`insert into voucher_entries (voucher_id, kind, amount, restaurant_id) values ('${id}', 'issue', 10000, '${restaurantId}')`);
    const left = () => sql(`select balance from voucher_entries where voucher_id = '${id}' order by seq desc limit 1`)[0];
    const times = () => sql(`select count(*) from voucher_entries where voucher_id = '${id}' and kind = 'redeem'`)[0];

    await this.launch();
    await this.ensureDashboard();
    await tapId(this.serial, 'open-menu');
    await this.tapIdScrolling('menu-voucher', 'menu-scroll');
    await waitForId(this.serial, 'checkin-manual', { timeout: 30000 });
    await sleep(1500);
    await this.shot('code-scannen', { settle: false });
    await this.enterCode(code.match(/.{4}/g).join('-').toLowerCase());
    const shown = await waitForId(this.serial, 'voucher-balance', { timeout: 30000 }).catch(() => null);
    this.check('voucher: what is left stands on the screen', /^100\s€$/.test(shown?.text ?? ''), shown?.text ?? '');
    if (!shown) return this.shot('gutschein-fehler', { settle: false });

    // The server books it and its answer gets lost: the second tap must not take it again.
    adb(this.serial, ['reverse', 'tcp:3000', `tcp:${FAULT_PORT}`]);
    try {
      await fault('mode=slow&ms=60000&match=/vouchers/redeem');
      await tapId(this.serial, 'voucher-bill');
      typeText(this.serial, '63,50');
      await sleep(600);
      const button = findById(await this.nodes(), 'voucher-redeem')[0];
      const top = keyboardTop(this.serial);
      this.check('voucher: the button is above the keyboard', !!button && (top == null || button.bounds.y2 <= top), `${button?.bounds.y2} <= ${top}`);
      await this.shot('gutschein-betrag', { settle: false });
      if (button) tap(this.serial, button.cx, button.cy);
      const unsure = await waitForId(this.serial, 'voucher-error', { timeout: 45000 }).catch(() => null);
      this.check('voucher: without an answer the app says that it is not sure', /nicht sicher/.test(unsure?.text ?? ''), unsure?.text ?? '');
      this.check('voucher: the first tap did come through', left() === '3650', left());
      await fault('mode=ok');
      await this.hideKeyboard();
      await tapId(this.serial, 'voucher-redeem');
      await waitForId(this.serial, 'voucher-redeemed', { timeout: 30000 });
      const said = visibleText(await this.nodes()).join(' | ');
      this.check('voucher: the second tap shows the same redemption', /63,50\s€ eingelöst/.test(said) && /Rest auf dem Gutschein: 36,50\s€/.test(said), said);
      this.check('voucher: taken off once', left() === '3650' && times() === '1', `${left()}, ${times()} redemption(s)`);
      await this.shot('gutschein-eingeloest', { settle: false });
    } finally {
      await fault('mode=ok').catch(() => {});
      await this.prepare();
    }

    await tapId(this.serial, 'voucher-undo');
    const back = await this.becomes(left, (v) => v === '10000');
    this.check('voucher: taken back', back.ok, back.value);
    await waitForId(this.serial, 'voucher-bill', { timeout: 30000 });
    await tapId(this.serial, 'voucher-bill');
    typeText(this.serial, '120');
    await this.hideKeyboard();
    await tapId(this.serial, 'voucher-redeem');
    await waitForId(this.serial, 'voucher-redeemed', { timeout: 30000 });
    const rest = visibleText(await this.nodes()).join(' | ');
    this.check('voucher: a higher bill says what is still to pay', /100\s€ eingelöst/.test(rest) && /Noch 20\s€ zu bezahlen/.test(rest) && left() === '0', rest);
    await this.shot('gutschein-aufgebraucht', { settle: false });

    const log = adb(this.serial, ['logcat', '-d', '-s', 'ReactNativeJS:V'], { allowFail: true });
    this.check('voucher: the code is in no log of the app', !new RegExp(code.match(/.{4}/g).join('-?'), 'i').test(log));
    await tapId(this.serial, 'checkin-finish');
    await sleep(1000);
  },

  async door() {
    const restaurantId = sql(`select id from restaurants where slug = '${this.slug()}'`)[0];
    sql(`delete from guest_payments where subject_type = 'signup' and subject_id in (select id from event_signups where email like '%@${DOMAIN}')`);
    sql(`delete from events where restaurant_id = '${restaurantId}' and slug = 'host-flow'`);
    const event = sql(
      `insert into events (restaurant_id, title, slug, starts_at, ends_at, published, signup_enabled)
       values ('${restaurantId}', 'Weinabend', 'host-flow', now() + interval '1 hour', now() + interval '5 hours', true, true) returning id`,
    )[0];
    const signUp = (first, last, party) =>
      sql(
        `insert into event_signups (event_id, first_name, last_name, email, party_size, status)
         values ('${event}', '${first}', '${last}', '${first.toLowerCase()}@${DOMAIN}', ${party}, 'confirmed') returning id`,
      )[0];
    // lib/tickets/code.ts in web, with the key of its test server.
    // Its tools want to be started in their own folder.
    const here = process.cwd();
    process.chdir(fileURLToPath(new URL('../../web/', import.meta.url)));
    const { testServerEnv } = await import('../../web/scripts/test-env.mjs');
    process.chdir(here);
    const key = createHmac('sha256', testServerEnv().AUTH_SECRET).update('platzeo:ticket:v1').digest();
    const codeOf = (signup) => {
      const id = Buffer.from(signup.replace(/-/g, ''), 'hex');
      return ['PZ1', id.toString('base64url'), createHmac('sha256', key).update(id).digest().subarray(0, 12).toString('base64url')].join('.');
    };
    const lena = signUp('Lena', 'Ritter', 3);
    const paul = signUp('Paul', 'Voigt', 2);
    sql(
      `insert into guest_payments (restaurant_id, account_id, kind, subject_type, subject_id, amount, taken, paid, refunded, status, settled_at)
       select '${restaurantId}', a.id, 'ticket', 'signup', '${paul}', 9000, 9000, 9000, 9000, 'paid', now()
       from payment_accounts a where a.idempotency_key = 'host-flow'`,
    );
    const arrived = () => sql(`select arrived_at is not null from event_signups where id = '${lena}'`)[0];

    await this.ensureDashboard();
    await this.tapIdScrolling('quick-scan', 'dashboard-scroll');
    const title = async () => (await waitForId(this.serial, 'ticket-title', { timeout: 30000 }).catch(() => null))?.text ?? '';
    await this.enterCode(codeOf(lena));
    let said = await title();
    const seen = visibleText(await this.nodes()).join(' | ');
    this.check('door: the guest is there, with name and number', said === 'Ist da' && /Lena Ritter, 3 Personen/.test(seen) && arrived() === 't', `${said}; ${seen}`);
    await this.shot('einlass', { settle: false });
    await tapId(this.serial, 'checkin-again');
    await this.enterCode(codeOf(lena));
    said = await title();
    this.check('door: the same code a second time says since when', /^Schon da seit \d\d:\d\d Uhr$/.test(said), said);
    await tapId(this.serial, 'checkin-again');
    await this.enterCode(codeOf(paul));
    said = await title();
    const why = visibleText(await this.nodes()).join(' | ');
    this.check('door: a ticket whose money went back is refused with the reason', said === 'Geld zurückgegeben' && /ging an den Gast zurück/.test(why), `${said}; ${why}`);
    await this.shot('einlass-erstattet', { settle: false });
    await tapId(this.serial, 'checkin-finish');
    await sleep(1000);
  },

  // ── The day ──────────────────────────────────────────────────────

  async dayfacts() {
    await this.ensureDashboard();
    await this.openTab('tab-reservierungen');
    await this.settle();
    const above = await waitForId(this.serial, 'day-fact', { timeout: 20000 }).catch(() => null);
    this.check('day: the special opening stands above the list', /Sonderöffnung: Live-Musik, 17:00–01:00 Uhr/.test(above?.text ?? ''), above?.text ?? '');
    await this.openTab('tab-kalender');
    await this.settle();
    const cell = findById(await this.nodes(), `day-${isoDay()}`)[0];
    this.check('day: the calendar says it too', /Sonderöffnung/.test(cell?.desc ?? ''), cell?.desc ?? '');
    if (await this.twoPane()) {
      await tapId(this.serial, `day-${isoDay(1)}`);
      await waitForId(this.serial, 'day-sheet-title');
      await this.settle();
    }
    await this.shot('kalender');
  },

  // ── Without a connection ─────────────────────────────────────────

  async offline() {
    await this.ensureDashboard();
    const id = this.own('Vera');
    adb(this.serial, ['reverse', 'tcp:3000', `tcp:${FAULT_PORT}`]);
    try {
      await fault('mode=ok');
      await this.openTab('tab-reservierungen');
      await this.pullToRefresh('reservations-scroll');
      await fault('mode=down');
      await fault('streams=cut');
      // The app starts anew without a server: the day comes from the device.
      forceStop(this.serial);
      launch(this.serial);
      await waitForId(this.serial, 'offline-banner', { timeout: 120000 });
      await sleep(4000);
      const asOf = await waitForId(this.serial, 'offline-as-of', { timeout: 60000 }).catch(() => null);
      this.check('offline: the banner says from when the day is', /Stand von \d\d:\d\d Uhr/.test(asOf?.text ?? ''), asOf?.text ?? '');
      await this.shot('offline-start', { settle: false });
      // On a phone the card is below the fold.
      let pending = null;
      for (let i = 0; i < 4 && !pending; i++) {
        const nodes = await this.nodes();
        pending = findById(nodes, 'stat-pending')[0] ?? null;
        const area = findById(nodes, 'dashboard-scroll')[0]?.bounds;
        if (pending || !area) break;
        const h = area.y2 - area.y1;
        swipe(this.serial, (area.x1 + area.x2) / 2, area.y1 + h * 0.7, (area.x1 + area.x2) / 2, area.y1 + h * 0.35, 400);
        await sleep(900);
      }
      this.check('offline: no made-up number of open requests', /nicht verfügbar/.test(pending?.desc ?? ''), pending?.desc ?? 'card not found');
      await this.openTab('tab-reservierungen');
      await waitForId(this.serial, /^reservation-[0-9a-f-]{36}$/, { timeout: 60000 }).catch(() => null);
      await this.shot('offline-liste', { settle: false });
      // The guest of the evening is far down the list: look for the name.
      await tapId(this.serial, 'reservations-search');
      typeText(this.serial, 'Haller');
      await this.hideKeyboard();
      const row = await waitForId(this.serial, `reservation-${id}`, { timeout: 30000 }).catch(() => null);
      this.check('offline: the list of the day is readable and searchable after a restart', !!row, row?.desc ?? '');
      if (row) {
        tap(this.serial, row.cx, row.cy);
        await waitForId(this.serial, 'action-seat', { timeout: 60000 });
        await tapId(this.serial, 'action-seat');
        const said = await this.toastText('toast-error', 40);
        this.check('offline: seating a guest says that nothing was saved', /Nicht gespeichert/.test(said), said.slice(0, 200));
        this.check('offline: the reservation is unchanged', this.field(id, 'status') === 'confirmed', this.field(id, 'status'));
        await this.shot('offline-nicht-gespeichert', { settle: false });
        await this.closeSheet('reservation-sheet');
      }
      await fault('mode=ok');
      let back = false;
      for (let i = 0; i < 30 && !back; i++) {
        await sleep(1500);
        back = !(await this.has('offline-banner').catch(() => true));
      }
      this.check('offline: the banner goes when the server is back', back);
      if (await this.has('reservation-sheet-close')) await this.closeSheet('reservation-sheet');
      if (await this.has('reservations-search-clear')) await tapId(this.serial, 'reservations-search-clear');
    } finally {
      await fault('mode=ok').catch(() => {});
      await this.prepare();
    }
  },

  // ── A whole evening ──────────────────────────────────────────────

  async evening() {
    await this.ensureDashboard();
    await this.settle();
    await this.shot('abend-1-start');
    await this.openTab('tab-reservierungen');
    await this.shot('abend-2-liste');
    // Without the guests of noon, also next to the guest below.
    await tapId(this.serial, 'status-confirmed');
    await sleep(800);
    await this.shot('abend-2-bestaetigt');
    const vera = this.own('Vera');
    // The newest one may be the call of `phoneform`; the guest of tonight has said yes.
    const tonight = sql(
      `select r.id from reservations r join guests g on g.id = r.guest_id where g.email = 'vera@${DOMAIN}' and r.guest_coming_at is not null`,
    )[0] ?? vera;
    await this.open(tonight);
    const facts = await this.readSheet('reservation-sheet');
    this.check('evening: who is coming, and that they said yes', /Hat zugesagt/.test(facts) && /Haselnuss/.test(facts) && /VIP/.test(facts), facts.slice(0, 300));
    await this.open(tonight);
    if (await this.twoPane()) {
      await tapId(this.serial, 'status-confirmed');
      await sleep(800);
    }
    await this.shot('abend-3-gast');
    await tapId(this.serial, 'action-seat');
    const seated = await this.becomes(() => this.field(tonight, 'status'), (v) => v === 'seated');
    this.check('evening: the guest sits', seated.ok, seated.value);
    await sleep(1500);
    await this.closeSheet('reservation-sheet');
    await this.openTab('tab-tische');
    await this.shot('abend-4-tische');
    await tapId(this.serial, 'open-floor-plan');
    await waitForId(this.serial, 'floor-plan', { timeout: 45000 });
    if (await this.twoPane()) {
      await tapId(this.serial, 'plan-table-T3');
      await waitForId(this.serial, 'table-sheet-title');
      await this.settle();
    }
    await this.shot('abend-5-raumplan');
    await tapId(this.serial, 'back');
    await this.openTab('tab-start');
    await tapId(this.serial, 'quick-walkin');
    await waitForId(this.serial, 'walkin-sheet-title');
    await this.shot('abend-6-walkin');
    await this.closeSheet('walkin-sheet');
    await this.open(tonight);
    await tapId(this.serial, 'action-complete');
    const over = await this.becomes(() => this.field(tonight, 'status'), (v) => v === 'completed');
    this.check('evening: the visit is completed', over.ok, over.value);
    await sleep(1500);
    await this.closeSheet('reservation-sheet');
    await this.openTab('tab-start');
    await tapId(this.serial, 'open-menu');
    await this.tapIdScrolling('menu-handover', 'menu-scroll');
    await sleep(1500);
    await this.shot('abend-7-uebergabe');
    await tapId(this.serial, 'back');
  },

  async host() {
    await this.world();
    // One flow that fails does not take the others with it.
    for (const flow of ['conflict', 'waiting', 'waitlist', 'phoneform', 'deposit', 'voucher', 'door', 'dayfacts', 'offline', 'evening']) {
      try {
        await this[flow]();
      } catch (err) {
        this.check(`${flow}: runs to its end`, false, String(err.message ?? err).slice(0, 300));
        await this.shot(`abbruch-${flow}`, { settle: false }).catch(() => {});
        await this.launch().catch(() => {});
      }
    }
  },
};

export const HOST_FLOW_NAMES = ['world', 'conflict', 'waiting', 'waitlist', 'phoneform', 'deposit', 'voucher', 'door', 'dayfacts', 'offline', 'evening', 'host'];
