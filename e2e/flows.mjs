// Scripted flows for the staff app. See README.md in this folder.
//
//   node e2e/flows.mjs <serial> <flow> [<flow> ...] [options]
//
// Setup:        prepare, launch, login, logout
// Screenshots:  tabs, more, plan, sheets, screens (= all four), matrix
// Checks:       back, rotation, states, theme, writes,
//               twopane, roles, forbidden, swipe, deeplink, prefs, handover,
//               session, signout (flows-r2.mjs)
//               host, and each of its parts alone (flows-host.mjs)
// Everything:   all (prepare, launch, login if needed, screens)
//
// Options:
//   --out <dir>            where screenshots go (default e2e/screenshots/<serial>)
//   --orientations <list>  portrait,landscape (default both)
//   --themes <list>        light,dark (default: leave the device as it is)
//   --font-scale <n>       system font scale for this run, e.g. 1.3 (reset to 1 afterwards)
//   --slug <slug>          restaurant to log in to (default alte-muehle)
//   --email <email>        staff user to log in as (default: the owner)
//   --token <hex64>        use this login token instead of minting one
//   --loyalty-token <t>    loyalty card QR token for the `writes` flow
//   --writes2-time HH:MM   the time `writes2` books (default: now)
//   --relogin              `roles`: clear the app and log in as --slug/--email first
//   --device-permissions <keys>  `roles`: limit the device to these permission keys
//   --expect-panes one|two `twopane`: what the window size should give
//
// Screenshots are named <phone|tablet>-<orientation>-<light|dark>[-fs130]-<screen>.png.

import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_ID,
  SCHEME,
  adb,
  clearAppData,
  currentOrientation,
  deviceKind,
  dropFrames,
  dumpUi,
  frameDiff,
  findAll,
  findById,
  forceStop,
  keyboardTop,
  launch,
  openDeepLink,
  pressBack,
  readFrame,
  reversePorts,
  rotate,
  screenshot,
  setAnimationScale,
  shell,
  sleep,
  swipe,
  tap,
  tapId,
  turnAndRecord,
  typeText,
  visibleText,
  waitForId,
  waitForText,
  writeFramePng,
} from './adb.mjs';
import { mintToken } from './mint-token.mjs';
import { applyR2Options, r2Flows, R2_FLOW_NAMES } from './flows-r2.mjs';
import { hostFlows, HOST_FLOW_NAMES, ZONE } from './flows-host.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
// The same factor as the helpers in adb.mjs, for the flows' own waits.
const WAIT_FACTOR = Math.max(1, Number(process.env.STAFF_E2E_WAIT_FACTOR) || 1);

// Bottom tab bar: screenshot name -> testID of the tab.
const TABS = [
  ['start', 'tab-start'],
  ['kalender', 'tab-kalender'],
  ['reservierungen', 'tab-reservierungen'],
  ['tische', 'tab-tische'],
];

// Screens behind the avatar menu: screenshot name -> [testID of the menu row, title of the screen].
const MENU_SCREENS = [
  ['gaeste', 'menu-guests', 'Gäste'],
  ['aktivitaeten', 'menu-activities', 'Aktivitäten'],
  ['einstellungen', 'menu-settings', 'Einstellungen'],
  ['datenschutz', 'menu-privacy', 'Datenschutz'],
];

const FLOWS = [
  'prepare', 'launch', 'login', 'logout',
  'tabs', 'more', 'plan', 'sheets', 'screens', 'matrix',
  'back', 'rotation', 'states', 'theme', 'writes', 'all',
  ...R2_FLOW_NAMES,
  ...HOST_FLOW_NAMES,
];

const LOGIN_MARKER = 'Mit QR-Code anmelden';
const DASHBOARD_MARKER = /^Hallo, /;
const FAULT_PORT = Number(process.env.STAFF_E2E_FAULT_PORT || 13302);
// Two frames count as the same inside a rectangle below this mean difference
// per colour channel. The same layout drawn twice differs by 0.
const FRAME_SAME = 3;

function parseArgs(argv) {
  const opts = { flows: [], orientations: ['portrait', 'landscape'], themes: null, fontScale: null };
  const rest = [...argv];
  opts.serial = rest.shift();
  while (rest.length) {
    const arg = rest.shift();
    if (arg === '--out') opts.out = rest.shift();
    else if (arg === '--orientations') opts.orientations = rest.shift().split(',');
    else if (arg === '--themes') opts.themes = rest.shift().split(',');
    else if (arg === '--font-scale') opts.fontScale = Number(rest.shift());
    else if (arg === '--slug') opts.slug = rest.shift();
    else if (arg === '--email') opts.email = rest.shift();
    else if (arg === '--token') opts.token = rest.shift();
    else if (arg === '--loyalty-token') opts.loyaltyToken = rest.shift();
    else if (applyR2Options(opts, arg, rest)) continue;
    else opts.flows.push(arg);
  }
  return opts;
}

/**
 * Make the dev server compile the two login routes before the app calls
 * them. A GET compiles the exchange route without running its handler (it
 * answers 405), so this does not count against the exchange rate limit.
 */
async function warmUp(
  base = process.env.STAFF_E2E_SERVER || `http://localhost:${process.env.STAFF_E2E_TARGET_PORT || 3000}`,
) {
  for (const path of ['/api/admin/staff-app/exchange', '/api/admin/staff-app/session']) {
    try {
      await fetch(`${base}${path}`, { signal: AbortSignal.timeout(90000) });
    } catch {
      // Server down or very slow: the login attempt will report it.
    }
  }
}

function usage() {
  console.error(
    `usage: node e2e/flows.mjs <serial> <${FLOWS.join('|')}> [...]\n` +
      '       [--out dir] [--orientations portrait,landscape] [--themes light,dark] [--font-scale 1.3]\n' +
      '       [--slug s] [--email e] [--token t] [--loyalty-token t]',
  );
  process.exit(2);
}

/** Ask the fault proxy (e2e/fault-proxy.mjs) to switch faults. */
async function setFault(query) {
  const res = await fetch(`http://127.0.0.1:${FAULT_PORT}/__fault?${query}`);
  if (!res.ok) throw new Error(`fault proxy answered ${res.status}`);
  return res.json();
}

class Run {
  constructor(opts) {
    this.serial = opts.serial;
    this.opts = opts;
    this.kind = deviceKind(this.serial);
    this.out = resolve(opts.out || join(HERE, 'screenshots', this.serial));
    this.orientation = currentOrientation(this.serial);
    this.results = [];
  }

  log(msg) {
    console.log(`[${this.serial} ${this.kind}] ${msg}`);
  }

  /** Record a check. Failing checks are listed at the end and set the exit code. */
  check(name, ok, detail = '') {
    this.results.push({ name, ok, detail });
    this.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
    return ok;
  }

