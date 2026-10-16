// Thin adb helpers for scripting the staff app on an emulator or device.
// No dependencies; every function takes the device serial first so two
// people (or agents) can drive one device each.

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

export const APP_ID = 'com.platzeo.staff';
export const SCHEME = 'platzeo-staff';

const SDK =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');

export const ADB =
  process.env.ADB || join(SDK, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Every wait of the helpers is multiplied by this. An emulator that has run
// for hours needs 15 to 40 s to open a form; STAFF_E2E_WAIT_FACTOR=3 gives it
// that without touching the flows.
const WAIT_FACTOR = Math.max(1, Number(process.env.STAFF_E2E_WAIT_FACTOR) || 1);

/** Run adb against one device and return stdout as text. */
export function adb(serial, args, { allowFail = false } = {}) {
  try {
    return execFileSync(ADB, ['-s', serial, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
      // A `uiautomator dump` can hang for good while the screen animates,
      // and then blocks every later adb call to that device.
      timeout: 40000,
      killSignal: 'SIGKILL',
    });
  } catch (err) {
    if (allowFail) return `${err.stdout || ''}${err.stderr || ''}`;
    throw new Error(`adb ${args.join(' ')} failed: ${err.stderr || err.message}`);
  }
}

export function shell(serial, command, opts) {
  return adb(serial, ['shell', command], opts);
}

// The app always calls localhost:3000 on the device (lib/config.ts).
const DEVICE_API_PORT = 3000;
// Where the web server listens on the host: 3000 for the dev server, or
// another local server such as a production build on 3300.
const API_PORT = Number(process.env.STAFF_E2E_TARGET_PORT || 3000);
const METRO_PORT = 8081;
const PROXY_PORT = Number(process.env.STAFF_E2E_PROXY_PORT || 13000);

/** True when something accepts TCP connections on 127.0.0.1:<port>. */
function listensOnIpv4(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1500, () => done(false));
    socket.on('connect', () => done(true));
    socket.on('error', () => done(false));
  });
}

/**
 * Make the device's localhost:3000 (web dev server) and localhost:8081
 * (Metro) reach the host.
 *
 * adb reverse connects to 127.0.0.1 on the host. The web dev server listens
 * on [::1] only, so when 127.0.0.1:3000 is closed this starts
 * host-proxy.mjs (127.0.0.1:13000 -> [::1]:3000) and reverses to that.
 * Returns the host port the device's 3000 is mapped to.
 */
export async function reversePorts(serial) {
  let apiHostPort = API_PORT;
  if (!(await listensOnIpv4(API_PORT))) {
    if (!(await listensOnIpv4(PROXY_PORT))) {
      const script = join(dirname(fileURLToPath(import.meta.url)), 'host-proxy.mjs');
      spawn(process.execPath, [script], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, STAFF_E2E_PROXY_PORT: String(PROXY_PORT), STAFF_E2E_TARGET_PORT: String(API_PORT) },
      }).unref();
      for (let i = 0; i < 20 && !(await listensOnIpv4(PROXY_PORT)); i++) await sleep(250);
    }
    apiHostPort = PROXY_PORT;
  }
  adb(serial, ['reverse', `tcp:${DEVICE_API_PORT}`, `tcp:${apiHostPort}`]);
  adb(serial, ['reverse', `tcp:${METRO_PORT}`, `tcp:${METRO_PORT}`]);
  return apiHostPort;
}

/**
 * Set the three system animation scales (1 = normal, 0 = off).
 *
 * Leave them at 1 for normal runs: with the scales at 0 Reanimated switches
 * to reduced-motion mode, so the app no longer behaves the way staff see it
 * and the dev build shows a warning badge in every screenshot.
 */
export function setAnimationScale(serial, scale) {
  for (const key of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
    shell(serial, `settings put global ${key} ${scale}`);
  }
}

/** Physical panel size as reported by `wm size`, before rotation. */
export function physicalSize(serial) {
  const m = shell(serial, 'wm size').match(/Physical size: (\d+)x(\d+)/);
  if (!m) throw new Error('could not read wm size');
  return { width: Number(m[1]), height: Number(m[2]) };
}

