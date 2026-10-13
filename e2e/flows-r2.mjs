// Flows added in staff round 2. They are methods of the `Run` class in
// flows.mjs (mixed in there) and use its helpers.
//
//   twopane   list and detail side by side on every screen, selection kept
//             across rotation and refresh (tablet); single pane on a phone
//   roles     what the logged-in device is offered matches its permissions
//   swipe     swipe a reservation row to the left: next step and cancel, cancel asks, undo works
//   deeplink  platzeo-staff://reservation/<id>, logged in and logged out
//   prefs     start screen, list density, vibration, accent, dev server field
//   handover  Schichtübergabe and the print dialogs
//   session   session ended on the server, device locked, expiry banner
//
// `roles` and `session` change rows of the LOCAL database named by
// STAFF_E2E_DB (docker container platzeo-local-db) to set a device's
// permission set, end its session or lock it, and put them back afterwards.

import { spawnSync } from 'node:child_process';
import {
  SCHEME,
  clearAppData,
  findAll,
  keyboardTop,
  findById,
  openDeepLink,
  pressBack,
  shell,
  sleep,
  swipe,
  tap,
  tapId,
  typeText,
  visibleText,
  waitForId,
  waitForText,
} from './adb.mjs';

const DB = process.env.STAFF_E2E_DB || 'platzeo_local';
const WAIT_FACTOR = Math.max(1, Number(process.env.STAFF_E2E_WAIT_FACTOR) || 1);