  /** "light" or "dark": the device's night mode. */
  scheme() {
    return /Night mode: yes/.test(shell(this.serial, 'cmd uimode night')) ? 'dark' : 'light';
  }

  async setTheme(theme) {
    shell(this.serial, `cmd uimode night ${theme === 'dark' ? 'yes' : 'no'}`);
    await sleep(1500);
  }

  async setOrientation(orientation) {
    await rotate(this.serial, orientation);
    this.orientation = orientation;
    // Turning takes a few seconds on the emulators. Wait until the layout
    // has the new shape, or taps go to where things were before.
    for (let i = 0; i < 12; i++) {
      const root = (await this.nodes().catch(() => []))[0];
      if (root) {
        const wide = root.bounds.x2 - root.bounds.x1 > root.bounds.y2 - root.bounds.y1;
        if (wide === (orientation === 'landscape')) break;
      }
      await sleep(1000);
    }
    await sleep(1200);
  }

  async nodes(retries = 6) {
    return dumpUi(this.serial, { retries });
  }

  async has(id) {
    return findById(await this.nodes(), id).length > 0;
  }

  /**
   * Wait until no loading placeholder is left on screen. The first request
   * to each API route is slow on a dev server because the route compiles on
   * demand. Returns false when a placeholder is still there at the end.
   */
  async settle(timeout = 45000) {
    const deadline = Date.now() + timeout;
    await sleep(1000);
    while (Date.now() < deadline) {
      try {
        const nodes = await dumpUi(this.serial, { retries: 2 });
        const busy =
          nodes.some((n) => n.cls === 'android.widget.ProgressBar') ||
          findById(nodes, 'loading').length > 0 ||
          findAll(nodes, /^Wird geladen/).length > 0;
        if (!busy) return true;
      } catch {
        // a spinner keeps the UI from going idle; try again
      }
      await sleep(900);
    }
    return false;
  }

  shotName(name) {
    const fs = this.opts.fontScale && this.opts.fontScale !== 1 ? `-fs${Math.round(this.opts.fontScale * 100)}` : '';
    return `${this.kind}-${this.orientation}-${this.scheme()}${fs}-${name}.png`;
  }

  async shot(name, { settle = true } = {}) {
    if (settle && !(await this.settle())) this.log(`still loading after 45s: ${name}`);
    const file = join(this.out, this.shotName(name));
    screenshot(this.serial, file);
    this.log(`screenshot ${file}`);
    return file;
  }

  /** "login", "dashboard" or "other", from what is on screen. */
  async where() {
    const nodes = await this.nodes();
    if (findAll(nodes, LOGIN_MARKER).length) return 'login';
    if (findAll(nodes, DASHBOARD_MARKER).length) return 'dashboard';
    return 'other';
  }

  async title() {
    const node = findById(await this.nodes(), 'screen-title')[0];
    return node ? node.text : null;
  }

  /** True once the screen title is `expected`; the emulators need a moment after a tap. */
  async titleBecomes(expected, tries = 8) {
    for (let i = 0; i < tries; i++) {
      if ((await this.title().catch(() => null)) === expected) return true;
      await sleep(1000);
    }
    return false;
  }