/** "phone" or "tablet", from the smallest screen width in dp. */
export function deviceKind(serial) {
  const { width, height } = physicalSize(serial);
  const density = Number((shell(serial, 'wm density').match(/density: (\d+)/) || [])[1] || 160);
  const smallestDp = (Math.min(width, height) * 160) / density;
  return smallestDp >= 600 ? 'tablet' : 'phone';
}

/**
 * Rotate to "portrait" or "landscape". Tablets are landscape at rotation 0
 * and phones are portrait at rotation 0, so the rotation value depends on
 * the panel.
 */
export async function rotate(serial, orientation) {
  const { width, height } = physicalSize(serial);
  const natural = width > height ? 'landscape' : 'portrait';
  const rotation = orientation === natural ? 0 : 1;
  shell(serial, 'settings put system accelerometer_rotation 0');
  shell(serial, `settings put system user_rotation ${rotation}`);
  await sleep(1500);
}

/**
 * Turn the device and record the screen while it turns: `count` raw frames,
 * taken on the device one after the other (about 130 ms apart on the
 * emulators), with the time of each since the turn was asked for. A UI
 * dump cannot do this: it waits until the screen is idle, so it only ever
 * sees the settled layout. Read the frames with `readFrame`, then
 * `dropFrames`.
 */
export function turnAndRecord(serial, orientation, count = 40) {
  const { width, height } = physicalSize(serial);
  const natural = width > height ? 'landscape' : 'portrait';
  const rotation = orientation === natural ? 0 : 1;
  shell(serial, 'settings put system accelerometer_rotation 0');
  shell(
    serial,
    `d=${FRAME_DIR}; rm -rf $d; mkdir -p $d; date +%s.%N > $d/t0; ` +
      `settings put system user_rotation ${rotation}; ` +
      `for i in $(seq 1 ${count}); do date +%s.%N > $d/$i.t; screencap $d/$i.raw; done`,
  );
  const seconds = (s) => Number(s.trim());
  const t0 = seconds(shell(serial, `cat ${FRAME_DIR}/t0`));
  const frames = [];
  for (let i = 1; i <= count; i++) {
    const t = seconds(shell(serial, `cat ${FRAME_DIR}/${i}.t`, { allowFail: true }));
    if (Number.isFinite(t)) frames.push({ path: `${FRAME_DIR}/${i}.raw`, ms: Math.round((t - t0) * 1000) });
  }
  return frames;
}

const FRAME_DIR = '/data/local/tmp/staff-e2e-turn';

/**
 * One raw frame of `screencap` (on the device at `path`, or taken now when
 * no path is given): width, height and the RGBA pixels.
 */
export function readFrame(serial, path) {
  const buf = execFileSync(ADB, ['-s', serial, 'exec-out', ...(path ? ['cat', path] : ['screencap'])], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 40000,
    killSignal: 'SIGKILL',
  });
  const width = buf.readUInt32LE(0);
  const height = buf.readUInt32LE(4);
  // The header is 12 or 16 bytes depending on the Android version.
  return { width, height, pixels: buf.subarray(buf.length - width * height * 4) };
}

