// Scripted flows for the staff app. See README.md in this folder.
//
//   node e2e/flows.mjs <serial> <flow> [<flow> ...] [options]
//
// Flows: prepare, launch, login, tabs, more, logout, all
// Options:
//   --out <dir>            where screenshots go (default e2e/screenshots/<serial>)
//   --orientations <list>  portrait,landscape (default both)
//   --slug <slug>          restaurant to log in to (default alte-muehle)
//   --email <email>        staff user to log in as (default: the owner)
//   --token <hex64>        use this login token instead of minting one

import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_ID,
  SCHEME,
  clearAppData,
  deviceKind,
  dumpUi,
  findAll,
  forceStop,
  launch,
  openDeepLink,
  reversePorts,
  rotate,
  screenshot,
  setAnimationScale,
  sleep,
  swipe,
  tap,
  tapText,
  visibleText,
  waitForText,
} from './adb.mjs';
import { mintToken } from './mint-token.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));

// Bottom tab bar: screenshot name -> label in the tab bar.
const TABS = [
  ['start', 'Start'],
  ['kalender', 'Kalender'],
  ['reservierungen', 'Reservierungen'],
  ['tische', 'Tische'],
];

// Screens behind the avatar menu: screenshot name -> row label in the menu.
const MENU_SCREENS = [
  ['gaeste', 'Gäste'],
  ['aktivitaeten', 'Aktivitäten'],
  ['einstellungen', 'Einstellungen'],
  ['datenschutz', 'Datenschutz'],
];

const LOGIN_MARKER = 'Mit QR-Code anmelden';
const DASHBOARD_MARKER = /^Hallo, /;
const LOADING_MARKER = /^(Wird geladen|Lädt|Laden)/;

function parseArgs(argv) {
  const opts = { flows: [], orientations: ['portrait', 'landscape'] };
  const rest = [...argv];
  opts.serial = rest.shift();
  while (rest.length) {
    const arg = rest.shift();
    if (arg === '--out') opts.out = rest.shift();
    else if (arg === '--orientations') opts.orientations = rest.shift().split(',');
    else if (arg === '--slug') opts.slug = rest.shift();
    else if (arg === '--email') opts.email = rest.shift();
    else if (arg === '--token') opts.token = rest.shift();
    else opts.flows.push(arg);
  }
  return opts;
}

/**
 * Make the dev server compile the two login routes before the app calls
 * them. A GET compiles the exchange route without running its handler (it
 * answers 405), so this does not count against the exchange rate limit.
 */
async function warmUp(base = process.env.STAFF_E2E_SERVER || 'http://localhost:3000') {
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
    'usage: node e2e/flows.mjs <serial> <prepare|launch|login|tabs|more|logout|all> [...]\n' +
      '       [--out dir] [--orientations portrait,landscape] [--slug s] [--email e] [--token t]',
  );
  process.exit(2);
}

class Run {
  constructor(opts) {
    this.serial = opts.serial;
    this.opts = opts;
    this.kind = deviceKind(this.serial);
    this.out = resolve(opts.out || join(HERE, 'screenshots', this.serial));
  }

  log(msg) {
    console.log(`[${this.serial} ${this.kind}] ${msg}`);
  }

  /**
   * Wait until no loading placeholder is left on screen. The first request
   * to each API route is slow on a dev server because the route compiles on
   * demand. Returns false when the placeholder is still there at the end.
   */
  async settle(timeout = 45000) {
    const deadline = Date.now() + timeout;
    await sleep(1200);
    while (Date.now() < deadline) {
      try {
        const nodes = await dumpUi(this.serial, { retries: 2 });
        const spinner = nodes.some((n) => n.cls === 'android.widget.ProgressBar');
        if (!spinner && !findAll(nodes, LOADING_MARKER).length) return true;
      } catch {
        // a spinner keeps the UI from going idle; try again
      }
      await sleep(1000);
    }
    return false;
  }

  async shot(name, orientation) {
    if (!(await this.settle())) this.log(`still loading after 45s: ${name}`);
    const file = join(this.out, `${this.kind}-${orientation}-${name}.png`);
    screenshot(this.serial, file);
    this.log(`screenshot ${file}`);
    return file;
  }

  /** "login", "dashboard" or "other", from what is on screen. */
  async where() {
    const nodes = await dumpUi(this.serial);
    if (findAll(nodes, LOGIN_MARKER).length) return 'login';
    if (findAll(nodes, DASHBOARD_MARKER).length) return 'dashboard';
    return 'other';
  }