  async waitForApp(timeout = 300000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        const nodes = await dumpUi(this.serial, { retries: 2 });
        if (findAll(nodes, LOGIN_MARKER).length) return 'login';
        if (findById(nodes, 'screen-title').length) return 'dashboard';
        // A dev build that does not reach Metro in its first second gives up: start it again.
        if (findAll(nodes, 'loadJSBundleFromAssets').length) {
          this.log('the app did not find Metro, starting it again');
          forceStop(this.serial);
          launch(this.serial);
        }
      } catch {
        // UI not idle yet (splash, spinner)
      }
      await sleep(1000);
    }
    const texts = visibleText(await dumpUi(this.serial).catch(() => []));
    throw new Error(`app did not reach login or a screen. On screen: ${JSON.stringify(texts.slice(0, 20))}`);
  }

  // ── Setup ────────────────────────────────────────────────────────

  async prepare() {
    const apiHostPort = await reversePorts(this.serial);
    setAnimationScale(this.serial, 1);
    // Without this the first visit to a scanner screen shows the system's
    // permission dialog, and Back closes that instead of the screen.
    shell(this.serial, `pm grant ${APP_ID} android.permission.CAMERA`, { allowFail: true });
    this.log(`device localhost:3000 -> host ${apiHostPort}, localhost:8081 -> Metro, animation scales 1`);
  }

  async launch() {
    forceStop(this.serial);
    launch(this.serial);
    const state = await this.waitForApp();
    this.log(`launched, showing ${state}`);
    return state;
  }

  async login() {
    // The login code is single use, so each attempt gets a fresh one.
    const attempts = this.opts.token ? 1 : 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      await warmUp();
      let token = this.opts.token;
      if (!token) {
        const minted = mintToken({ slug: this.opts.slug, email: this.opts.email });
        token = minted.token;
        this.log(minted.info.split(/\r?\n/).map((line) => line.trim()).join('; '));
      }
      openDeepLink(this.serial, `${SCHEME}://login?token=${token}`);
      try {
        await waitForText(this.serial, DASHBOARD_MARKER, { timeout: 70000 });
        this.log('logged in, dashboard is showing');
        return;
      } catch (err) {
        const texts = visibleText(await dumpUi(this.serial).catch(() => []));
        this.log(`login attempt ${attempt} failed. On screen: ${JSON.stringify(texts.slice(0, 12))}`);
        if (attempt === attempts) throw err;
      }
    }
  }

  async logout() {
    clearAppData(this.serial);
    // A start right after `pm clear` can end on the splash picture with no
    // process behind it.
    await sleep(1500);
    this.log(`cleared data of ${APP_ID}`);
  }

  async ensureDashboard() {
    let state;
    try {
      const nodes = await this.nodes(3);
      state = findAll(nodes, LOGIN_MARKER).length
        ? 'login'
        : findById(nodes, 'tab-start').length
          ? 'dashboard'
          : 'other';
    } catch {
      state = 'other';
    }
    if (state === 'other') state = await this.launch();
    if (state === 'login') await this.login();
    await this.openTab('tab-start');
  }

  async openTab(testID) {
    // Sheets and secondary screens hide nothing: the tab bar is always there
    // except on the camera screens.
    await tapId(this.serial, testID);
    // Wait until the tab is the selected one: on a busy emulator the switch
    // can take seconds, and a screenshot taken before it shows the old tab.
    for (let i = 0; i < 20; i++) {
      await sleep(700);
      const node = findById(await this.nodes().catch(() => []), testID)[0];
      if (node && node.selected) break;
      if (i === 8 && node) tap(this.serial, node.cx, node.cy);
    }
    await sleep(600);
  }

  async closeSheet(prefix) {
    await tapId(this.serial, `${prefix}-close`);
    // Wait for the slide-out: a tap during it lands on the sheet's backdrop.
    for (let i = 0; i < 12; i++) {
      await sleep(700);
      if (!(await this.has(`${prefix}-close`).catch(() => true))) break;
    }
    await sleep(400);
  }

  /** Scroll down until the node with this testID is fully above the tab bar, then tap it. */
  async tapIdScrolling(testID, scrollId) {
    // With the keyboard up the swipe below runs across its keys and types
    // (" by by by" in the last name on the phone). Back closes the keyboard
    // first and nothing else.
    if (keyboardTop(this.serial) != null) {
      pressBack(this.serial);
      await sleep(700);
    }
    for (let i = 0; i < 8; i++) {
      const nodes = await this.nodes();
      const screen = nodes[0].bounds;
      const scroller = scrollId ? findById(nodes, scrollId)[0] : null;
      const area = scroller ? scroller.bounds : screen;
      // With the rail on the left nothing of the app covers the bottom edge,
      // but the system's taskbar or gesture bar does: stay clear of it.
      const bottom =
        area.y2 >= screen.y2 - 4 ? area.y2 - Math.round((screen.y2 - screen.y1) * 0.09) : area.y2;
      const hit = findById(nodes, testID).find(
        (n) => n.bounds.y2 <= bottom && n.bounds.y1 >= area.y1 && n.bounds.y2 > n.bounds.y1,
      );
      if (hit) {
        tap(this.serial, hit.cx, hit.cy);
        return hit;
      }
      const x = (area.x1 + area.x2) / 2;
      const h = area.y2 - area.y1;
      swipe(this.serial, x, area.y1 + h * 0.75, x, area.y1 + h * 0.3, 400);
      await sleep(900);
    }
    throw new Error(`could not find testID "${testID}" after scrolling`);
  }

  /**
   * Tap the button at the bottom of the sheet `sheet`. On a tablet and on a
   * phone held upright it is fixed under the content and can be tapped where
   * it is, also close to the lower edge of the screen. On a phone on its
   * side it scrolls with the content and starts below the fold.
   */
  async tapSubmit(testID, sheet) {
    const nodes = await this.nodes();
    const screen = nodes[0].bounds;
    const hit = findById(nodes, testID).find((n) => n.bounds.y2 > n.bounds.y1 && n.bounds.y2 <= screen.y2);
    if (hit) {
      tap(this.serial, hit.cx, hit.cy);
      return hit;
    }
    return this.tapIdScrolling(testID, await this.paneScroll(sheet));
  }

  /**
   * The scrolling body of a sheet when it is shown in the detail pane of a
   * tablet (`<sheet>-scroll`), else undefined: a bottom sheet scrolls under
   * the middle of the screen, a pane does not.
   */
  async paneScroll(prefix) {
    return (await this.has(`${prefix}-scroll`)) ? `${prefix}-scroll` : undefined;
  }

  /** True when list and detail are side by side right now. */
  async twoPane() {
    return this.has('detail-pane');
  }

  // ── Screenshots ──────────────────────────────────────────────────

  async tabs() {
    await this.ensureDashboard();
    for (const [name, testID] of TABS) {
      await this.openTab(testID);
      await this.shot(name);
    }
    await this.openTab('tab-start');
  }

  async more() {
    await this.ensureDashboard();
    await tapId(this.serial, 'open-menu');
    await waitForId(this.serial, 'menu-guests');
    await this.shot('menue');
    for (const [name, rowId] of MENU_SCREENS) {
      await this.tapIdScrolling(rowId, 'menu-scroll');
      await sleep(1200);
      await this.shot(name);
      await tapId(this.serial, 'back');
      // Not its first row: on a phone on its side the menu is still scrolled down.
      await waitForId(this.serial, 'menu-scroll');
    }
    await tapId(this.serial, 'back');
    await sleep(800);
  }

  async plan() {
    await this.ensureDashboard();
    await this.openTab('tab-tische');
    await tapId(this.serial, 'open-floor-plan');
    await waitForId(this.serial, 'floor-plan', { timeout: 45000 });
    await this.shot('raumplan');
    if (await this.has('plan-zoom-in')) {
      await tapId(this.serial, 'plan-zoom-in');
      await sleep(700);
      await this.shot('raumplan-vergroessert');
      await tapId(this.serial, 'plan-fit');
      await sleep(700);
      const table = findById(await this.nodes(), /^plan-table-/)[0];
      if (table) {
        tap(this.serial, table.cx, table.cy);
        await waitForId(this.serial, 'table-sheet-close');
        await this.shot('raumplan-tisch');
        await this.closeSheet('table-sheet');
      }
    }
    await tapId(this.serial, 'back');
    await sleep(800);
  }

  async sheets() {
    await this.ensureDashboard();

    await tapId(this.serial, 'quick-walkin');
    // The title, not the button: on a phone on its side the buttons of a
    // sheet scroll with its content and start below the fold.
    await waitForId(this.serial, 'walkin-sheet-title');
    await this.shot('walkin');
    await this.closeSheet('walkin-sheet');

    await tapId(this.serial, 'quick-reservation');
    await waitForId(this.serial, 'new-reservation-sheet-title');
    await this.shot('neue-reservierung');
    await tapId(this.serial, 'new-reservation-date');
    await sleep(700);
    await this.shot('neue-reservierung-datum');
    await tapId(this.serial, 'new-reservation-date');
    await tapId(this.serial, 'new-reservation-time');
    await sleep(700);
    await this.shot('neue-reservierung-uhrzeit');
    await tapId(this.serial, 'new-reservation-time');
    // The keyboard must not cover the field that is being typed into.
    await this.tapIdScrolling('form-more', await this.paneScroll('new-reservation-sheet'));
    await sleep(700);
    await this.tapIdScrolling('field-notes', await this.paneScroll('new-reservation-sheet'));
    await sleep(1500);
    typeText(this.serial, 'Fensterplatz');
    await sleep(800);
    const top = keyboardTop(this.serial);
    await this.shot('neue-reservierung-tastatur', { settle: false });
    const notes = findById(await this.nodes(), 'field-notes')[0];
    // A phone on its side gets Android's full-screen text editor instead of
    // the form; there is nothing to measure then.
    if (this.kind === 'phone' && this.orientation === 'landscape') {
      this.log('landscape phone: full-screen keyboard editor, field position not checked');
    } else this.check(
      'typed field stays above the keyboard',
      top != null && !!notes && notes.bounds.y2 <= top + 4 && notes.text.includes('Fensterplatz'),
      `field bottom ${notes ? notes.bounds.y2 : '?'}, keyboard top ${top}, text "${notes ? notes.text : ''}"`,
    );
    pressBack(this.serial);
    await sleep(700);
    if (await this.has('new-reservation-sheet-close')) await this.closeSheet('new-reservation-sheet');

    await this.openTab('tab-reservierungen');
    await this.settle();
    const row = findById(await this.nodes(), /^reservation-[0-9a-f-]{36}$/)[0];
    if (row) {
      tap(this.serial, row.cx, row.cy);
      await waitForId(this.serial, 'reservation-sheet-close');
      await this.shot('reservierung-detail');
      await this.closeSheet('reservation-sheet');
    } else {
      this.log('no reservation today: detail sheet not captured');
    }

    await this.openTab('tab-tische');
    const card = (await waitForId(this.serial, /^table-card-/, { timeout: 45000 }));
    tap(this.serial, card.cx, card.cy);
    await waitForId(this.serial, 'table-sheet-close');
    await this.shot('tisch-detail');
    await this.closeSheet('table-sheet');

    await this.openTab('tab-kalender');
    const day = await waitForId(this.serial, /^day-\d{4}-\d{2}-\d{2}$/);
    const today = findAll(await this.nodes(), /, heute/, { exact: false })[0] || day;
    tap(this.serial, today.cx, today.cy);
    await waitForId(this.serial, 'day-sheet-close');
    await this.shot('kalender-tag');
    await this.closeSheet('day-sheet');

    await this.openTab('tab-start');
  }

  async screens() {
    await this.tabs();
    await this.more();
    await this.plan();
    await this.sheets();
  }

  /** Every screen in every requested orientation and theme. */
  async matrix() {
    const themes = this.opts.themes || [this.scheme()];
    const before = this.scheme();
    await this.ensureDashboard();
    for (const theme of themes) {
      await this.setTheme(theme);
      for (const orientation of this.opts.orientations) {
        await this.setOrientation(orientation);
        await this.screens();
      }
    }
    await this.setTheme(before);
    await this.setOrientation('portrait');
  }

  // ── Checks ───────────────────────────────────────────────────────

  /** Android Back returns to the screen you came from. */
  async back() {
    await this.ensureDashboard();
    await this.openTab('tab-kalender');
    await tapId(this.serial, 'open-menu');
    await waitForId(this.serial, 'menu-guests');
    for (const [, rowId, title] of MENU_SCREENS) {
      await this.tapIdScrolling(rowId, 'menu-scroll');
      await sleep(1200);
      this.check(`menu row opens ${title}`, await this.titleBecomes(title));
      pressBack(this.serial);
      this.check(`Back from ${title} returns to Menü`, await this.titleBecomes('Menü'), `title is "${await this.title()}"`);
    }
    pressBack(this.serial);
    this.check('Back from Menü returns to the tab it was opened on', await this.titleBecomes('Kalender'), `title is "${await this.title()}"`);

    await this.openTab('tab-tische');
    await tapId(this.serial, 'open-floor-plan');
    await waitForId(this.serial, 'back');
    this.check('floor plan opens', await this.titleBecomes('Raumplan'));
    pressBack(this.serial);
    this.check('Back from Raumplan returns to Tische', await this.titleBecomes('Tische'), `title is "${await this.title()}"`);

    await this.openTab('tab-start');
    await tapId(this.serial, 'quick-walkin');
    await waitForId(this.serial, 'walkin-sheet-title');
    pressBack(this.serial);
    await sleep(1200);
    this.check('Back closes a sheet and stays on the screen', !(await this.has('walkin-sheet-title')) && (await this.has('quick-walkin')));

    shell(this.serial, `pm grant ${APP_ID} android.permission.CAMERA`, { allowFail: true });
    await tapId(this.serial, 'quick-scan');
    await waitForId(this.serial, 'checkin-manual', { timeout: 20000 });
    pressBack(this.serial);
    let home = false;
    for (let i = 0; i < 8 && !home; i++) {
      await sleep(1000);
      home = await this.has('quick-walkin').catch(() => false);
    }
    this.check('Back from the QR scanner returns to Start', home);
  }

  /**
   * The labels of the stat cards on Start are drawn in one type size.
   * Android's shrink to fit once made "Reservierungen" smaller than the
   * other three, or cut it, at a large system font (S3SL-01). A label on two
   * lines counts as two lines of the shortest label.
   */
  async statLabelsOneSize(when) {
    const nodes = await this.nodes();
    const inside = (n, c) =>
      n.bounds.x1 >= c.bounds.x1 && n.bounds.x2 <= c.bounds.x2 && n.bounds.y1 >= c.bounds.y1 && n.bounds.y2 <= c.bounds.y2;
    const labels = [];
    for (const card of findById(nodes, /^stat-/)) {
      const label = (card.desc || '').split(':')[0];
      const node = nodes.find((n) => n.text === label && inside(n, card));
      if (node) labels.push({ label, h: node.bounds.y2 - node.bounds.y1 });
    }
    const min = Math.min(...labels.map((l) => l.h));
    const perLine = labels.map((l) => l.h / Math.max(1, Math.round(l.h / min)));
    const spread = Math.max(...perLine) - Math.min(...perLine);
    return this.check(
      `stat labels in one size ${when}`,
      labels.length >= 2 && spread <= min * 0.1,
      labels.map((l) => `${l.label} ${l.h}px`).join(', '),
    );
  }

  /**
   * The first frames the app draws after a turn already have the settled
   * layout of Start. The quick actions and the stat cards used to keep the
   * width of the old orientation until their own layout event came back, and
   * the tablet showed "Reservierung" shrunk to a dash and cut labels for
   * seconds (S3CT-01).
   *
   * Start is settled in `second` and recorded as the reference; then the
   * device goes to `first` and turns to `second` while the screen is
   * recorded. A frame counts as drawn by the app in the new orientation once
   * the Start tab (in the tab bar or the rail) is where it is in the
   * reference; earlier frames are the system's turn animation and the old
   * tree stretched by Android before the app has heard of the turn. From
   * that frame on, every quick action and every visible stat card must look
   * as in the reference.
   */
  async startRightAfterTurn(first, second) {
    await this.setOrientation(second);
    await this.openTab('tab-start');
    await this.settle();
    await sleep(1500);
    const nodes = await this.nodes();
    const screen = nodes[0].bounds;
    const visible = (n) => n.bounds.y1 >= screen.y1 && n.bounds.y2 <= screen.y2 && n.bounds.y2 > n.bounds.y1;
    const tab = findById(nodes, 'tab-start')[0];
    const parts = findById(nodes, /^(quick-(walkin|reservation|guests|scan)|stat-.+)$/).filter(visible);
    if (!tab || !parts.length) {
      this.check(`Start right after ${first} -> ${second}`, false, 'no Start tab or nothing of Start to compare');
      return;
    }
    const reference = readFrame(this.serial);
    await this.setOrientation(first);
    await this.settle();
    await sleep(1500);

    const frames = turnAndRecord(this.serial, second);
    this.orientation = second;
    let firstDrawn = null;
    let compared = 0;
    let bad = null;
    try {
      for (const f of frames) {
        const frame = readFrame(this.serial, f.path);
        if (frameDiff(frame, reference, tab.bounds) > FRAME_SAME) continue;
        if (firstDrawn == null) firstDrawn = f.ms;
        compared++;
        const off = parts
          .map((p) => ({ id: p.id, diff: frameDiff(frame, reference, p.bounds) }))
          .filter((p) => p.diff > FRAME_SAME);
        if (off.length) {
          bad = { ms: f.ms, off, file: join(this.out, this.shotName(`start-${f.ms}ms-nach-drehung-von-${first}`)) };
          writeFramePng(frame, bad.file);
          writeFramePng(reference, join(this.out, this.shotName(`start-referenz-${second}`)));
          break;
        }
        // Three frames in a row like the reference: settled.
        if (compared >= 3) break;
      }
    } finally {
      dropFrames(this.serial);
    }
    const last = frames.length ? frames[frames.length - 1].ms : 0;
    this.check(
      `Start has its settled layout in the first frames after ${first} -> ${second}`,
      firstDrawn != null && !bad,
      firstDrawn == null
        ? `the app had not drawn the new orientation within ${last} ms`
        : bad
          ? `frame at ${bad.ms} ms differs from the settled layout: ${bad.off.map((p) => `${p.id} ${p.diff.toFixed(1)}`).join(', ')}; ${bad.file}`
          : `first frame of the new orientation at ${firstDrawn} ms, ${compared} frames compared, ${parts.length} parts each`,
    );
  }

  /** Card grids are laid out again after turning the device. */
  async rotation() {
    await this.ensureDashboard();
    for (const [first, second] of [['landscape', 'portrait'], ['portrait', 'landscape']]) {
      await this.startRightAfterTurn(first, second);
      await sleep(1500);
      const nodes = await this.nodes();
      const screen = nodes[0].bounds;
      const stats = findById(nodes, /^stat-/);
      const inside = stats.every((n) => n.bounds.x2 <= screen.x2 && n.bounds.x1 >= screen.x1);
      const widths = stats.map((n) => n.bounds.x2 - n.bounds.x1);
      // Equal within rounding to whole pixels.
      const equal = Math.max(...widths) - Math.min(...widths) <= 2;
      this.check(
        `stat cards fit after ${first} -> ${second}`,
        stats.length > 0 && inside && equal,
        `${stats.length} cards visible, widths ${[...new Set(widths)].join('/')}, screen ${screen.x2}`,
      );
      await this.statLabelsOneSize(`after ${first} -> ${second}`);
      await this.shot(`start-nach-drehung-von-${first}`);

      await this.setOrientation(first);
      await this.openTab('tab-tische');
      await waitForId(this.serial, /^table-card-/, { timeout: 45000 });
      await this.setOrientation(second);
      await sleep(1500);
      const tNodes = await this.nodes();
      const tScreen = tNodes[0].bounds;
      const cards = findById(tNodes, /^table-card-/);
      this.check(
        `table cards fit after ${first} -> ${second}`,
        cards.length > 0 && cards.every((n) => n.bounds.x2 <= tScreen.x2),
        `${cards.length} cards visible`,
      );
      await this.shot(`tische-nach-drehung-von-${first}`);
    }
    await this.setOrientation('portrait');
    await this.openTab('tab-start');
  }

  /**
   * Loading, error and offline states, with the fault proxy between the
   * app and the server. Needs `node e2e/fault-proxy.mjs` running.
   */
  async states() {
    await this.ensureDashboard();
    adb(this.serial, ['reverse', 'tcp:3000', `tcp:${FAULT_PORT}`]);
    try {
      // 1. Server accepts the connection and never answers.
      await setFault('mode=hang');
      forceStop(this.serial);
      launch(this.serial);
      await waitForId(this.serial, 'screen-title', { timeout: 300000 });
      await sleep(2500);
      let nodes = await this.nodes();
      let texts = visibleText(nodes);
      // Loading at first, then the day as it was stored, with the banner above it.
      this.check('hanging server: Start does not say "Heute keine Reservierungen"',
        (findById(nodes, 'loading').length > 0 || findById(nodes, 'offline-banner').length > 0) &&
          !texts.includes('Heute keine Reservierungen'));
      await this.shot('zustand-laedt', { settle: false });

      // 2. After the timeouts and retries: an error state and the banner.
      await waitForId(this.serial, 'offline-banner', { timeout: 90000 });
      // Today comes from the device (lib/day-cache.ts); what is not stored shows the error state below.
      await waitForId(this.serial, /^stat-/, { timeout: 60000 });
      texts = visibleText(await this.nodes());
      this.check('hanging server: offline banner and retry appear', texts.includes('Keine Verbindung zum Server'));
      this.check('hanging server: no raw error text', !texts.some((t) => /Aborted|Network request failed|HTTP \d+/.test(t)));
      await this.shot('zustand-offline', { settle: false });
      await this.openTab('tab-tische');
      await waitForId(this.serial, 'offline-state', { timeout: 90000 });
      await this.shot('zustand-offline-tische', { settle: false });
      await this.openTab('tab-start');

      // 3. Server is back: the retry button recovers without a restart.
      await setFault('mode=ok');
      // The banner asks the server every few seconds by itself, so it may
      // already be gone. If it is still up, use its button.
      const retryButton = findById(await this.nodes(), 'offline-retry')[0];
      if (retryButton) tap(this.serial, retryButton.cx, retryButton.cy);
      else this.log('banner already gone: the app noticed the server by itself');
      await waitForId(this.serial, /^stat-/, { timeout: 60000 });
      await this.settle();
      this.check('recovery: banner is gone and data is shown', !(await this.has('offline-banner')) && !(await this.has('offline-state')));
      await this.shot('zustand-wieder-online');

      // 4. Server answers 500 while data is on screen: data stays, banner says so.
      await setFault('mode=error&status=500&match=/api/admin');
      const scroll = findById(await this.nodes(), 'dashboard-scroll')[0];
      const span = scroll.bounds.y2 - scroll.bounds.y1;
      // To the top first, then pull down to refresh.
      swipe(this.serial, scroll.cx, scroll.bounds.y1 + span * 0.3, scroll.cx, scroll.bounds.y1 + span * 0.9, 200);
      await sleep(1500);
      swipe(this.serial, scroll.cx, scroll.bounds.y1 + span * 0.25, scroll.cx, scroll.bounds.y1 + span * 0.85, 500);
      await waitForId(this.serial, 'offline-banner', { timeout: 60000 });
      nodes = await this.nodes();
      texts = visibleText(nodes);
      this.check('server error: banner names the server, data stays on screen',
        texts.includes('Der Server meldet einen Fehler') && findById(nodes, /^stat-/).length > 0);
      await this.shot('zustand-serverfehler', { settle: false });

      // 5. Server refuses connections, a screen that was not open yet: error state with retry.
      await setFault('mode=down');
      await this.openTab('tab-kalender');
      await waitForId(this.serial, 'offline-state', { timeout: 90000 });
      await this.shot('zustand-server-aus', { settle: false });
      await setFault('mode=ok');
      const retry = findById(await this.nodes(), 'retry')[0];
      if (retry) tap(this.serial, retry.cx, retry.cy);
      else this.log('error state already gone: the app noticed the server by itself');
      let listBack = false;
      for (let i = 0; i < 20 && !listBack; i++) {
        await sleep(1500);
        const n = await this.nodes().catch(() => []);
        listBack = !findById(n, 'offline-state').length && !findById(n, 'loading').length && n.length > 0;
      }
      this.check('server back: the error state is replaced by the list', listBack);
      await this.openTab('tab-start');

      // 6. Slow login: the server answers the exchange after 14 s.
      await setFault('mode=slow&ms=14000&match=/exchange');
      clearAppData(this.serial);
      await sleep(1500);
      launch(this.serial);
      await waitForText(this.serial, LOGIN_MARKER, { timeout: 300000 });
      const minted = mintToken({ slug: this.opts.slug, email: this.opts.email });
      openDeepLink(this.serial, `${SCHEME}://login?token=${minted.token}`);
      await waitForId(this.serial, 'login-progress', { timeout: 20000 }).catch(() => null);
      await this.shot('anmeldung-laeuft', { settle: false });
      let slowOk = true;
      try {
        await waitForText(this.serial, DASHBOARD_MARKER, { timeout: 60000 });
      } catch {
        slowOk = false;
      }
      this.check('slow login (14 s) succeeds instead of "Aborted"', slowOk);

      // 7. A code that was already used: a sentence that says to scan again.
      await setFault('mode=ok');
      clearAppData(this.serial);
      await sleep(1500);
      launch(this.serial);
      await waitForText(this.serial, LOGIN_MARKER, { timeout: 300000 });
      openDeepLink(this.serial, `${SCHEME}://login?token=${minted.token}`);
      const err = await waitForId(this.serial, 'login-error', { timeout: 60000 }).catch(() => null);
      this.check('used login code: message asks for a new QR code', !!err && /neuen QR-Code/.test(err.text), err ? err.text : 'no message');
      await this.shot('anmeldung-code-verbraucht', { settle: false });
      await this.login();
    } finally {
      await setFault('mode=ok').catch(() => {});
      await reversePorts(this.serial);
    }
  }

  /** Dark mode follows the system; the choice in Einstellungen overrides it and survives a restart. */
  async theme() {
    const before = this.scheme();
    await this.ensureDashboard();
    // A theme switch while Start is open draws the stat labels again.
    await this.openTab('tab-start');
    for (const t of before === 'dark' ? ['light', 'dark'] : ['dark', 'light']) {
      await this.setTheme(t);
      await this.settle();
      await this.statLabelsOneSize(`after the switch to ${t}`);
    }
    const openSettings = async () => {
      await this.openTab('tab-start');
      await tapId(this.serial, 'open-menu');
      await this.tapIdScrolling('menu-settings', 'menu-scroll');
      await waitForId(this.serial, 'theme-system');
    };
    const noteNow = async () => (findById(await this.nodes(), 'theme-note')[0] || {}).text || '';
    // The emulators are slow: give a change up to 15 s to show.
    const until = async (probe) => {
      let value;
      for (let i = 0; i < 10; i++) {
        value = await probe();
        if (value === true || (typeof value === 'string' && value)) return value;
        await sleep(1200);
      }
      return value;
    };
    const noteHas = (re) => until(async () => (re.test(await noteNow()) ? await noteNow() : ''));
    const selected = (id) => until(async () => (findById(await this.nodes(), id)[0] || {}).selected === true);

    await this.setTheme('light');
    await openSettings();
    await tapId(this.serial, 'theme-system');
    await sleep(800);
    this.check('system light: app is light', !!(await noteHas(/zurzeit hell/)), await noteNow());
    await this.shot('einstellungen-system');
    await this.setTheme('dark');
    this.check('system switches to dark: app follows', !!(await noteHas(/zurzeit dunkel/)), await noteNow());
    await this.shot('einstellungen-system');

    await tapId(this.serial, 'theme-light');
    await sleep(1200);
    this.check('override Hell while the system is dark', (await selected('theme-light')) === true);
    await this.shot('einstellungen-hell-erzwungen');
    forceStop(this.serial);
    launch(this.serial);
    await this.waitForApp();
    await openSettings();
    this.check('override Hell survives a restart', (await selected('theme-light')) === true);

    await this.setTheme('light');
    await tapId(this.serial, 'theme-dark');
    await sleep(1200);
    this.check('override Dunkel while the system is light', (await selected('theme-dark')) === true);
    await this.shot('einstellungen-dunkel-erzwungen');
    await tapId(this.serial, 'back');
    await tapId(this.serial, 'back');
    await this.shot('start-dunkel-erzwungen');

    await openSettings();
    await tapId(this.serial, 'theme-system');
    await sleep(1200);
    this.check('back to System: app is light again', !!(await noteHas(/zurzeit hell/)), await noteNow());
    await tapId(this.serial, 'back');
    await tapId(this.serial, 'back');
    await this.setTheme(before);
  }

  /** Every screen that writes, once. Use a restaurant whose data may change. */
  async writes() {
    await this.ensureDashboard();
    // Success toasts are up for three seconds, less than one screen dump takes
    // on these emulators, so the checks look at what the write left behind:
    // the sheet closed, the status line changed. A failed write keeps the
    // sheet open and shows an error toast for six seconds.
    // Gone means two dumps in a row without it and without a question of
    // the app on top: the phone's dump can leave out the sheet behind an
    // open dialog, and the check passed while "Trotzdem anlegen?" still
    // waited for an answer.
    const gone = async (id, tries = 25) => {
      let clear = 0;
      for (let i = 0; i < tries; i++) {
        await sleep(1200);
        const n = await this.nodes().catch(() => null);
        const dialog = n && findById(n, /^android:id\/button[123]$/).length > 0;
        clear = n && !dialog && !findById(n, id).length ? clear + 1 : 0;
        if (clear >= 2) return true;
      }
      return false;
    };
    const errorToast = async () => {
      const n = await this.nodes().catch(() => []);
      const t = findById(n, 'toast-error')[0];
      if (!t) return '';
      const inside = n.filter((x) => x.text && x.bounds.y1 >= t.bounds.y1 && x.bounds.y2 <= t.bounds.y2);
      return inside.map((x) => x.text).join(' ') || 'error toast';
    };
    const lineText = async (id) => {
      const n = await this.nodes().catch(() => []);
      const line = findById(n, id)[0];
      if (!line) return '';
      return n
        .filter((x) => x.text && x.bounds.y1 >= line.bounds.y1 && x.bounds.y2 <= line.bounds.y2)
        .map((x) => x.text)
        .join(' ');
    };
    const lineBecomes = async (id, re, tries = 20) => {
      for (let i = 0; i < tries; i++) {
        if (re.test(await lineText(id))) return true;
        await sleep(1200);
      }
      return false;
    };
    const statusText = () => lineText('reservation-status');

    // 1. Walk-in.
    await tapId(this.serial, 'quick-walkin');
    await waitForId(this.serial, 'walkin-sheet-title');
    await this.settle();
    await tapId(this.serial, 'party-3');
    await this.settle();
    await this.shot('schreiben-walkin');
    await this.tapSubmit('walkin-submit', 'walkin-sheet');
    let ok = await gone('walkin-sheet-title');
    this.check('walk-in is created (sheet closes, no error)', ok, ok ? '' : await errorToast());
    await sleep(1500);

    // 2. New reservation for tomorrow, 19:30, 4 guests.
    const stamp = Date.now().toString(36);
    await tapId(this.serial, 'quick-reservation');
    await waitForId(this.serial, 'new-reservation-sheet-title');
    await tapId(this.serial, 'new-reservation-date');
    await waitForId(this.serial, /^new-reservation-date-day-/);
    // Tomorrow by its date: past days can be picked too now (R2-06), so
    // "the second day that is enabled" is no longer tomorrow.
    const next = new Date(Date.now() + 24 * 3600 * 1000);
    const tomorrowIso = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(next);
    if (!findById(await this.nodes(), `new-reservation-date-day-${tomorrowIso}`).length) {
      await tapId(this.serial, 'new-reservation-date-next');
      await sleep(600);
    }
    await tapId(this.serial, `new-reservation-date-day-${tomorrowIso}`);
    await sleep(600);
    await tapId(this.serial, 'new-reservation-time');
    await tapId(this.serial, 'new-reservation-time-minute-30');
    await sleep(600);
    await tapId(this.serial, 'new-reservation-time');
    await sleep(600);
    await tapId(this.serial, 'party-4');
    await this.fill('new-reservation-sheet', 'field-guest', `Testgast E2E-${stamp}`);
    await this.tapIdScrolling('form-more', await this.paneScroll('new-reservation-sheet'));
    await sleep(700);
    await this.fill('new-reservation-sheet', 'field-email', `e2e-${stamp}@example.com`);
    // Back goes to the keyboard first; without one it would close the form.
    if (keyboardTop(this.serial) != null) pressBack(this.serial);
    await sleep(600);
    await this.shot('schreiben-neue-reservierung', { settle: false });
    await this.tapSubmit('new-reservation-submit', 'new-reservation-sheet');
    // Tomorrow may be a closed day of the restaurant: the app asks, and the
    // flow says yes, as staff entering a private party would.
    await this.resultAfter(/^Anlegen$/i);
    ok = await gone('new-reservation-sheet-title');
    this.check('reservation is created (sheet closes, no error)', ok, ok ? '' : await errorToast());
    await sleep(1500);

    // 3. Find it under Reservierungen > Demnächst and walk it through its states.
    await this.openTab('tab-reservierungen');
    await tapId(this.serial, 'scope-upcoming');
    await tapId(this.serial, 'reservations-search');
    typeText(this.serial, `E2E-${stamp}`);
    pressBack(this.serial);
    await this.settle();
    const row = findById(await this.nodes(), /^reservation-[0-9a-f-]{36}$/)[0];
    this.check('new reservation is in the list', !!row);
    if (row) {
      tap(this.serial, row.cx, row.cy);
      await waitForId(this.serial, 'action-seat');
      const title = await lineText('reservation-sheet-title');
      this.check('detail shows 19:30, 4 guests, status Bestätigt', /Bestätigt/.test(await statusText()), `${title}; ${await statusText()}`);

      // 4. No-show and cancel, each taken back, on this reservation of the
      // flow's own. Earlier runs took the first confirmed row of the list,
      // which is a real guest's (S3CS-04): a no-show counted against the
      // guest and a cancellation mail went out.
      for (const [action, dialogButton, expected] of [
        ['action-noshow', 'No-Show', /No-Show/],
        ['action-cancel', 'Absagen', /Abgesagt/],
      ]) {
        await waitForId(this.serial, action);
        await tapId(this.serial, action);
        const button = await waitForText(this.serial, new RegExp(`^${dialogButton}$`, 'i'), { timeout: 10000 });
        const buttons = findAll(await this.nodes(), new RegExp(`^${dialogButton}$`, 'i'));
        const confirm = buttons[buttons.length - 1] || button;
        tap(this.serial, confirm.cx, confirm.cy);
        this.check(`${dialogButton}: status changes`, await lineBecomes('reservation-status', expected), await statusText());
        const undo = await waitForId(this.serial, 'action-undo', { timeout: 15000 }).catch(() => null);
        if (undo) await tapId(this.serial, 'action-undo');
        this.check(`${dialogButton}: taken back, status Bestätigt`, !!undo && (await lineBecomes('reservation-status', /Bestätigt/)), await statusText());
      }

      await tapId(this.serial, 'action-seat');
      // The server refuses when somebody sits at the table right now (a
      // walk-in of an earlier run, say): the check then repeats its sentence
      // instead of timing out on a button that never comes. The message is
      // up for six seconds only, so every look checks for both: waiting for
      // the button first and reading the message afterwards found it gone
      // on the slow phone (S3CS-03).
      let seated = false;
      let refusal = '';
      const deadline = Date.now() + 30000 * WAIT_FACTOR;
      while (Date.now() < deadline) {
        const n = await this.nodes(2).catch(() => []);
        if (findById(n, 'action-complete').length) {
          seated = true;
          break;
        }
        const t = findById(n, 'toast-error')[0];
        if (t) {
          refusal = n
            .filter((x) => x.text && x.bounds.y1 >= t.bounds.y1 && x.bounds.y2 <= t.bounds.y2)
            .map((x) => x.text)
            .join(' ') || 'error toast';
          break;
        }
        await sleep(500);
      }
      if (!seated) {
        this.check('seat: status is Am Tisch', false, `the server refused: ${refusal || '(no message seen)'}`);
      } else {
        this.check('seat: status is Am Tisch', await lineBecomes('reservation-status', /Am Tisch/), await statusText());
        this.check('seat: the sheet keeps the guest name', (await lineText('reservation-sheet-title')) === title, await lineText('reservation-sheet-title'));
        await this.shot('schreiben-gast-am-tisch', { settle: false });
        await tapId(this.serial, 'action-complete');
        this.check('complete: status is Abgeschlossen', await lineBecomes('reservation-status', /Abgeschlossen/), await statusText());
      }
      await this.closeSheet('reservation-sheet');
    }
    await tapId(this.serial, 'reservations-search-clear');

    // 5. Table status.
    await this.openTab('tab-tische');
    await waitForId(this.serial, /^table-card-/, { timeout: 45000 });
    // A free table: "Gesperrt" on a table with guests would be wrong, and
    // "Frei" there asks whose visit it ends instead of changing the status.
    const cards = findById(await this.nodes(), /^table-card-/);
    const card = cards.find((n) => /, Frei$/.test(n.desc)) ?? null;
    if (!card) {
      this.check('table status: there is a free table to try', false, `${cards.length} cards on screen, none free`);
    } else {
      tap(this.serial, card.cx, card.cy);
      await waitForId(this.serial, 'table-status-maintenance');
      await tapId(this.serial, 'table-status-maintenance');
      this.check('table status changes to Gesperrt', await lineBecomes('status-line', /Gesperrt/), await lineText('status-line'));
      await this.shot('schreiben-tisch-gesperrt', { settle: false });
      await tapId(this.serial, 'table-status-free');
      this.check('table status changes back to Frei', await lineBecomes('status-line', /Frei/), await lineText('status-line'));
      await this.closeSheet('table-sheet');
    }

    // 6. Activity booking: the flow enters one of its own, changes its
    // status and deletes it again. Earlier runs changed the first booking of
    // the list, a real guest's (S3CS-04).
    await this.openTab('tab-start');
    await tapId(this.serial, 'open-menu');
    await this.tapIdScrolling('menu-activities', 'menu-scroll');
    await waitForId(this.serial, 'activities-scope-upcoming');
    await this.settle();
    await tapId(this.serial, 'new-booking');
    await waitForId(this.serial, 'new-booking-sheet-title');
    await this.fill('new-booking-sheet', 'booking-first-name', 'Testgast');
    await this.fill('new-booking-sheet', 'booking-last-name', `E2E-${stamp}`);
    await this.tapSubmit('new-booking-submit', 'new-booking-sheet');
    // When no unit is free the app asks whether to enter it anyway.
    const entered = await this.resultAfter(/^Eintragen$/i);
    const own = await waitForId(this.serial, 'booking-delete', { timeout: 40000 }).catch(() => null);
    if (!own) {
      this.check('activity booking: an own booking is entered', false, entered.slice(0, 240));
    } else {
      await this.shot('schreiben-aktivitaet');
      const n = await this.nodes();
      const before = await lineText('status-line');
      const action = ['booking-confirm', 'booking-complete', 'booking-reopen'].find((id) => findById(n, id).length);
      if (!action) {
        this.check('activity booking: a status action is offered', false, before);
      } else {
        await tapId(this.serial, action);
        let changed = false;
        for (let i = 0; i < 20 && !changed; i++) {
          await sleep(1200);
          changed = (await lineText('status-line')) !== before;
        }
        this.check(`activity booking: ${action} changes the status`, changed, `${before} -> ${await lineText('status-line')}`);
      }
      // Leave nothing behind.
      if (await this.has('booking-delete')) {
        await tapId(this.serial, 'booking-delete');
        await this.resultAfter(/^Löschen$/i);
        await sleep(1500);
      }
    }
    if (await this.has('booking-sheet-close')) await this.closeSheet('booking-sheet');
    await tapId(this.serial, 'back');
    await tapId(this.serial, 'back');

    // 7. Guest check-in by typed code (loyalty card).
    if (this.opts.loyaltyToken) {
      await this.openTab('tab-start');
      await tapId(this.serial, 'quick-scan');
      await sleep(2500);
      const allow = findAll(await this.nodes(), /^(While using the app|Bei Nutzung der App)$/i)[0];
      if (allow) {
        tap(this.serial, allow.cx, allow.cy);
        await sleep(1500);
      }
      await tapId(this.serial, 'checkin-manual');
      await tapId(this.serial, 'checkin-manual-input');
      typeText(this.serial, this.opts.loyaltyToken);
      pressBack(this.serial);
      await sleep(500);
      await tapId(this.serial, 'checkin-manual-submit');
      const card2 = await waitForId(this.serial, 'checkin-loyalty', { timeout: 30000 }).catch(() => null);
      this.check('typed loyalty code opens the card', !!card2);
      if (card2) {
        const balance = async () => (findById(await this.nodes(), 'loyalty-balance')[0] || {}).text;
        const beforeBalance = await balance();
        await tapId(this.serial, 'loyalty-earn');
        let afterBalance = beforeBalance;
        // The server may refuse (one credit per card and day, a full card):
        // the app says why in a message, and the check repeats that sentence
        // instead of only the unchanged balance (S2T2-01).
        let refusal = '';
        for (let i = 0; i < 20 && afterBalance === beforeBalance && !refusal; i++) {
          await sleep(1200);
          const nodes = await this.nodes();
          afterBalance = (findById(nodes, 'loyalty-balance')[0] || {}).text;
          const error = findById(nodes, 'toast-error')[0];
          refusal = error ? error.desc || error.text || visibleText([error]).join(' ') : '';
        }
        this.check(
          'loyalty: points or a stamp are added',
          beforeBalance !== afterBalance,
          refusal
            ? `${beforeBalance} -> ${afterBalance}; the server refused: "${refusal}" (use a card that had no credit today, see e2e/README.md)`
            : `${beforeBalance} -> ${afterBalance}`,
        );
        await this.shot('schreiben-treuekarte', { settle: false });
        await tapId(this.serial, 'checkin-finish');
      }
    } else {
      this.log('no --loyalty-token: guest check-in by code skipped');
    }
    await sleep(1000);
  }

  async all() {
    await this.prepare();
    const state = await this.launch();
    if (state === 'login') {
      await this.shot('login');
      await this.login();
    }
    await this.screens();
  }
}