/** Save a frame of `readFrame` as a PNG (no compression tricks, no library). */
export function writeFramePng(frame, file) {
  const { width, height, pixels } = frame;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    pixels.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // RGBA
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

export function dropFrames(serial) {
  shell(serial, `rm -rf ${FRAME_DIR}`, { allowFail: true });
}

/**
 * Mean difference per colour channel (0 to 255) of two frames inside a
 * rectangle, every second pixel in both directions.
 */
export function frameDiff(a, b, r) {
  if (a.width !== b.width || a.height !== b.height) return 255;
  let sum = 0;
  let n = 0;
  for (let y = Math.max(0, r.y1); y < Math.min(a.height, r.y2); y += 2) {
    for (let x = Math.max(0, r.x1); x < Math.min(a.width, r.x2); x += 2) {
      const o = (y * a.width + x) * 4;
      sum +=
        Math.abs(a.pixels[o] - b.pixels[o]) +
        Math.abs(a.pixels[o + 1] - b.pixels[o + 1]) +
        Math.abs(a.pixels[o + 2] - b.pixels[o + 2]);
      n += 3;
    }
  }
  return n ? sum / n : 0;
}

/** "portrait" or "landscape": how the device is turned right now. */
export function currentOrientation(serial) {
  const { width, height } = physicalSize(serial);
  const natural = width > height ? 'landscape' : 'portrait';
  const rotation = Number(shell(serial, 'settings get system user_rotation').trim()) || 0;
  if (rotation % 2 === 0) return natural;
  return natural === 'landscape' ? 'portrait' : 'landscape';
}

/**
 * Top edge of the on-screen keyboard in screen pixels, or null while it is
 * hidden.
 */
export function keyboardTop(serial) {
  const out = shell(serial, "dumpsys window | grep -E 'InsetsSource id=[0-9a-f]+ type=ime'", {
    allowFail: true,
  });
  // Several windows report the keyboard; take a report that says it is shown.
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/type=ime frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\].* visible=true/);
    if (m && Number(m[4]) > 0) return Number(m[2]);
  }
  return null;
}

export function forceStop(serial) {
  shell(serial, `am force-stop ${APP_ID}`);
}

/** Wipes app data: logs out and forgets the device fingerprint. */
export function clearAppData(serial) {
  shell(serial, `pm clear ${APP_ID}`);
}

export function launch(serial) {
  shell(serial, `am start -n ${APP_ID}/.MainActivity`);
}

export function openDeepLink(serial, url) {
  // Quote for the device shell: `&` in a URL would otherwise background it.
  shell(serial, `am start -a android.intent.action.VIEW -d '${url}' ${APP_ID}`);
}

export function pressBack(serial) {
  shell(serial, 'input keyevent KEYCODE_BACK');
}

export function tap(serial, x, y) {
  shell(serial, `input tap ${Math.round(x)} ${Math.round(y)}`);
}

export function swipe(serial, x1, y1, x2, y2, ms = 300) {
  shell(serial, `input swipe ${Math.round(x1)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)} ${ms}`);
}