  async waitForApp(timeout = 120000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        const state = await this.where();
        if (state !== 'other') return state;
      } catch {
        // UI not idle yet (splash, spinner)
      }
      await sleep(1000);
    }
    const texts = visibleText(await dumpUi(this.serial).catch(() => []));
    throw new Error(`app did not reach login or dashboard. On screen: ${JSON.stringify(texts.slice(0, 20))}`);
  }

  async prepare() {
    const apiHostPort = await reversePorts(this.serial);
    setAnimationScale(this.serial, 1);
    this.log(
      `device localhost:3000 -> host ${apiHostPort}${apiHostPort === 3000 ? '' : ' (IPv4 bridge to the dev server)'}, ` +
        'localhost:8081 -> Metro, animation scales 1',
    );
  }

  async launch() {
    forceStop(this.serial);
    launch(this.serial);
    const state = await this.waitForApp();
    this.log(`launched, showing ${state}`);
    return state;
  }

  async login() {
    // The app gives the exchange request 10 seconds. A dev server that has to
    // compile the route first can take longer, and the token is single use,
    // so each attempt gets a fresh one.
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
        await waitForText(this.serial, DASHBOARD_MARKER, { timeout: 40000 });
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
    this.log(`cleared data of ${APP_ID}`);
  }

  async ensureDashboard() {
    let state;
    try {
      state = await this.where();
    } catch {
      state = 'other';
    }
    if (state === 'other') state = await this.launch();
    if (state === 'login') await this.login();
    await this.openTab('Start');
  }

  async openTab(label) {
    // The tab bar is the lowest thing on screen with this label.
    await tapText(this.serial, label, {
      pick: (nodes) => nodes.reduce((a, b) => (b.cy > a.cy ? b : a)),
    });
    await sleep(1500);
  }

  async tabs() {
    await this.ensureDashboard();
    for (const orientation of this.opts.orientations) {
      await rotate(this.serial, orientation);
      for (const [name, label] of TABS) {
        await this.openTab(label);
        await this.shot(name, orientation);
      }
      await this.openTab('Start');
    }
  }

  async openMenu() {
    await this.openTab('Start');
    // The avatar in the dashboard header shows the user's first initial and
    // is the top-right text on screen.
    const nodes = await dumpUi(this.serial);
    const header = findAll(nodes, DASHBOARD_MARKER)[0];
    if (!header) throw new Error('dashboard header not found');
    const avatar = nodes
      .filter((n) => n.text.length === 1 && Math.abs(n.cy - header.cy) < 120 && n.cx > header.cx)
      .sort((a, b) => b.cx - a.cx)[0];
    if (!avatar) throw new Error('avatar button not found');
    tap(this.serial, avatar.cx, avatar.cy);
    await waitForText(this.serial, 'Menü');
  }

  async more() {
    await this.ensureDashboard();
    for (const orientation of this.opts.orientations) {
      await rotate(this.serial, orientation);
      await this.openMenu();
      await this.shot('menue', orientation);
      for (const [name, label] of MENU_SCREENS) {
        // Android Back on these screens jumps to the Start tab, not back to
        // the menu, so open the menu again for every entry.
        await this.openMenu();
        await this.tapScrolling(label);
        await sleep(1500);
        await this.shot(name, orientation);
      }
      await this.openTab('Start');
    }
  }

  /** Tap a label, scrolling the screen up to four times to find it. */
  async tapScrolling(label) {
    for (let i = 0; i < 5; i++) {
      const nodes = await dumpUi(this.serial);
      const screen = nodes[0].bounds;
      const tabBarTop = Math.min(
        ...findAll(nodes, 'Start').map((n) => n.bounds.y1),
        screen.y2,
      );
      // Only count matches that are fully above the tab bar.
      const hit = findAll(nodes, label).find((n) => n.bounds.y2 <= tabBarTop && n.bounds.y2 > n.bounds.y1);
      if (hit) {
        tap(this.serial, hit.cx, hit.cy);
        return;
      }
      const x = (screen.x1 + screen.x2) / 2;
      swipe(this.serial, x, tabBarTop * 0.75, x, tabBarTop * 0.35, 400);
      await sleep(900);
    }
    throw new Error(`could not find "${label}" after scrolling`);
  }

  async all() {
    await this.prepare();
    const state = await this.launch();
    await this.shot(state === 'login' ? 'login' : 'start-after-launch', 'portrait');
    if (state === 'login') await this.login();
    await this.tabs();
    await this.more();
  }
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.serial || !opts.flows.length) usage();

const run = new Run(opts);
for (const flow of opts.flows) {
  if (!['prepare', 'launch', 'login', 'tabs', 'more', 'logout', 'all'].includes(flow)) usage();
  await run[flow]();
}