// The flows of round 2 live in flows-r2.mjs and use the helpers above.
Object.assign(Run.prototype, r2Flows);
// The host's evening of version 1.2: flows-host.mjs.
Object.assign(Run.prototype, hostFlows);

const opts = parseArgs(process.argv.slice(2));
if (!opts.serial || !opts.flows.length) usage();
for (const flow of opts.flows) if (!FLOWS.includes(flow)) usage();

const run = new Run(opts);

if (opts.fontScale) shell(opts.serial, `settings put system font_scale ${opts.fontScale}`);
let failed = false;
try {
  for (const flow of opts.flows) await run[flow]();
} catch (err) {
  failed = true;
  console.error(`[${opts.serial}] ${err.stack || err}`);
  await run.shot('abbruch', { settle: false }).catch(() => {});
} finally {
  if (opts.fontScale) shell(opts.serial, 'settings put system font_scale 1.0');
}

const bad = run.results.filter((r) => !r.ok);
if (run.results.length) {
  console.log(`[${opts.serial}] checks: ${run.results.length - bad.length} passed, ${bad.length} failed`);
  for (const r of bad) console.log(`[${opts.serial}]   FAIL ${r.name}${r.detail ? ` (${r.detail})` : ''}`);
}
process.exit(failed || bad.length ? 1 : 0);