// A debug build reloads its JavaScript when it sees R twice within 200 ms
// (React Native's double-R reload), also while a text field has the focus:
// "Dart phone-portrait" sent in one `input text` restarted the app in the
// middle of a form (S4VST-02). So no piece holds two r's, and the next r
// waits this long after the last one.
const R_GAP_MS = 400;
const pauseSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** The text in pieces of at most ten characters, cut before every r after the first. */
export function textPieces(text) {
  const pieces = [];
  let piece = '';
  let hasR = false;
  for (const ch of text) {
    const r = ch === 'r' || ch === 'R';
    if (piece.length === 10 || (r && hasR)) {
      pieces.push(piece);
      piece = '';
      hasR = false;
    }
    piece += ch;
    hasR ||= r;
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/**
 * Type plain ASCII text into the focused field. Long strings are sent in
 * pieces: the emulator's keyboard drops the end of one long `input text`.
 */
export function typeText(serial, text) {
  let lastR = 0;
  for (let piece of textPieces(text)) {
    if (lastR && /[rR]/.test(piece)) pauseSync(Math.max(0, R_GAP_MS - (Date.now() - lastR)));
    // `input text -abc` takes the piece for an option and types nothing (a
    // loyalty code may begin with "-"): send leading dashes as key presses.
    while (piece.startsWith('-')) {
      shell(serial, 'input keyevent KEYCODE_MINUS');
      piece = piece.slice(1);
    }
    if (piece) shell(serial, `input text '${piece.replace(/ /g, '%s').replace(/'/g, '')}'`);
    if (/[rR]/.test(piece)) lastR = Date.now();
  }
}

/** Save a PNG screenshot. Works on headless emulators. */
export function screenshot(serial, file) {
  mkdirSync(dirname(file), { recursive: true });
  const png = execFileSync(ADB, ['-s', serial, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 40000,
    killSignal: 'SIGKILL',
  });
  writeFileSync(file, png);
  return file;
}

const unescapeXml = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

// The phone AVD's accessibility menu (a system app) grows with every
// `uiautomator dump`, to 2.3 GB after half an hour of flows, until the
// emulator runs out of memory and adb hangs (S3CS-05). Every few dumps its
// size is read, and past a limit it is stopped, which gives the memory back
// at once; Android starts it again when it is needed. Not stopped on every
// look: stopping it again and again kept the system binding to it and made
// "Process system isn't responding" come up.
export const A11Y_MENU = 'com.android.systemui.accessibility.accessibilitymenu';
const A11Y_EVERY = 10;
const A11Y_LIMIT_KB = 300 * 1024;
const dumpsSince = new Map();

/** Stop the accessibility menu when it holds more than `limitKb`. Returns its size in kB. */
export function freeA11yMenu(serial, limitKb = A11Y_LIMIT_KB) {
  dumpsSince.set(serial, 0);
  const out = shell(serial, `pid=$(pidof ${A11Y_MENU}) && grep VmRSS /proc/$pid/status`, { allowFail: true });
  const kb = Number((out.match(/VmRSS:\s+(\d+)/) || [])[1] || 0);
  if (kb > limitKb) shell(serial, `am force-stop ${A11Y_MENU}`, { allowFail: true });
  return kb;
}

/**
 * Dump the view hierarchy and return a flat list of nodes:
 * { text, desc, cls, clickable, bounds: { x1, y1, x2, y2 }, cx, cy }.
 *
 * uiautomator refuses to dump while something animates (a spinner, for
 * example), so this retries for a few seconds.
 */
export async function dumpUi(serial, { retries = 8 } = {}) {
  const since = dumpsSince.get(serial);
  if (since == null || since >= A11Y_EVERY) freeA11yMenu(serial);
  dumpsSince.set(serial, (dumpsSince.get(serial) ?? 0) + 1);
  let last = '';
  for (let i = 0; i < retries; i++) {
    // Dump to a file and read it back: `dump /dev/tty` is cut short on some
    // images when the hierarchy is large.
    // The phone emulator's dump now and then returns the app's first window
    // only and leaves out an open sheet or dialog ("Abmelden?" was never
    // found, a table sheet was on screen and not in the dump). One dump of
    // all windows before it brings them back; its output is not used.
    last = shell(
      serial,
      'uiautomator dump --windows /sdcard/window_dump_all.xml >/dev/null 2>&1; uiautomator dump /sdcard/window_dump.xml',
      { allowFail: true },
    );
    if (/dumped to/.test(last)) {
      const xml = adb(serial, ['exec-out', 'cat', '/sdcard/window_dump.xml']);
      const nodes = parseNodes(xml);
      // The emulators render in software and now and then show "System UI
      // isn't responding". Tap "Wait" and look again.
      const anr = nodes.some((n) => /isn't responding|reagiert nicht/.test(n.text));
      const wait = anr && nodes.find((n) => /^(Wait|Warten)$/.test(n.text));
      if (wait && i < retries - 1) {
        tap(serial, wait.cx, wait.cy);
        await sleep(2500);
        continue;
      }
      // The dev build puts "Open debugger to view warnings." over the bottom
      // of the screen (Metro's hot-reload socket drops now and then). It
      // covers buttons and swallows taps: close it and look again.
      const banner = nodes.find((n) => n.text === 'Open debugger to view warnings.');
      if (banner && i < retries - 1) {
        const screen = nodes[0].bounds;
        tap(serial, screen.x2 - 70, banner.cy);
        await sleep(1200);
        continue;
      }
      return nodes;
    }
    await sleep(700);
  }
  throw new Error(`uiautomator dump failed: ${last.trim()}`);
}

function parseNodes(xml) {
  const nodes = [];
  const re = /<node\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = {};
    const attrRe = /([\w-]+)="([^"]*)"/g;
    let a;
    while ((a = attrRe.exec(m[1]))) attrs[a[1]] = unescapeXml(a[2]);
    const b = (attrs.bounds || '').match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
    if (!b) continue;
    const bounds = { x1: Number(b[1]), y1: Number(b[2]), x2: Number(b[3]), y2: Number(b[4]) };
    nodes.push({
      text: attrs.text || '',
      desc: attrs['content-desc'] || '',
      // React Native's testID. No package prefix, unlike native resource ids.
      id: attrs['resource-id'] || '',
      cls: attrs.class || '',
      pkg: attrs.package || '',
      clickable: attrs.clickable === 'true',
      selected: attrs.selected === 'true',
      enabled: attrs.enabled !== 'false',
      bounds,
      cx: (bounds.x1 + bounds.x2) / 2,
      cy: (bounds.y1 + bounds.y2) / 2,
    });
  }
  return nodes;
}