/** Run SQL in the local docker database. Returns the rows as lines. */
export function sql(statement) {
  const res = spawnSync(
    'docker',
    ['exec', 'platzeo-local-db', 'psql', '-U', 'platzeo', '-d', DB, '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement],
    { encoding: 'utf8' },
  );
  if (res.status !== 0) throw new Error(`psql failed: ${(res.stderr || res.stdout || '').trim()}`);
  return res.stdout.split(/\r?\n/).filter(Boolean);
}

// What a built-in role may do on a device (web/lib/permissions/roles.ts),
// reduced to what the app shows or hides.
const ROLE_CAN = {
  Inhaber: ['all', 'create', 'status', 'cancel', 'tableStatus', 'guests', 'activities', 'scan', 'bookingDelete'],
  Manager: ['all', 'create', 'status', 'cancel', 'tableStatus', 'guests', 'activities', 'scan', 'bookingDelete'],
  Empfang: ['all', 'create', 'status', 'cancel', 'tableStatus', 'guests', 'activities', 'scan'],
  Service: ['status', 'tableStatus', 'scan'],
  'Nur ansehen': [],
};

// The same abilities, from permission keys (for --device-permissions).
const KEY_TO_ABILITY = {
  'reservations.read_all': 'all',
  'reservations.create': 'create',
  'reservations.status': 'status',
  'reservations.cancel': 'cancel',
  'tables.set_status': 'tableStatus',
  'guests.read': 'guests',
  'resources.bookings.read': 'activities',
  'loyalty.scan': 'scan',
  'resources.bookings.delete': 'bookingDelete',
};

const RESERVATION_ROW = /^reservation-[0-9a-f-]{36}$/;

export const r2Flows = {
  /** The device this run logged in most recently, from the database. */
  deviceId() {
    const slug = this.opts.slug || 'alte-muehle';
    const rows = sql(
      `select d.id from staff_devices d join restaurants r on r.id = d.restaurant_id
       where r.slug = '${slug}' and d.platform = 'android'
       order by d.last_seen_at desc nulls last limit 1`,
    );
    if (!rows[0]) throw new Error(`no device of ${slug} in ${DB}`);
    return rows[0];
  },

  /**
   * Confirmed reservations from today on, at the restaurant of the run, that
   * can be seated now: no other party is seated at their table (or at one of
   * their combined tables). Ids, from the database.
   */
  seatableReservationIds() {
    const slug = this.opts.slug || 'alte-muehle';
    const rows = sql(
      `select r.id from reservations r join restaurants x on x.id = r.restaurant_id
       where x.slug = '${slug}' and r.status = 'confirmed'
         and r.date >= (now() at time zone 'Europe/Berlin')::date
         and not exists (
           select 1 from reservations s
           where s.restaurant_id = r.restaurant_id and s.status = 'seated' and s.id <> r.id
             and (s.table_id = r.table_id
                  or s.combined_table_ids ? r.table_id::text
                  or r.combined_table_ids ? s.table_id::text))`,
    );
    return new Set(rows);
  },

  async relogin() {
    clearAppData(this.serial);
    await sleep(1500);
    const state = await this.launch();
    if (state === 'login') await this.login();
    await this.settle();
  },

  /** Pull the list down to refresh it. */
  async pullToRefresh(scrollId) {
    const nodes = await this.nodes();
    const area = findById(nodes, scrollId)[0]?.bounds ?? nodes[0].bounds;
    const x = (area.x1 + area.x2) / 2;
    const h = area.y2 - area.y1;
    swipe(this.serial, x, area.y1 + h * 0.25, x, area.y1 + h * 0.75, 500);
    await sleep(2500);
    await this.settle();
  },

  /** First node whose testID matches and that can be tapped where it is. */
  async firstVisible(pattern, scrollId) {
    const nodes = await this.nodes();
    const screen = nodes[0].bounds;
    const area = scrollId ? (findById(nodes, scrollId)[0]?.bounds ?? screen) : screen;
    const bottom = area.y2 >= screen.y2 - 4 ? area.y2 - Math.round((screen.y2 - screen.y1) * 0.09) : area.y2;
    return findById(nodes, pattern).find((n) => n.bounds.y1 >= area.y1 && n.bounds.y2 <= bottom) ?? null;
  },

  /**
   * How many windows the app has. A bottom sheet is a second window; after
   * an intent from outside the UI dump can show the first one only.
   */
  appWindows() {
    const out = shell(this.serial, "dumpsys window windows | grep -E 'Window #[0-9]+ Window' | grep -c com.platzeo.staff", { allowFail: true }) || '0';
    return Number(String(out).trim().split(/\s+/).pop()) || 0;
  },

  async sheetTitle(prefix) {
    const node = findById(await this.nodes(), `${prefix}-title`)[0];
    return node ? node.text : null;
  },

  /** True when the sheet `prefix` is drawn inside the right-hand pane. */
  async inPane(prefix) {
    const nodes = await this.nodes();
    const pane = findById(nodes, 'detail-pane')[0];
    const sheet = findById(nodes, prefix)[0];
    return !!pane && !!sheet && sheet.bounds.x1 >= pane.bounds.x1 - 2 && sheet.bounds.x2 <= pane.bounds.x2 + 2;
  },

  /**
   * Select something in a list and check the detail next to it: the sheet
   * is in the pane, the list is still there, and the selection survives a
   * rotation and a refresh.
   */
  async paneCheck({ label, rowPattern, scrollId, sheet, shot, rotate = true }) {
    // The rows may start below the fold (Start has the numbers first).
    let row = await this.firstVisible(rowPattern, scrollId);
    for (let i = 0; i < 5 && !row && scrollId; i++) {
      const area = findById(await this.nodes(), scrollId)[0]?.bounds;
      if (!area) break;
      const x = (area.x1 + area.x2) / 2;
      const h = area.y2 - area.y1;
      swipe(this.serial, x, area.y1 + h * 0.7, x, area.y1 + h * 0.35, 400);
      await sleep(1000);
      row = await this.firstVisible(rowPattern, scrollId);
    }
    if (!row) {
      this.check(`${label}: there is a row to select`, false, `nothing matches ${rowPattern}`);
      return null;
    }
    tap(this.serial, row.cx, row.cy);
    await waitForId(this.serial, `${sheet}-title`, { timeout: 30000 });
    await this.settle();
    const title = await this.sheetTitle(sheet);
    this.check(`${label}: detail opens in the right-hand pane`, await this.inPane(sheet), `title "${title}"`);
    this.check(
      `${label}: the list stays visible next to the detail`,
      findById(await this.nodes(), row.id).length > 0,
    );
    if (shot) await this.shot(shot);

    if (rotate) {
      const before = this.orientation;
      const other = before === 'landscape' ? 'portrait' : 'landscape';
      await this.setOrientation(other);
      await this.settle();
      const turned = await this.sheetTitle(sheet);
      const stillTwo = await this.twoPane();
      this.check(
        `${label}: selection kept after turning to ${other}`,
        turned === title && (!stillTwo || (await this.inPane(sheet))),
        `title "${turned}", ${stillTwo ? 'two panes' : 'one pane'}`,
      );
      if (shot) await this.shot(`${shot}-gedreht`);
      await this.setOrientation(before);
      await this.settle();
    }
    if (scrollId) {
      await this.pullToRefresh(scrollId);
      this.check(`${label}: selection kept after a refresh`, (await this.sheetTitle(sheet)) === title);
    }
    return title;
  },

  async twopane() {
    await this.ensureDashboard();
    await this.settle();
    const two = await this.twoPane();
    const root = (await this.nodes())[0].bounds;
    const density = Number((shell(this.serial, 'wm density').match(/(\d+)\s*$/m) || [])[1] || 160) / 160;
    const dp = `${Math.round((root.x2 - root.x1) / density)} x ${Math.round((root.y2 - root.y1) / density)} dp`;
    this.log(`window ${dp}, ${two ? 'two panes' : 'one pane'}`);

    if (this.opts.expectPanes) {
      this.check(`layout is ${this.opts.expectPanes}-pane at ${dp}`, (two ? 'two' : 'one') === this.opts.expectPanes);
    } else if (this.kind === 'phone') {
      this.check(`a phone has one pane (${dp})`, !two);
    } else {
      this.check(`a tablet has two panes (${dp})`, two);
    }

    if (!two) {
      // Single pane: the detail is a bottom sheet over the list.
      await this.openTab('tab-reservierungen');
      await this.settle();
      const row = await this.firstVisible(RESERVATION_ROW, 'reservations-scroll');
      if (row) {
        tap(this.serial, row.cx, row.cy);
        await waitForId(this.serial, 'reservation-sheet-close');
        this.check('one pane: the detail is a sheet, not a pane', !(await this.has('detail-pane')));
        await this.shot('ein-bereich-reservierung');
        await this.closeSheet('reservation-sheet');
      }
      await this.openTab('tab-start');
      return;
    }

    const rail = findById(await this.nodes(), 'tab-start')[0];
    const railOnLeft = rail && rail.bounds.x2 < (root.x2 - root.x1) * 0.2 && rail.bounds.y1 < (root.y2 - root.y1) * 0.5;
    this.check(
      this.orientation === 'landscape' ? 'landscape: navigation is the rail on the left' : 'portrait: navigation is the bar at the bottom',
      this.orientation === 'landscape' ? !!railOnLeft : !railOnLeft,
    );

    // Start
    this.check('Start: empty pane says what to pick', await this.has('pane-placeholder'));
    await this.shot('zwei-start-leer');
    await this.paneCheck({
      label: 'Start',
      rowPattern: RESERVATION_ROW,
      scrollId: 'dashboard-scroll',
      sheet: 'reservation-sheet',
      shot: 'zwei-start-reservierung',
    });
    if (await this.has('quick-walkin')) {
      await this.tapIdScrolling('quick-walkin', 'dashboard-scroll');
      await waitForId(this.serial, 'walkin-sheet-title');
      this.check('Start: the walk-in form opens in the pane', await this.inPane('walkin-sheet'));
      await this.shot('zwei-start-walkin');
      pressBack(this.serial);
      await sleep(1200);
      this.check('Start: Back closes the form in the pane', !(await this.has('walkin-sheet-title')) && (await this.has('quick-walkin')));
    }

    // Reservierungen
    await this.openTab('tab-reservierungen');
    await this.settle();
    this.check('Reservierungen: empty pane says what to pick', !(await this.has('reservation-sheet-title')) && (await this.has('pane-placeholder')));
    await this.shot('zwei-reservierungen-leer');
    await this.paneCheck({
      label: 'Reservierungen',
      rowPattern: RESERVATION_ROW,
      scrollId: 'reservations-scroll',
      sheet: 'reservation-sheet',
      shot: 'zwei-reservierungen',
    });
    await tapId(this.serial, 'reservation-sheet-close');
    await sleep(800);
    this.check('Reservierungen: closing the detail empties the pane', !(await this.has('reservation-sheet-title')));

    // Kalender: the month on the left, the chosen day on the right.
    if (await this.has('tab-kalender')) {
      await this.openTab('tab-kalender');
      await this.settle();
      this.check('Kalender: today is shown next to the month', await this.inPane('day-sheet'));
      const dayTitle = await this.sheetTitle('day-sheet');
      await this.shot('zwei-kalender');
      const days = findById(await this.nodes(), /^day-\d{4}-\d{2}-\d{2}$/);
      const other = days.find((d) => /Reservierung/.test(d.desc) && !/heute/.test(d.desc)) ?? days[days.length - 1];
      if (other) {
        tap(this.serial, other.cx, other.cy);
        await sleep(1500);
        await this.settle();
        const picked = await this.sheetTitle('day-sheet');
        this.check('Kalender: picking a day changes the pane', !!picked && picked !== dayTitle, `"${dayTitle}" -> "${picked}"`);
        const row = await this.firstVisible(RESERVATION_ROW, 'day-sheet-scroll');
        if (row) {
          tap(this.serial, row.cx, row.cy);
          await waitForId(this.serial, 'reservation-sheet-title');
          this.check('Kalender: a reservation of the day opens on top in the pane', await this.inPane('reservation-sheet'));
          await this.shot('zwei-kalender-reservierung');
          await this.setOrientation(this.orientation === 'landscape' ? 'portrait' : 'landscape');
          this.check('Kalender: day and reservation kept after turning', (await this.sheetTitle('day-sheet')) === picked || (await this.has('reservation-sheet-title')));
          await this.setOrientation(this.orientation === 'landscape' ? 'portrait' : 'landscape');
          await tapId(this.serial, 'reservation-sheet-close');
          await sleep(900);
          this.check('Kalender: going back shows the day again', (await this.sheetTitle('day-sheet')) === picked && !(await this.has('reservation-sheet-title')));
        }
      }
    }

    // Tische
    if (await this.has('tab-tische')) {
      await this.openTab('tab-tische');
      await this.settle();
      this.check('Tische: empty pane says what to pick', await this.has('pane-placeholder') && !(await this.has('table-sheet-title')));
      await this.paneCheck({
        label: 'Tische',
        rowPattern: /^table-card-/,
        scrollId: 'tables-scroll',
        sheet: 'table-sheet',
        shot: 'zwei-tische',
      });

      // Raumplan
      await tapId(this.serial, 'open-floor-plan');
      await waitForId(this.serial, 'floor-plan', { timeout: 45000 });
      await this.settle();
      this.check('Raumplan: empty pane says what to pick', await this.has('pane-placeholder'));
      await this.shot('zwei-raumplan-leer');
      const table = findById(await this.nodes(), /^plan-table-/)[0];
      if (table) {
        tap(this.serial, table.cx, table.cy);
        await waitForId(this.serial, 'table-sheet-title');
        const title = await this.sheetTitle('table-sheet');
        this.check('Raumplan: the table opens in the pane, the plan stays', (await this.inPane('table-sheet')) && (await this.has('floor-plan')));
        await this.shot('zwei-raumplan-tisch');
        await this.setOrientation(this.orientation === 'landscape' ? 'portrait' : 'landscape');
        // The plan is fitted again after the turn; give the dump a moment.
        let kept = false;
        for (let i = 0; i < 8 && !kept; i++) {
          kept = (await this.sheetTitle('table-sheet').catch(() => null)) === title;
          if (!kept) await sleep(1000);
        }
        this.check('Raumplan: selection kept after turning', kept);
        await this.shot('zwei-raumplan-tisch-gedreht');
        await this.setOrientation(this.orientation === 'landscape' ? 'portrait' : 'landscape');
      }
      await tapId(this.serial, 'back');
      await sleep(800);
    }

    // Menü and what is behind it
    await this.openTab('tab-start');
    await tapId(this.serial, 'open-menu');
    await waitForId(this.serial, 'menu-settings');
    this.check('Menü: the account is shown next to the menu', await this.inPane('account-pane'));
    await this.shot('zwei-menue');

    if (await this.has('menu-guests')) {
      await tapId(this.serial, 'menu-guests');
      await this.titleBecomes('Gäste');
      await this.settle();
      this.check('Gäste: empty pane says what to pick', await this.has('pane-placeholder') && !(await this.has('guest-sheet-title')));
      await this.paneCheck({
        label: 'Gäste',
        rowPattern: /^guest-[0-9a-f-]{36}$/,
        scrollId: 'guests-scroll',
        sheet: 'guest-sheet',
        shot: 'zwei-gaeste',
      });
      await tapId(this.serial, 'back');
      await waitForId(this.serial, 'menu-settings');
    }

    if (await this.has('menu-activities')) {
      await tapId(this.serial, 'menu-activities');
      await this.titleBecomes('Aktivitäten');
      await this.settle();
      // Today may have no bookings: look at the coming and the past ones.
      for (const scope of ['activities-scope-today', 'activities-scope-upcoming', 'activities-scope-past']) {
        if (await this.firstVisible(/^booking-[0-9a-f-]{36}$/, 'activities-scroll')) break;
        await tapId(this.serial, scope);
        await sleep(1200);
      }
      await this.shot('zwei-aktivitaeten-leer');
      await this.paneCheck({
        label: 'Aktivitäten',
        rowPattern: /^booking-[0-9a-f-]{36}$/,
        scrollId: 'activities-scroll',
        sheet: 'booking-sheet',
        shot: 'zwei-aktivitaeten',
      });
      await tapId(this.serial, 'back');
      await waitForId(this.serial, 'menu-settings');
    }

    if (await this.has('menu-handover')) {
      await tapId(this.serial, 'menu-handover');
      await this.titleBecomes('Schichtübergabe');
      await this.settle();
      this.check('Schichtübergabe: numbers on the left, empty pane on the right', (await this.has('handover-numbers')) && (await this.has('pane-placeholder')));
      await this.shot('zwei-schichtuebergabe');
      await tapId(this.serial, 'back');
      await waitForId(this.serial, 'menu-settings');
    }

    await tapId(this.serial, 'menu-settings');
    await this.titleBecomes('Einstellungen');
    await sleep(800);
    this.check('Einstellungen: sections on the left, the first one open on the right', (await this.sheetTitle('settings-pane')) === 'Darstellung' && (await this.inPane('settings-pane')));
    await tapId(this.serial, 'settings-section-device');
    await sleep(800);
    this.check('Einstellungen: picking a section changes the pane', (await this.sheetTitle('settings-pane')) === 'Konto und Gerät');
    await this.shot('zwei-einstellungen');
    await this.setOrientation(this.orientation === 'landscape' ? 'portrait' : 'landscape');
    // A small tablet has one pane after the turn: Einstellungen is then one
    // list of blocks and has no pane to keep a section in.
    if (await this.twoPane()) {
      this.check('Einstellungen: section kept after turning', (await this.sheetTitle('settings-pane')) === 'Konto und Gerät');
    } else {
      this.check('Einstellungen: one pane after turning, the sections are blocks of one list', await this.has('settings-section-look'));
    }
    await this.shot('zwei-einstellungen-gedreht');
    await this.setOrientation(this.orientation === 'landscape' ? 'portrait' : 'landscape');
    await tapId(this.serial, 'back');
    await waitForId(this.serial, 'menu-settings');
    await tapId(this.serial, 'back');
    await sleep(800);
  },

  /**
   * What the app offers matches what the device may do. Log in first with
   * --slug/--email (or pass --relogin to do it here). The expectation comes
   * from the role name the app shows, or from --device-permissions, which
   * also sets that permission set on the device in the local database.
   */
  async roles() {
    if (this.opts.relogin) await this.relogin();
    await this.ensureDashboard();

    let deviceId = null;
    let abilities;
    if (this.opts.devicePermissions) {
      const keys = this.opts.devicePermissions.split(',').map((k) => k.trim()).filter(Boolean);
      deviceId = this.deviceId();
      sql(`update staff_devices set permissions = '${JSON.stringify(keys)}'::jsonb where id = '${deviceId}'`);
      this.log(`device ${deviceId}: permission set limited to ${keys.join(', ')}`);
      abilities = keys.map((k) => KEY_TO_ABILITY[k]).filter(Boolean);
      // The app asks for its rights again when it starts.
      await this.launch();
      await this.settle();
    }

    try {
      await tapId(this.serial, 'open-menu');
      const roleNode = await waitForId(this.serial, 'menu-role');
      const role = roleNode.text;
      if (!abilities) abilities = ROLE_CAN[role];
      this.check(`role is shown in German ("${role}")`, !!role && !/_|owner|host|viewer/i.test(role));
      if (!abilities) {
        this.check(`known role`, false, `no expectation for "${role}"; pass --device-permissions`);
        return;
      }
      const can = (a) => abilities.includes(a);
      const tag = this.opts.devicePermissions ? `eingeschraenkt` : role.toLowerCase().replace(/\s+/g, '-');
      this.log(`checking as ${role}${this.opts.devicePermissions ? ' with a limited device' : ''}: ${abilities.join(', ') || 'read only'}`);

      this.check(`Menü: Gäste ${can('guests') ? 'offered' : 'hidden'}`, (await this.has('menu-guests')) === can('guests'));
      this.check(`Menü: Aktivitäten ${can('activities') ? 'offered' : 'hidden'}`, (await this.has('menu-activities')) === can('activities'));
      await this.shot(`rolle-${tag}-menue`);
      await tapId(this.serial, 'back');
      await sleep(800);

      // Start
      await this.openTab('tab-start');
      await this.settle();
      this.check(`Start: Walk-in and Reservierung ${can('create') ? 'offered' : 'hidden'}`, (await this.has('quick-walkin')) === can('create') && (await this.has('quick-reservation')) === can('create'));
      this.check(`Start: Gast suchen ${can('guests') ? 'offered' : 'hidden'}`, (await this.has('quick-guests')) === can('guests'));
      this.check(`Start: QR-Code scannen ${can('scan') || can('status') ? 'offered' : 'hidden'}`, (await this.has('quick-scan')) === (can('scan') || can('status')));
      this.check(`Kalender tab ${can('all') ? 'offered' : 'hidden'}`, (await this.has('tab-kalender')) === can('all'));
      await this.shot(`rolle-${tag}-start`);

      // Reservierungen
      await this.openTab('tab-reservierungen');
      await this.settle();
      this.check(`Reservierungen: other days ${can('all') ? 'offered' : 'hidden'}`, (await this.has('scope-upcoming')) === can('all'));
      this.check(`Reservierungen: new reservation ${can('create') ? 'offered' : 'hidden'}`, (await this.has('new-reservation')) === can('create'));
      await this.shot(`rolle-${tag}-reservierungen`);
      // A reservation that is still open, to look at its buttons.
      if (await this.has('status-confirmed')) {
        await tapId(this.serial, 'status-confirmed');
        await sleep(1200);
      }
      const row = await this.firstVisible(RESERVATION_ROW, 'reservations-scroll');
      if (row) {
        if (!can('guests')) {
          this.check('Reservierungen: rows carry names only', !/@/.test(visibleText(await this.nodes()).join(' ')));
        }
        tap(this.serial, row.cx, row.cy);
        await waitForId(this.serial, 'reservation-sheet-title');
        await this.settle();
        const nodes = await this.nodes();
        const has = (id) => findById(nodes, id).length > 0;
        this.check(`Reservierung: seat and no-show ${can('status') ? 'offered' : 'hidden'}`, has('action-seat') === can('status') && has('action-noshow') === can('status'));
        this.check(`Reservierung: Absagen ${can('cancel') ? 'offered' : 'hidden'}`, has('action-cancel') === can('cancel'));
        if (!can('status') && !can('cancel')) {
          this.check('Reservierung: says that this device can only look', has('reservation-readonly'));
        }
        if (!can('guests')) {
          const texts = visibleText(nodes).join(' ');
          // "Telefon" alone is the channel the reservation came in by.
          this.check('Reservierung: no e-mail address or phone number', !/@|\+\d\d ?\d|E-Mail/.test(texts));
        }
        await this.shot(`rolle-${tag}-reservierung`);
        await this.closeSheet('reservation-sheet');
      } else {
        this.log('no confirmed reservation today: buttons of the detail not checked');
      }
      if (await this.has('status-all')) await tapId(this.serial, 'status-all');

      // Tische
      if (await this.has('tab-tische')) {
        await this.openTab('tab-tische');
        await this.settle();
        const card = await this.firstVisible(/^table-card-/, 'tables-scroll');
        if (card) {
          tap(this.serial, card.cx, card.cy);
          await waitForId(this.serial, 'table-sheet-title');
          await sleep(800);
          this.check(`Tisch: status control ${can('tableStatus') ? 'offered' : 'hidden'}`, (await this.has('table-status-free')) === can('tableStatus'));
          await this.shot(`rolle-${tag}-tisch`);
          await this.closeSheet('table-sheet');
        }
      }

      // Einstellungen says what the device may do.
      await this.openTab('tab-start');
      await tapId(this.serial, 'open-menu');
      await waitForId(this.serial, 'menu-settings');
      await tapId(this.serial, 'menu-settings');
      await this.titleBecomes('Einstellungen');
      // On a tablet the section is a row to tap; on a phone it is further
      // down the one page.
      if (await this.twoPane()) await tapId(this.serial, 'settings-section-device');
      else await this.tapIdScrolling('settings-role', 'settings-scroll').catch(() => {});
      await sleep(900);
      const settingsTexts = visibleText(await this.nodes()).join(' | ');
      this.check('Einstellungen: lists what this device may do', /Was dieses Gerät darf/.test(settingsTexts) || (await this.has('settings-role')));
      await this.shot(`rolle-${tag}-einstellungen`);
      await tapId(this.serial, 'back');
      await waitForId(this.serial, 'menu-settings');
      await tapId(this.serial, 'back');
      await sleep(600);
    } finally {
      if (deviceId) {
        sql(`update staff_devices set permissions = null where id = '${deviceId}'`);
        this.log(`device ${deviceId}: permission set removed again`);
      }
    }
  },

  /**
   * A 403 for an action the app still offers: the device's rights are cut
   * on the server while the reservation is open, then the button is pressed.
   */
  async forbidden() {
    await this.ensureDashboard();
    const deviceId = this.deviceId();
    await this.openTab('tab-reservierungen');
    await this.settle();
    if (await this.has('status-confirmed')) await tapId(this.serial, 'status-confirmed');
    await sleep(1200);
    const row = await this.firstVisible(RESERVATION_ROW, 'reservations-scroll');
    if (!row) {
      this.check('forbidden: there is a confirmed reservation to try', false);
      return;
    }
    tap(this.serial, row.cx, row.cy);
    await waitForId(this.serial, 'action-seat');
    // From now on the device may only look.
    sql(`update staff_devices set permissions = '["reservations.read","reservations.read_all","tables.read","settings.read"]'::jsonb where id = '${deviceId}'`);
    try {
      await tapId(this.serial, 'action-seat');
      // The message is up for six seconds: read it from the same dump
      // that shows it.
      let texts = '';
      for (let i = 0; i < 25 && !/nicht ändern/.test(texts); i++) {
        const nodes = await this.nodes(2).catch(() => []);
        if (findById(nodes, 'toast-error').length) texts = visibleText(nodes).join(' | ');
        else await sleep(300);
      }
      this.check('refused action: a German sentence names what is not allowed', /darf den Status von Reservierungen nicht ändern/.test(texts), texts.slice(0, 200));
      await this.shot('verweigert-meldung', { settle: false });
      // The app fetches its rights again and stops offering the action.
      let hidden = false;
      for (let i = 0; i < 15 && !hidden; i++) {
        await sleep(1000);
        hidden = !(await this.has('action-seat').catch(() => true));
      }
      this.check('refused action: the button is gone after the rights were read again', hidden);
      await this.shot('verweigert-danach');
    } finally {
      sql(`update staff_devices set permissions = null where id = '${deviceId}'`);
    }
    if (await this.has('reservation-sheet-close')) await this.closeSheet('reservation-sheet');
    await this.launch();
    await this.settle();
  },

  /** Swipe actions on reservation rows. Writes: use a restaurant that may change. */
  async swipe() {
    await this.ensureDashboard();
    // The flow swipes a reservation of its own: it used to take a real
    // guest's and seat it (S3CS-04). Entered in the app like a phone call;
    // when the table the server chose has a party on it now, the flow moves
    // its own reservation to a free table in the database.
    const stamp = Date.now().toString(36);
    const slug = this.opts.slug || 'alte-muehle';
    await this.tapIdScrolling('quick-reservation', 'dashboard-scroll');
    await waitForId(this.serial, 'new-reservation-sheet-title');
    await this.fill('new-reservation-sheet', 'field-first-name', 'Wisch');
    await this.fill('new-reservation-sheet', 'field-last-name', `E2E-${stamp}`);
    await this.fill('new-reservation-sheet', 'field-phone', '04012345678');
    await this.tapSubmit('new-reservation-submit', 'new-reservation-sheet');
    await this.resultAfter(/^Anlegen$/i);
    for (let i = 0; i < 20 && (await this.has('new-reservation-sheet-title').catch(() => true)); i++) await sleep(1000);
    const ownId =
      sql(
        `select r.id from reservations r join guests g on g.id = r.guest_id where g.last_name = 'E2E-${stamp}' and r.status = 'confirmed'`,
      )[0] ?? null;
    if (!ownId) {
      this.check('swipe: an own reservation is created', false, `no confirmed reservation of E2E-${stamp}`);
      return;
    }
    if (!this.seatableReservationIds().has(ownId)) {
      sql(
        `update reservations set table_id = (
           select t.id from tables t join restaurants x on x.id = t.restaurant_id
           where x.slug = '${slug}' and t.status = 'free'
             and not exists (select 1 from reservations s where s.table_id = t.id and s.status = 'seated')
             and not exists (select 1 from reservations s where s.status = 'seated' and s.combined_table_ids ? t.id::text)
           order by t.max_capacity desc limit 1),
         combined_table_ids = '[]'::jsonb
         where id = '${ownId}'`,
      );
    }
    try {
      await this.swipeOwn(ownId);
    } finally {
      // Nothing of the flow's stays in the way: its reservation is called off
      // in the database (no mail goes out from there).
      sql(`update reservations set status = 'cancelled' where id = '${ownId}' and status in ('confirmed', 'seated')`);
    }
  },

  async swipeOwn(ownId) {
    await this.openTab('tab-reservierungen');
    await this.settle();
    if (await this.has('scope-upcoming')) {
      await tapId(this.serial, 'scope-upcoming');
      await this.settle();
    }
    // A flow that ran before may have left its search text in the field.
    if (await this.has('reservations-search-clear')) {
      await tapId(this.serial, 'reservations-search-clear');
      await this.hideKeyboard();
      await this.settle();
    }
    await tapId(this.serial, 'status-confirmed');
    await sleep(1200);
    // Seating is refused at a table where another party still sits (a
    // seeded party from days ago, or a walk-in of an earlier run), and the
    // first confirmed row is often such one. Take a row whose table is free.
    const seatable = new Set([...this.seatableReservationIds()].filter((x) => x === ownId));
    let row = null;
    for (let i = 0; i < 6 && !row; i++) {
      const nodes = await this.nodes();
      const area = findById(nodes, 'reservations-scroll')[0]?.bounds;
      row = findById(nodes, RESERVATION_ROW).find(
        (n) => seatable.has(n.id.replace('reservation-', '')) && (!area || (n.bounds.y1 >= area.y1 && n.bounds.y2 <= area.y2 - 60)),
      ) ?? null;
      if (!row && area) {
        const x = (area.x1 + area.x2) / 2;
        const h = area.y2 - area.y1;
        swipe(this.serial, x, area.y1 + h * 0.7, x, area.y1 + h * 0.3, 400);
        await sleep(1200);
      }
    }
    if (!row) {
      this.check(
        'swipe: there is a confirmed reservation at a free table',
        false,
        seatable.size
          ? 'its row did not come into view'
          : 'no free table for it; complete the parties that still sit (Tische, "Frei")',
      );
      return;
    }
    const id = row.id.replace('reservation-', '');
    const { x1, x2 } = row.bounds;
    const w = x2 - x1;
    // A slow drag: a quick flick is not always taken as a swipe of the row
    // on the emulators.
    const drag = (from, to) => swipe(this.serial, x1 + w * from, row.cy, x1 + w * to, row.cy, 800);

    // To the left: cancel, which asks first.
    // adb's synthetic drag is not always taken as a swipe of the row on a
    // loaded emulator: try up to three times and say how often it took.
    const uncover = async (from, to, testID) => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        drag(from, to);
        const node = await waitForId(this.serial, testID, { timeout: 9000 }).catch(() => null);
        if (node) {
          if (attempt > 1) this.log(`${testID}: the drag was taken on attempt ${attempt}`);
          return node;
        }
      }
      return null;
    };
    const cancel = await uncover(0.8, 0.3, `swipe-cancelled-${id}`);
    this.check('swipe left uncovers the buttons ("Absagen")', !!cancel);
    await this.shot('wischen-absagen', { settle: false });
    if (cancel) {
      tap(this.serial, cancel.cx, cancel.cy);
      const asked = await waitForText(this.serial, 'Reservierung absagen?', { timeout: 30000 }).catch(() => null);
      this.check('"Absagen" asks before it cancels', !!asked);
      await this.shot('wischen-absagen-frage', { settle: false });
      const no = findAll(await this.nodes(), /^Nicht absagen$/i)[0];
      if (no) tap(this.serial, no.cx, no.cy);
      await sleep(1200);
      const still = findById(await this.nodes(), row.id)[0];
      this.check('"Nicht absagen" leaves the reservation as it was', !!still && /Bestätigt/.test(still.desc));
    }

    // The same swipe uncovers the next step next to "Absagen".
    const seat = await uncover(0.8, 0.3, `swipe-seated-${id}`);
    this.check('the swipe also uncovers "An den Tisch"', !!seat);
    await this.shot('wischen-setzen', { settle: false });
    if (seat) {
      tap(this.serial, seat.cx, seat.cy);
      // The message stays for eight seconds and a dump takes two to four:
      // "Rückgängig" is tapped from the first dump that shows it, and the
      // screenshot comes after the tap. Looking first and tapping later
      // tapped the list under a message that was gone.
      const { toast, undo, error } = await this.tapUndo();
      this.check('seating by swipe reports success', toast, error);
      this.check('the message offers "Rückgängig"', !!undo && /Rückgängig/.test(undo.desc || undo.text || 'Rückgängig'));
      await this.shot('wischen-gesetzt', { settle: false });
      if (undo) {
        await sleep(2500);
        await tapId(this.serial, 'status-all');
        await this.settle();
        // With every status shown the row can be far down the list.
        let back = findById(await this.nodes(), row.id)[0];
        for (let i = 0; i < 8 && !back; i++) {
          const area = findById(await this.nodes(), 'reservations-scroll')[0]?.bounds;
          if (!area) break;
          const x = (area.x1 + area.x2) / 2;
          const h = area.y2 - area.y1;
          swipe(this.serial, x, area.y1 + h * 0.7, x, area.y1 + h * 0.3, 400);
          await sleep(1200);
          back = findById(await this.nodes(), row.id)[0];
        }
        const stored = sql(`select status from reservations where id = '${id}'`)[0];
        this.check(
          '"Rückgängig" puts the reservation back to "Bestätigt"',
          !!back && /Bestätigt/.test(back.desc) && stored === 'confirmed',
          `${back ? back.desc : 'row not found in the list'}; database: ${stored}`,
        );
        await this.shot('wischen-rueckgaengig');
      }
    }
    if (await this.has('status-all')) await tapId(this.serial, 'status-all');
    if (await this.has('scope-today')) await tapId(this.serial, 'scope-today');
  },

  /** platzeo-staff://reservation/<id>, logged in and after a login. */
  async deeplink() {
    await this.ensureDashboard();
    await this.openTab('tab-reservierungen');
    await this.settle();
    const row = await this.firstVisible(RESERVATION_ROW, 'reservations-scroll');
    if (!row) {
      this.check('deep link: there is a reservation to link to', false);
      return;
    }
    const id = row.id.replace('reservation-', '');
    const name = (row.desc.split(', ')[1] || '').trim();
    await this.openTab('tab-start');

    openDeepLink(this.serial, `${SCHEME}://reservation/${id}`);
    // Tablet: the reservation is in the pane and in the dump. Phone: it is
    // a sheet, which the dump does not always show after an intent, so a
    // second window of the app counts as "the sheet is open".
    const opened = async () => {
      for (let i = 0; i < 30; i++) {
        const title = await this.sheetTitle('reservation-sheet').catch(() => null);
        // While the reservation loads the sheet is titled "Reservierung".
        if (title === name) return 'right';
        if (title && title !== 'Reservierung') return `wrong: "${title}"`;
        if (!(await this.twoPane().catch(() => false)) && this.appWindows() >= 2) return 'sheet';
        await sleep(1500);
      }
      return 'nothing';
    };
    let state = await opened();
    this.check('deep link opens the reservation while logged in', state === 'right' || state === 'sheet', `${state}, expected "${name}"`);
    await this.shot('deeplink-angemeldet', { settle: false });
    if (await this.has('reservation-sheet-close')) await this.closeSheet('reservation-sheet');
    else pressBack(this.serial);
    await sleep(1200);

    // Logged out: the link leads to the login, and the login to the reservation.
    clearAppData(this.serial);
    await sleep(1500);
    openDeepLink(this.serial, `${SCHEME}://reservation/${id}`);
    const where = await this.waitForApp();
    this.check('deep link while logged out shows the login', where === 'login');
    await this.shot('deeplink-abgemeldet', { settle: false });
    const { mintToken } = await import('./mint-token.mjs');
    openDeepLink(this.serial, `${SCHEME}://login?token=${mintToken({ slug: this.opts.slug, email: this.opts.email }).token}`);
    // Wait until the login screen is gone, then for the reservation.
    for (let i = 0; i < 60; i++) {
      await sleep(1500);
      if (!findAll(await this.nodes(2).catch(() => []), 'Mit QR-Code anmelden').length) break;
    }
    state = await opened();
    this.check('after the login the linked reservation opens', state === 'right' || state === 'sheet', `${state}, expected "${name}"`);
    await this.shot('deeplink-nach-anmeldung', { settle: false });
    if (await this.has('reservation-sheet-close')) await this.closeSheet('reservation-sheet');
    else pressBack(this.serial);
    await sleep(1200);

    openDeepLink(this.serial, `${SCHEME}://reservation/not-an-id`);
    await sleep(4000);
    this.check('a link without a valid id falls back to a normal screen', (await this.has('screen-title')) && !(await this.has('reservation-sheet-title')));
  },

  /** Einstellungen: the preferences do what they say. */
  async prefs() {
    await this.ensureDashboard();
    const two = await this.twoPane();
    const openSettings = async () => {
      await this.openTab('tab-start');
      await tapId(this.serial, 'open-menu');
      await waitForId(this.serial, 'menu-settings');
      await tapId(this.serial, 'menu-settings');
      await this.titleBecomes('Einstellungen');
    };
    const section = async (key) => {
      if (two) {
        await tapId(this.serial, `settings-section-${key}`);
        await sleep(700);
      }
    };
    const choose = async (testID) => {
      if (two) await tapId(this.serial, testID);
      else await this.tapIdScrolling(testID, 'settings-scroll');
      await sleep(700);
    };
    const rowHeight = async () => {
      await this.openTab('tab-reservierungen');
      await this.settle();
      const row = await this.firstVisible(RESERVATION_ROW, 'reservations-scroll');
      return row ? row.bounds.y2 - row.bounds.y1 : 0;
    };

    const normal = await rowHeight();
    await openSettings();
    await section('look');
    await choose('density-compact');
    await this.shot('einstellungen-darstellung');
    const compact = await rowHeight();
    await this.shot('liste-kompakt');
    this.check('list density "Kompakt" makes the rows lower', compact > 0 && compact < normal, `${normal} px -> ${compact} px`);
    await openSettings();
    await section('look');
    await choose('density-comfortable');

    await choose('accent-platzeo');
    await this.shot('einstellungen-akzent-platzeo');
    const note = findById(await this.nodes(), 'accent-note')[0];
    this.check('accent "Platzeo-Grün" is explained', !!note && /grün/.test(note.text));
    await choose('accent-restaurant');

    await section('use');
    await choose('haptics-off');
    const off = findById(await this.nodes(), 'haptics-off')[0];
    this.check('vibration can be switched off', !!off && off.selected);
    await choose('haptics-on');
    await choose('start-screen-reservations');
    await this.shot('einstellungen-bedienung');
    await this.launch();
    this.check('start screen "Reservierungen" is shown after a restart', await this.titleBecomes('Reservierungen', 20));
    await openSettings();
    await section('use');
    await choose('start-screen-dashboard');

    await section('dev');
    if (!two) await this.tapIdScrolling('dev-api-base', 'settings-scroll').catch(() => {});
    this.check('dev build: the server address can be set', await this.has('dev-api-base'));
    await this.shot('einstellungen-entwicklung');
    pressBack(this.serial);
    await sleep(600);
    if (!(await this.has('menu-settings'))) pressBack(this.serial);
    await this.openTab('tab-start');
  },

  /** Schichtübergabe, and that both print buttons reach the system dialog. */
  async handover() {
    await this.ensureDashboard();
    await tapId(this.serial, 'open-menu');
    await waitForId(this.serial, 'menu-handover');
    await tapId(this.serial, 'menu-handover');
    this.check('Schichtübergabe opens from the menu', await this.titleBecomes('Schichtübergabe'));
    await this.settle();
    const nodes = await this.nodes();
    this.check('Schichtübergabe shows the numbers of the day', findById(nodes, 'handover-served').length > 0 && findById(nodes, 'handover-noshows').length > 0);
    await this.shot('schichtuebergabe');

    const printOpens = async (buttonId, name) => {
      await tapId(this.serial, buttonId);
      let spooler = false;
      for (let i = 0; i < 20 && !spooler; i++) {
        await sleep(1000);
        spooler = /printspooler/.test(shell(this.serial, 'dumpsys window | grep -E "mCurrentFocus|mFocusedApp"', { allowFail: true }) || '');
      }
      this.check(`${name}: the system print dialog opens`, spooler);
      if (spooler) {
        await sleep(2500);
        await this.shot(`drucken-${name}`, { settle: false });
        pressBack(this.serial);
        await sleep(1500);
        if (/printspooler/.test(shell(this.serial, 'dumpsys window | grep mCurrentFocus', { allowFail: true }) || '')) pressBack(this.serial);
        await sleep(1200);
      }
    };
    await printOpens('print-handover', 'schichtuebergabe');
    await tapId(this.serial, 'back');
    await waitForId(this.serial, 'menu-settings');
    await tapId(this.serial, 'back');
    await this.openTab('tab-reservierungen');
    await this.settle();
    if (await this.has('print-reservations')) await printOpens('print-reservations', 'reservierungsliste');
    else this.log('no reservations today: the list has no print button');
    await this.openTab('tab-start');
  },

  /** Tap the button of a system dialog by its words. */
  async dialogButton(re) {
    for (let i = 0; i < 12; i++) {
      const node = findAll(await this.nodes().catch(() => []), re).pop();
      if (node) {
        tap(this.serial, node.cx, node.cy);
        await sleep(900);
        return true;
      }
      await sleep(700);
    }
    return false;
  },

  /**
   * After pressing a button that may first ask ("Trotzdem anlegen?"): tap
   * the dialog's button `confirm` if it comes up, and return the words of
   * the message that follows. Dialog and message are looked for in the same
   * loop, because the message is gone after a few seconds.
   */
  async resultAfter(confirm) {
    for (let i = 0; i < 45; i++) {
      const nodes = await this.nodes(2).catch(() => []);
      if (findById(nodes, 'toast-success').length || findById(nodes, 'toast-error').length) {
        return visibleText(nodes).join(' | ');
      }
      // Only a button of the system dialog. A button of the app with the same
      // word is not the answer to a question: with "Einlösen" this loop went
      // on to tap the reward buttons of a loyalty card and redeemed five
      // rewards instead of one.
      const button = confirm
        ? findAll(nodes, confirm)
            .filter((n) => /^android:id\/button\d$/.test(n.id))
            .pop()
        : null;
      if (button) {
        this.log(`dialog: tapped "${button.text}"`);
        tap(this.serial, button.cx, button.cy);
      }
      await sleep(300);
    }
    return '';
  },

  /**
   * Wait for the message that follows a change and tap its "Rückgängig" in
   * the same breath. Returns whether a message came and the button's node
   * (null when the message had none or was gone before a dump caught it).
   */
  async tapUndo(tries = 25) {
    let toast = false;
    for (let i = 0; i < tries; i++) {
      const nodes = await this.nodes(2).catch(() => []);
      const undo = findById(nodes, 'toast-action')[0];
      if (undo) {
        tap(this.serial, undo.cx, undo.cy);
        return { toast: true, undo, error: '' };
      }
      // Refused, for example "An Tisch T1 sitzt noch …": say what the app said.
      const refused = findById(nodes, 'toast-error')[0];
      if (refused) return { toast: false, undo: null, error: refused.desc || refused.text || 'error message' };
      if (findById(nodes, 'toast-success').length) toast = true;
      else if (toast) break; // the message came and went without the button
      await sleep(200);
    }
    return { toast, undo: null, error: '' };
  },

  /** The words of the message that is up, or '' when none shows in time. */
  async toastText(kind = 'toast-success', tries = 30) {
    for (let i = 0; i < tries; i++) {
      const nodes = await this.nodes(2).catch(() => []);
      if (findById(nodes, kind).length) return visibleText(nodes).join(' | ');
      await sleep(300);
    }
    return '';
  },

  /** Type into the field with this testID inside the sheet `sheet`. */
  async fill(sheet, fieldId, value) {
    await this.tapIdScrolling(fieldId, await this.paneScroll(sheet));
    await sleep(600);
    typeText(this.serial, value);
    await sleep(400);
    await this.hideKeyboard();
  },

  /**
   * Set the time picker `prefix` to the current quarter hour of the
   * restaurant (Europe/Berlin): open it, scroll the hours sideways until the
   * hour shows, tap hour and minute, close it.
   */
  async pickTimeNow(prefix, at = null) {
    const parts = new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const hh = at ? at.slice(0, 2) : parts.find((p) => p.type === 'hour').value;
    const minute = at ? Number(at.slice(3, 5)) : Number(parts.find((p) => p.type === 'minute').value);
    const mm = String(Math.floor(minute / 15) * 15).padStart(2, '0');
    await this.tapIdScrolling(prefix, await this.paneScroll('new-reservation-sheet'));
    await sleep(800);
    const hourId = `${prefix}-hour-${hh}`;
    // The dump also lists hours scrolled out of view, with bounds turned
    // inside out (x2 < x1); only the hours with a real width are on screen.
    // The swipe runs over those: across the whole screen it began in the
    // list pane of a tablet, the row never moved, and after midnight the
    // form kept 19:00 instead of 00:00 (S3CT-02).
    let taps = 0;
    for (let i = 0; i < 16; i++) {
      const nodes = await this.nodes();
      const row = findById(nodes, new RegExp(`^${prefix}-hour-`)).filter((n) => n.bounds.x2 > n.bounds.x1);
      if (!row.length) break;
      const cell = Math.max(...row.map((n) => n.bounds.x2 - n.bounds.x1));
      const hit = row.find((n) => n.id === hourId && n.bounds.x2 - n.bounds.x1 >= cell * 0.6);
      if (hit?.selected) break;
      // A tap while the row still coasts from the last swipe only stops it:
      // tap, and let the next look confirm the hour is selected.
      if (hit) {
        if (++taps > 3) break;
        tap(this.serial, hit.cx, hit.cy);
        await sleep(600);
        continue;
      }
      // Sideways over the visible part of the row, towards the hour we want.
      const y = row[0].cy;
      const x1 = Math.min(...row.map((n) => n.bounds.x1));
      const x2 = Math.max(...row.map((n) => n.bounds.x2));
      const w = x2 - x1;
      const back = Number(hh) < Math.min(...row.map((n) => Number(n.id.slice(-2))));
      if (back) swipe(this.serial, x1 + w * 0.15, y, x1 + w * 0.85, y, 400);
      else swipe(this.serial, x1 + w * 0.85, y, x1 + w * 0.15, y, 400);
      await sleep(700);
    }
    await sleep(500);
    await tapId(this.serial, `${prefix}-minute-${mm}`);
    await sleep(500);
    // The field reads its time out in its description, "Uhrzeit: 19:00 Uhr".
    const field = findById(await this.nodes(), prefix)[0];
    const picked = !!field && `${field.desc} ${field.text}`.includes(`${hh}:${mm} Uhr`);
    await tapId(this.serial, prefix);
    await sleep(600);
    if (!picked) this.log(`time picker: ${hh}:${mm} was not taken`);
    return picked ? `${hh}:${mm}` : null;
  },

  /**
   * Move a reservation of the flow's own to a table nobody sits at, in the
   * database, when its table has a party on it now. False when no table is
   * free.
   */
  ensureSeatable(ownId) {
    if (this.seatableReservationIds().has(ownId)) return true;
    const slug = this.opts.slug || 'alte-muehle';
    // Only when a table is free: a subquery without a row would clear the
    // table instead.
    const moved = sql(
      `with free as (
         select t.id, t.name from tables t join restaurants x on x.id = t.restaurant_id
         where x.slug = '${slug}' and t.status = 'free'
           and not exists (select 1 from reservations s where s.table_id = t.id and s.status = 'seated')
           and not exists (select 1 from reservations s where s.status = 'seated' and s.combined_table_ids ? t.id::text)
         order by t.max_capacity desc limit 1)
       update reservations r set table_id = free.id, combined_table_ids = '[]'::jsonb
       from free where r.id = '${ownId}' returning free.name`,
    ).find((line) => !/^UPDATE \d+$/.test(line));
    if (moved) this.log(`own reservation moved to the free table ${moved}`);
    return !!moved && this.seatableReservationIds().has(ownId);
  },

  /** The first "Einlösen" button of a loyalty card that is shown, or null. */
  async firstRedeemButton() {
    for (let i = 0; i < 6; i++) {
      const nodes = await this.nodes();
      const buttons = findById(nodes, /^loyalty-redeem(-\d+)?$/).filter((n) => n.enabled !== false);
      const screen = nodes[0].bounds;
      const visible = buttons.find((n) => n.bounds.y2 <= screen.y2 * 0.9 && n.bounds.y1 >= screen.y1);
      if (visible) return visible;
      if (!findById(nodes, /^loyalty-reward-\d+$/).length) return null;
      // Further down the card.
      const x = (screen.x1 + screen.x2) / 2;
      swipe(this.serial, x, screen.y1 + (screen.y2 - screen.y1) * 0.7, x, screen.y1 + (screen.y2 - screen.y1) * 0.35, 450);
      await sleep(900);
    }
    return null;
  },

  /**
   * Close the on-screen keyboard if it is up. Back goes to the keyboard
   * first, so this never closes a sheet or a pane.
   */
  async hideKeyboard() {
    if (keyboardTop(this.serial) != null) {
      pressBack(this.serial);
      await sleep(700);
    }
  },

  /**
   * The writes that came with round 2, against the rules of the current
   * server: a caller with a phone number only, confirming a request and
   * taking that back, changing a reservation, entering and deleting an
   * activity booking, redeeming a reward, check-in by the reservation's
   * code. Writes data: use a restaurant that may change. Pass
   * --loyalty-token <qr token of a card with enough points>.
   */
  async writes2() {
    await this.ensureDashboard();
    const stamp = Date.now().toString(36);

    // 1. A caller who leaves a phone number and no e-mail address.
    await this.tapIdScrolling('quick-reservation', 'dashboard-scroll');
    await waitForId(this.serial, 'new-reservation-sheet-title');
    // For now, not 19:00: the check-in by code in 3b seats it at once, and a
    // table chosen for 19:00 can have a walk-in of `writes` on it right now,
    // which the server rightly refuses (S2P2-04).
    // --writes2-time books another time: the flow as it runs at another hour.
    const booked = await this.pickTimeNow('new-reservation-time', this.opts.writes2Time);
    await this.fill('new-reservation-sheet', 'field-first-name', 'Telefon');
    await this.fill('new-reservation-sheet', 'field-last-name', `R2-${stamp}`);
    await this.fill('new-reservation-sheet', 'field-phone', '04012345678');
    await this.shot('schreiben2-nur-telefon', { settle: false });
    await this.tapSubmit('new-reservation-submit', 'new-reservation-sheet');
    // A time outside the opening hours is a question, not a refusal. The
    // form closes when the server took the reservation.
    let texts = await this.resultAfter(/^Anlegen$/i);
    let closed = false;
    for (let i = 0; i < 20 && !closed; i++) {
      closed = !(await this.has('new-reservation-sheet-title').catch(() => true));
      if (!closed) await sleep(1000);
    }
    this.check('reservation with a phone number and no e-mail is created', closed && !/toast-error/.test(texts), closed ? '' : texts.slice(0, 240));

    // 2. Confirm a request, then take it back. The request is the
    // reservation of step 1, made a request in the database: confirming and
    // taking back a real guest's request mailed that guest twice (S3CS-04).
    const ownId = closed
      ? sql(
          `update reservations set status = 'pending' where status = 'confirmed' and guest_id in (select id from guests where last_name = 'R2-${stamp}') returning id`,
        )[0] ?? null
      : null;
    await this.openTab('tab-reservierungen');
    await this.settle();
    // Step 1 books the current quarter hour: the request is under "Heute".
    if (await this.has('scope-today')) await tapId(this.serial, 'scope-today');
    await this.settle();
    await tapId(this.serial, 'status-pending');
    let pending = null;
    if (ownId) {
      await tapId(this.serial, 'reservations-search');
      typeText(this.serial, `R2-${stamp}`);
      await this.hideKeyboard();
      // The change in the database sends no event: pull to refresh until the
      // row shows as a request.
      for (let i = 0; i < 6 && !pending; i++) {
        await this.pullToRefresh('reservations-scroll');
        await this.settle();
        const nodes = await this.nodes().catch(() => []);
        // Under the "Offen" filter; its line can say "Verspätet" instead of
        // "Offen" once the booked quarter hour has passed.
        if (!findById(nodes, 'status-pending')[0]?.selected) continue;
        pending = findById(nodes, `reservation-${ownId}`)[0] ?? null;
      }
    }
    const statusLine = async () => {
      const nodes = await this.nodes().catch(() => []);
      const line = findById(nodes, 'reservation-status')[0];
      if (!line) return '';
      return visibleText(nodes.filter((n) => n.bounds.y1 >= line.bounds.y1 && n.bounds.y2 <= line.bounds.y2 && n.bounds.x1 >= line.bounds.x1)).join(' ');
    };
    const statusBecomes = async (re) => {
      for (let i = 0; i < 20; i++) {
        if (re.test(await statusLine())) return true;
        await sleep(1000);
      }
      return false;
    };
    if (pending) {
      tap(this.serial, pending.cx, pending.cy);
      await waitForId(this.serial, 'action-confirm', { timeout: 30000 });
      await tapId(this.serial, 'action-confirm');
      // The message with "Rückgängig" stays for eight seconds: it is tapped
      // from the first dump that shows it, before anything else is read.
      const { toast, undo, error } = await this.tapUndo();
      this.check('a request is confirmed', toast || (await statusBecomes(/Bestätigt/)), error || (await statusLine()));
      this.check('the message offers "Rückgängig"', !!undo);
      if (undo) {
        this.check('"Rückgängig" makes it a request again', await statusBecomes(/Offen/), await statusLine());
      }
      await this.shot('schreiben2-rueckgaengig', { settle: false });
      // Confirmed again for the check-in of step 3b.
      if (await this.has('action-confirm')) {
        await tapId(this.serial, 'action-confirm');
        await statusBecomes(/Bestätigt/);
      }
      if (await this.has('reservation-sheet-close')) await this.closeSheet('reservation-sheet');
    } else this.check('the reservation of step 1 shows as a request to confirm', false, ownId ? `${ownId} not found under Offen` : 'step 1 made no reservation');
    if (ownId && sql(`select status from reservations where id = '${ownId}'`)[0] === 'pending') {
      // Not confirmed in the app: back as it was made, for step 3.
      sql(`update reservations set status = 'confirmed' where id = '${ownId}'`);
    }
    if (await this.has('reservations-search-clear')) {
      await tapId(this.serial, 'reservations-search-clear');
      await this.hideKeyboard();
    }

    // 3. Change the party size and a note of the reservation from step 1.
    await tapId(this.serial, 'status-all');
    await tapId(this.serial, 'reservations-search');
    typeText(this.serial, `R2-${stamp}`);
    await this.hideKeyboard();
    await this.settle();
    const mine = await this.firstVisible(RESERVATION_ROW, 'reservations-scroll');
    this.check('the phone-only reservation is in the list', !!mine);
    if (mine) {
      tap(this.serial, mine.cx, mine.cy);
      await waitForId(this.serial, 'action-edit', { timeout: 30000 });
      await tapId(this.serial, 'action-edit');
      await waitForId(this.serial, 'edit-reservation-sheet-title');
      await this.settle();
      await this.tapIdScrolling('party-5', await this.paneScroll('edit-reservation-sheet'));
      await this.fill('edit-reservation-sheet', 'edit-notes', 'Kinderstuhl');
      await this.shot('schreiben2-bearbeiten', { settle: false });
      await this.tapSubmit('edit-reservation-submit', 'edit-reservation-sheet');
      texts = await this.resultAfter(/^Speichern$/i);
      let after = '';
      for (let i = 0; i < 20 && !(/5 Pers\./.test(after) && /Kinderstuhl/.test(after)); i++) {
        await sleep(1000);
        after = (await this.has('edit-reservation-sheet-title').catch(() => true)) ? '' : visibleText(await this.nodes()).join(' | ');
      }
      this.check('party size and note are changed: the detail shows 5 guests and the note', /5 Pers\./.test(after) && /Kinderstuhl/.test(after), (after || texts).slice(0, 240));
      await this.shot('schreiben2-geaendert');
      // 3b. Check-in by code: the id of this reservation, typed in.
      const id = mine.id.replace('reservation-', '');
      if (await this.has('reservation-sheet-close')) await this.closeSheet('reservation-sheet');
      // "Gast an den Tisch setzen?" is answered with "Setzen", and the server
      // refuses when the reservation's table has a party on it now. After
      // midnight the reservation had kept 19:00 (time picker), its table G2
      // held a walk-in, and the refusal was gone before the flow looked, so
      // the question seemed unanswered (S3CT-02). The flow's own reservation
      // goes to a free table first, whatever time it is booked for.
      this.log(`check-in: own reservation booked for ${booked ?? 'a time the picker did not take'}`);
      if (!this.ensureSeatable(id)) this.log('check-in: no table is free now, the seating will be refused');
      await this.openTab('tab-start');
      shell(this.serial, 'pm grant com.platzeo.staff android.permission.CAMERA', { allowFail: true });
      await this.tapIdScrolling('quick-scan', 'dashboard-scroll');
      await waitForId(this.serial, 'checkin-manual', { timeout: 30000 });
      await tapId(this.serial, 'checkin-manual');
      await tapId(this.serial, 'checkin-manual-input');
      for (const part of id.match(/.{1,12}/g)) {
        typeText(this.serial, part);
        await sleep(300);
      }
      await this.hideKeyboard();
      await tapId(this.serial, 'checkin-manual-submit');
      const seat = await waitForId(this.serial, 'checkin-seat-confirm', { timeout: 30000 }).catch(() => null);
      this.check('a typed reservation code finds the reservation', !!seat);
      if (seat) {
        await this.shot('schreiben2-checkin', { settle: false });
        tap(this.serial, seat.cx, seat.cy);
        // Every look checks for the result and for the refusal, which is gone
        // after a few seconds. A question still open after three looks gets
        // "Setzen" once more (a tap the busy emulator did not take).
        let done = false;
        let refusal = '';
        let looks = 0;
        const deadline = Date.now() + 30000 * WAIT_FACTOR;
        while (Date.now() < deadline) {
          const n = await this.nodes(2).catch(() => []);
          if (findById(n, 'checkin-done').length) {
            done = true;
            texts = visibleText(n).join(' | ');
            break;
          }
          const t = findById(n, 'toast-error')[0];
          if (t) {
            refusal =
              n
                .filter((x) => x.text && x.bounds.y1 >= t.bounds.y1 && x.bounds.y2 <= t.bounds.y2)
                .map((x) => x.text)
                .join(' ') || 'error toast';
            break;
          }
          const open = findById(n, 'checkin-seat-confirm')[0];
          if (open && ++looks === 3) {
            this.log('check-in: the question is still open, "Setzen" once more');
            tap(this.serial, open.cx, open.cy);
          }
          await sleep(500);
        }
        this.check(
          'check-in by code seats the guest',
          done && /ist am Tisch/.test(texts),
          refusal ? `the server refused: ${refusal}` : done ? texts.slice(0, 200) : 'no result within 30 s',
        );
        await this.shot('schreiben2-checkin-fertig', { settle: false });
      }
      pressBack(this.serial);
      await sleep(1500);
    }

    // 4. Redeem a reward on a loyalty card.
    if (this.opts.loyaltyToken) {
      if (!(await this.has('quick-scan'))) await this.openTab('tab-start');
      await this.tapIdScrolling('quick-scan', 'dashboard-scroll');
      await waitForId(this.serial, 'checkin-manual', { timeout: 30000 });
      await tapId(this.serial, 'checkin-manual');
      await tapId(this.serial, 'checkin-manual-input');
      for (const part of this.opts.loyaltyToken.match(/.{1,12}/g)) {
        typeText(this.serial, part);
        await sleep(300);
      }
      await this.hideKeyboard();
      await tapId(this.serial, 'checkin-manual-submit');
      const card = await waitForId(this.serial, 'checkin-loyalty', { timeout: 30000 }).catch(() => null);
      this.check('the loyalty card opens', !!card);
      if (card) {
        await this.shot('schreiben2-treuekarte', { settle: false });
        const redeemed = () => (findById(this.lastNodes || [], 'loyalty-redeemed')[0] || {}).text || '';
        this.lastNodes = await this.nodes();
        const before = redeemed();
        // The first reward that can be redeemed now; on a card whose main
        // reward is not reached yet that is not the first row (S2P2-04).
        const redeemButton = await this.firstRedeemButton();
        if (redeemButton) {
          tap(this.serial, redeemButton.cx, redeemButton.cy);
          const asked = !!(await waitForText(this.serial, 'Belohnung einlösen?', { timeout: 20000 }).catch(() => null));
          this.check('redeeming asks first', asked);
          await this.resultAfter(/^Einlösen$/i);
          for (let i = 0; i < 20; i++) {
            await sleep(1000);
            this.lastNodes = await this.nodes().catch(() => this.lastNodes);
            if (redeemed() !== before) break;
          }
          this.check('the card counts the redemption', redeemed() !== before && /eingelöst/.test(redeemed()), `"${before}" -> "${redeemed()}"`);
          await this.shot('schreiben2-praemie-eingeloest', { settle: false });
        } else this.check('the card offers a reward to redeem', false, 'no loyalty-redeem button: the card has no reward it can pay for, pass another --loyalty-token');
      }
      pressBack(this.serial);
      await sleep(1500);
    } else this.log('no --loyalty-token: redeeming not exercised');

    // 5. Enter an activity booking, then delete it.
    if (!(await this.has('open-menu'))) await this.openTab('tab-start');
    await this.openTab('tab-start');
    await tapId(this.serial, 'open-menu');
    await waitForId(this.serial, 'menu-activities');
    await tapId(this.serial, 'menu-activities');
    await this.titleBecomes('Aktivitäten');
    await this.settle();
    await tapId(this.serial, 'new-booking');
    await waitForId(this.serial, 'new-booking-sheet-title');
    await this.fill('new-booking-sheet', 'booking-first-name', 'Theke');
    await this.fill('new-booking-sheet', 'booking-last-name', `R2-${stamp}`);
    await this.shot('schreiben2-buchung', { settle: false });
    await this.tapSubmit('new-booking-submit', 'new-booking-sheet');
    // When no unit is free the app asks whether to enter it anyway.
    texts = await this.resultAfter(/^Eintragen$/i);
    const opened = await waitForId(this.serial, 'booking-delete', { timeout: 40000 }).catch(() => null);
    this.check('an activity booking is entered and shown with its actions', !!opened, opened ? '' : texts.slice(0, 240));
    if (opened) {
      // Counted in the database: on a phone the sheet covers the list, so
      // rows on screen cannot be counted before the deletion (S2P2-04).
      const bookingRows = async () =>
        Number(
          sql(
            `select count(*) from resource_bookings b join guests g on g.id = b.guest_id where g.last_name = 'R2-${stamp}'`,
          )[0] ?? 0,
        );
      const beforeRows = await bookingRows();
      await this.shot('schreiben2-buchung-angelegt');
      await tapId(this.serial, 'booking-delete');
      const sure = !!(await waitForText(this.serial, 'Buchung endgültig löschen?', { timeout: 20000 }).catch(() => null));
      await this.resultAfter(/^Löschen$/i);
      let gone = false;
      for (let i = 0; i < 20 && !gone; i++) {
        await sleep(1000);
        gone = !(await this.has('booking-delete').catch(() => true)) && (await bookingRows()) < beforeRows;
      }
      this.check('deleting a booking asks first and removes it', sure && gone, `asked ${sure}, bookings of this run before ${beforeRows}, after ${await bookingRows()}`);
    }
    if (await this.has('booking-sheet-close')) await this.closeSheet('booking-sheet');
    await tapId(this.serial, 'back');
    await waitForId(this.serial, 'menu-settings');
    await tapId(this.serial, 'back');
    await this.openTab('tab-reservierungen');
    // Leave the list as the next flow expects it: no search text, today.
    if (await this.has('reservations-search-clear')) {
      await tapId(this.serial, 'reservations-search-clear');
      await this.hideKeyboard();
    }
    if (await this.has('scope-today')) await tapId(this.serial, 'scope-today');
    await this.openTab('tab-start');
  },

  /** Like login(), but waits for `testID` instead of the dashboard. */
  async loginExpecting(testID) {
    const { mintToken } = await import('./mint-token.mjs');
    const minted = mintToken({ slug: this.opts.slug, email: this.opts.email });
    openDeepLink(this.serial, `${SCHEME}://login?token=${minted.token}`);
    await waitForId(this.serial, testID, { timeout: 90000 });
  },

  /**
   * What the app does when the server ends things: the session's last 30
   * days, a session ended in the dashboard, a locked device.
   */
  async session() {
    await this.ensureDashboard();
    const deviceId = this.deviceId();
    const token = sql(`select id from oauth_tokens where device_id = '${deviceId}' and revoked_at is null order by created_at desc limit 1`)[0];
    if (!token) throw new Error('no live session for this device in the database');
    const expires = sql(`select expires_at from oauth_tokens where id = '${token}'`)[0];

    // 1. The banner of the last 30 days.
    sql(`update oauth_tokens set expires_at = now() + interval '9 days 12 hours' where id = '${token}'`);
    await this.launch();
    await this.settle();
    let texts = visibleText(await this.nodes()).join(' | ');
    this.check('session banner appears in the last 30 days', /Ihre Sitzung läuft in 10 Tagen ab/.test(texts), texts.slice(0, 160));
    await this.shot('sitzung-laeuft-ab');
    sql(`update oauth_tokens set expires_at = '${expires}' where id = '${token}'`);

    // 2. The device is locked in the dashboard while the app is in use.
    sql(`update staff_devices set locked_at = now(), locked_reason = 'staff e2e' where id = '${deviceId}'`);
    try {
      await this.openTab('tab-reservierungen');
      await this.pullToRefresh('reservations-scroll').catch(() => {});
      const locked = await waitForId(this.serial, 'locked-banner', { timeout: 60000 }).catch(() => null);
      texts = visibleText(await this.nodes().catch(() => [])).join(' | ');
      this.check('locked device: back at the login with the reason', !!locked && /gesperrt/.test(texts), texts.slice(0, 200));
      await this.shot('geraet-gesperrt', { settle: false });
    } finally {
      sql(`update staff_devices set locked_at = null, locked_reason = null where id = '${deviceId}'`);
    }

    // 3. A session that was ended in the dashboard.
    await this.login();
    await this.settle();
    const fresh = sql(`select id from oauth_tokens where device_id = '${this.deviceId()}' and revoked_at is null order by created_at desc limit 1`)[0];
    sql(`update oauth_tokens set revoked_at = now() where id = '${fresh}'`);
    await this.openTab('tab-reservierungen');
    await this.pullToRefresh('reservations-scroll').catch(() => {});
    const ended = await waitForId(this.serial, 'session-ended-banner', { timeout: 60000 }).catch(() => null);
    texts = visibleText(await this.nodes().catch(() => [])).join(' | ');
    this.check('ended session: back at the login with a sentence why', !!ended && /wurde abgemeldet|Sitzung dieses Geräts/.test(texts), texts.slice(0, 200));
    await this.shot('sitzung-beendet', { settle: false });
    await this.login();
  },

  /** "Abmelden" ends the session on the server too (needs the DELETE route). */
  async signout() {
    await this.ensureDashboard();
    // Counted over every Android device of the restaurant: with a second
    // emulator logged in at the same restaurant, "the device seen last" can
    // be the other one. Nothing else may sign in or out there meanwhile.
    const slug = this.opts.slug || 'alte-muehle';
    const live = () =>
      Number(
        sql(
          `select count(*) from oauth_tokens t
             join staff_devices d on d.id = t.device_id
             join restaurants r on r.id = d.restaurant_id
            where r.slug = '${slug}' and d.platform = 'android' and t.revoked_at is null`,
        )[0],
      );
    const before = live();
    await tapId(this.serial, 'open-menu');
    await waitForId(this.serial, 'menu-logout');
    await this.tapIdScrolling('menu-logout', 'menu-scroll');
    await waitForText(this.serial, 'Abmelden?', { timeout: 30000 });
    const yes = findAll(await this.nodes(), /^Abmelden$/i).pop();
    tap(this.serial, yes.cx, yes.cy);
    await waitForText(this.serial, 'Mit QR-Code anmelden', { timeout: 30000 });
    await sleep(1500);
    const after = live();
    this.check('Abmelden returns to the login', true);
    this.check('Abmelden ends the session on the server', before > 0 && after === before - 1, `live sessions of the restaurant's Android devices: ${before} -> ${after}`);
    await this.login();
  },
};

export const R2_FLOW_NAMES = ['twopane', 'roles', 'forbidden', 'swipe', 'deeplink', 'prefs', 'handover', 'session', 'signout', 'writes2'];

export function applyR2Options(opts, arg, rest) {
  if (arg === '--device-permissions') opts.devicePermissions = rest.shift();
  else if (arg === '--relogin') opts.relogin = true;
  else if (arg === '--expect-panes') opts.expectPanes = rest.shift();
  else if (arg === '--writes2-time') opts.writes2Time = rest.shift();
  else return false;
  return true;
}