function matches(node, wanted, exact) {
  const hay = [node.text, node.desc];
  if (wanted instanceof RegExp) return hay.some((h) => wanted.test(h));
  return hay.some((h) => (exact ? h === wanted : h.includes(wanted)));
}

/** All nodes whose text or content description matches. */
export function findAll(nodes, wanted, { exact = true } = {}) {
  return nodes.filter((n) => matches(n, wanted, exact));
}

/** All nodes with this testID. A RegExp matches against the id. */
export function findById(nodes, id) {
  return nodes.filter((n) => (id instanceof RegExp ? id.test(n.id) : n.id === id));
}

/** Poll until a node with this testID shows up. Returns the node. */
export async function waitForId(serial, id, { timeout = 30000 } = {}) {
  const deadline = Date.now() + timeout * WAIT_FACTOR;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const found = findById(await dumpUi(serial, { retries: 2 }), id);
      if (found.length) return found[0];
    } catch (err) {
      lastError = err;
    }
    await sleep(700);
  }
  throw new Error(`timed out waiting for testID "${id}"${lastError ? ` (${lastError.message})` : ''}`);
}

/** Tap the node with this testID, waiting for it to appear. */
export async function tapId(serial, id, opts) {
  const node = await waitForId(serial, id, opts);
  tap(serial, node.cx, node.cy);
  return node;
}

/** All visible text on screen, top to bottom. Handy for assertions and logs. */
export function visibleText(nodes) {
  return nodes
    .filter((n) => n.text || n.desc)
    .sort((a, b) => a.cy - b.cy || a.cx - b.cx)
    .map((n) => n.text || n.desc);
}

/** Poll until a node with this text shows up. Returns the node. */
export async function waitForText(serial, wanted, { timeout = 30000, exact = true } = {}) {
  const deadline = Date.now() + timeout * WAIT_FACTOR;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const found = findAll(await dumpUi(serial, { retries: 2 }), wanted, { exact });
      if (found.length) return found[0];
    } catch (err) {
      lastError = err;
    }
    await sleep(800);
  }
  throw new Error(`timed out waiting for "${wanted}"${lastError ? ` (${lastError.message})` : ''}`);
}

/**
 * Tap the node with this text. `pick` chooses among several matches:
 * "first", "last", or a function (nodes) => node.
 */
export async function tapText(serial, wanted, { timeout = 15000, exact = true, pick = 'first' } = {}) {
  const deadline = Date.now() + timeout * WAIT_FACTOR;
  while (Date.now() < deadline) {
    let found = [];
    try {
      found = findAll(await dumpUi(serial, { retries: 2 }), wanted, { exact });
    } catch {
      // retry below
    }
    if (found.length) {
      const node =
        typeof pick === 'function' ? pick(found) : pick === 'last' ? found[found.length - 1] : found[0];
      tap(serial, node.cx, node.cy);
      return node;
    }
    await sleep(800);
  }
  throw new Error(`could not find "${wanted}" to tap`);
}
