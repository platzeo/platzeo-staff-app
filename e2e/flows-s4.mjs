// Flows of session 4: moving a party by dragging it on the floor plan
// (SB-03) and creating and editing an activity (SB-04).
//
//   node e2e/flows-s4.mjs <serial> drag      [--out <dir>] [--label <name>]
//   node e2e/flows-s4.mjs <serial> resource  [--out <dir>] [--label <name>]
//   node e2e/flows-s4.mjs <serial> privacy   [--out <dir>] [--label <name>]
//
// Run in the orientation and theme the device is in; --label goes into the
// screenshot names (e.g. tablet-landscape-dark). The device must be logged in
// as somebody who may change reservations and activities (the owner of
// alte-muehle). Both flows write data and check it in the docker database
// named by STAFF_E2E_DB (default platzeo_local):
//
// drag: long-presses a table with a party, drags it onto a free table,
//   confirms, checks that the reservation moved, presses "Rückgängig" and
//   checks that it is back; then drags it onto a table where somebody sits
//   and expects the server's refusal, which names that party.
// resource: "Aktivität anlegen" on Aktivitäten > Angebot, then opens it,
//   changes "Höchstens Personen" and checks both rows in the database.
//
// Prints PASS or FAIL per check; exits with 1 when one fails.

import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adb,
  dumpUi,
  keyboardTop,
  findAll,
  findById,
  pressBack,
  screenshot,
  shell,
  sleep,
  swipe,
  tap,
  tapId,
  tapText,
  typeText,
  waitForId,
  waitForText,
} from './adb.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const [serial, flow, ...rest] = process.argv.slice(2);
const opt = (name, fallback) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : fallback);
const OUT = opt('--out', join(HERE, '..', '..', '.full-pass', 'evidence', 's4-staff'));
const LABEL = opt('--label', serial);
const DB = process.env.STAFF_E2E_DB || 'platzeo_local';
mkdirSync(OUT, { recursive: true });

let failed = 0;
const check = (ok, what) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} [${LABEL}] ${what}`);
};
const shot = (name) => console.log(screenshot(serial, join(OUT, `${LABEL}-${name}.png`)));

function sql(query) {
  return execFileSync('docker', ['exec', 'platzeo-local-db', 'psql', '-U', 'platzeo', '-d', DB, '-tAc', query], {
    encoding: 'utf8',
  }).trim();
}

/** The table a reservation is on now, by name. */
const tableOf = (id) =>
  sql(`select coalesce(t.name, '') from reservations r left join tables t on t.id = r.table_id where r.id = '${id}'`);

/**
 * One plain dump, read for one testID: faster than dumpUi, for the toast,
 * which stays only six or eight seconds.
 */
function quickFind(id) {
  for (let i = 0; i < 6; i++) {
    shell(serial, 'uiautomator dump /sdcard/s4_quick.xml', { allowFail: true });
    const xml = adb(serial, ['exec-out', 'cat', '/sdcard/s4_quick.xml'], { allowFail: true }) || '';
    const re = new RegExp(`<node [^>]*resource-id="${id}"[^>]*>`);
    const m = xml.match(re);
    if (m) {
      const b = m[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      const desc = (m[0].match(/content-desc="([^"]*)"/) || [])[1] ?? '';
      if (b) return { cx: (+b[1] + +b[3]) / 2, cy: (+b[2] + +b[4]) / 2, desc };
    }
  }
  return null;
}

async function openPlan() {
  let nodes = await dumpUi(serial);
  if (findById(nodes, 'floor-plan').length) return;
  await tapId(serial, 'tab-tische');
  await tapId(serial, 'open-floor-plan');
  await waitForId(serial, 'floor-plan', { timeout: 45000 });
  await sleep(2500);
}

/** Long press on (x1, y1), move to (x2, y2) in steps, let go; a screenshot on the way. */
async function drag(x1, y1, x2, y2, shotName) {
  const steps = 6;
  const moves = [];
  for (let i = 1; i <= steps; i++) {
    moves.push(`input motionevent MOVE ${Math.round(x1 + ((x2 - x1) * i) / steps)} ${Math.round(y1 + ((y2 - y1) * i) / steps)}`);
  }
  shell(serial, `input motionevent DOWN ${Math.round(x1)} ${Math.round(y1)}; sleep 0.9; ${moves.join('; ')}`);
  await sleep(400);
  if (shotName) shot(shotName);
  shell(serial, `input motionevent MOVE ${Math.round(x2)} ${Math.round(y2)}; input motionevent UP ${Math.round(x2)} ${Math.round(y2)}`);
}

/** Tables on the plan: name, centre, status and the party named in the description. */
function planTables(nodes) {
  return findById(nodes, /^plan-table-/).map((n) => {
    const parts = n.desc.split(', ');
    return {
      name: n.id.replace(/^plan-table-/, ''),
      cx: n.cx,
      cy: n.cy,
      w: n.bounds.x2 - n.bounds.x1,
      status: parts[2],
      max: Number(parts[1].match(/bis (\d+)/)?.[1] ?? 0),
      party: parts[3] ?? null,
    };
  });
}

async function dragFlow() {
  await openPlan();
  // The plan as the database has it now.
  await tapId(serial, 'plan-refresh');
  await sleep(3000);
  const nodes = await dumpUi(serial);
  const tables = planTables(nodes).filter((t) => t.w >= 20);
  // A seated party that is not a walk-in, and a free table for it.
  const rid = (name) =>
    sql(
      `select r.id from reservations r join tables t on t.id = r.table_id join restaurants re on re.id = r.restaurant_id ` +
        `where t.name = '${name}' and r.status = 'seated' and re.slug = 'alte-muehle' order by r.date, r.time limit 1`,
    );
  const source = tables.find((t) => t.status === 'Besetzt' && t.party && t.party !== 'Walk-in' && rid(t.name));
  const size = source ? Number(sql(`select party_size from reservations where id = '${rid(source.name)}'`)) : 0;
  const target = tables.find((t) => t.status === 'Frei' && t.max >= size && t.name !== source?.name);
  const occupied = tables.find((t) => t.status === 'Besetzt' && t.party && t.name !== source?.name);
  check(!!source && !!target && !!occupied, `found a party (${source?.name}), a free table (${target?.name}) and an occupied one (${occupied?.name})`);
  if (!source || !target || !occupied) return;
  const id = rid(source.name);

  await drag(source.cx, source.cy, target.cx, target.cy, 'sb03-ziehen');
  await waitForText(serial, 'Umsetzen', { timeout: 15000 });
  const dialog = await dumpUi(serial);
  const message = findAll(dialog, /^.+, \d\d:\d\d Uhr, \d+ Pers\.\nVon /)[0]?.text ?? '';
  check(message.includes(`an Tisch ${target.name}`), `the question names the move: ${JSON.stringify(message)}`);
  shot('sb03-frage');
  const ok = await waitForText(serial, 'Umsetzen', { timeout: 15000 });
  tap(serial, ok.cx, ok.cy);
  let moved = '';
  for (let i = 0; i < 10 && moved !== target.name; i++) {
    await sleep(300);
    moved = tableOf(id);
  }
  // "Rückgängig" at once: the message stays eight seconds.
  const undo = quickFind('toast-action');
  check(!!undo, 'the message after the move offers "Rückgängig"');
  if (!undo) return;
  tap(serial, undo.cx, undo.cy);
  check(moved === target.name, `the reservation sat at ${target.name} in the database (${moved})`);
  let back = '';
  for (let i = 0; i < 10 && back !== source.name; i++) {
    await sleep(800);
    back = tableOf(id);
  }
  check(back === source.name, `"Rückgängig" put it back at ${source.name} (now ${back})`);
  await sleep(2500);
  shot('sb03-zurueck');

  // Onto a table where somebody sits: the server refuses and names the party.
  const again = planTables(await dumpUi(serial));
  const from = again.find((t) => t.name === source.name);
  const onto = again.find((t) => t.name === occupied.name);
  await drag(from.cx, from.cy, onto.cx, onto.cy, null);
  const button = await waitForText(serial, 'Umsetzen', { timeout: 15000 });
  tap(serial, button.cx, button.cy);
  // The message stays six seconds; a quick dump right after the answer.
  await sleep(1200);
  shot('sb03-verweigert');
  const err = quickFind('toast-error');
  check(!!err && err.desc.includes(occupied.party), `a move onto ${occupied.name} is refused and names who sits there: ${JSON.stringify(err?.desc ?? '')}`);
  check(tableOf(id) === source.name, `after the refusal it still sits at ${source.name}`);

  // A short touch still opens the table, and a quick swipe still moves the plan.
  tap(serial, from.cx, from.cy);
  const sheet = await waitForId(serial, 'table-sheet', { timeout: 15000 }).catch(() => null);
  check(!!sheet, 'a short touch opens the table');
  const hasClose = findById(await dumpUi(serial), 'table-sheet-close').length > 0;
  if (hasClose) await tapId(serial, 'table-sheet-close');
  await sleep(1200);
  const plan = findById(await dumpUi(serial), 'floor-plan')[0];
  // Zoomed in far enough that the plan is larger than its window, also
  // on a phone turned sideways, where it is only as wide as it is high.
  for (let i = 0; i < 3; i++) {
    await tapId(serial, 'plan-zoom-in');
    await sleep(500);
  }
  await sleep(500);
  // Any table in view; after the swipe it has moved or left the view.
  const before = planTables(await dumpUi(serial))[0];
  swipe(serial, plan.cx, plan.cy, plan.cx - 150, plan.cy - 100, 250);
  await sleep(1000);
  const after = planTables(await dumpUi(serial)).find((t) => t.name === before?.name);
  check(
    !!before && (!after || Math.abs(after.cx - before.cx) > 50 || Math.abs(after.cy - before.cy) > 50),
    'a quick swipe moves the plan',
  );
  const dialogLeft = findAll(await dumpUi(serial), 'Umsetzen').length > 0;
  check(!dialogLeft, 'the swipe did not lift a party');
  await tapId(serial, 'plan-fit');
}

/** Back until a screen with the menu button is in front, then open the menu. */
async function openMenu() {
  for (let i = 0; i < 4; i++) {
    if (findById(await dumpUi(serial), 'open-menu').length) break;
    pressBack(serial);
    await sleep(1200);
  }
  await tapId(serial, 'open-menu');
}

async function openActivities() {
  const nodes = await dumpUi(serial);
  if (findById(nodes, 'activities-tab-resources').length) return;
  await openMenu();
  await sleep(1500);
  for (let i = 0; i < 4; i++) {
    if (findById(await dumpUi(serial), 'menu-activities').length) break;
    const scroll = findById(await dumpUi(serial), 'menu-scroll')[0];
    if (scroll) swipe(serial, scroll.cx, scroll.cy + 200, scroll.cx, scroll.cy - 200, 300);
    await sleep(800);
  }
  await tapId(serial, 'menu-activities');
  await waitForId(serial, 'activities-tab-resources', { timeout: 30000 });
}

async function setField(id, text) {
  for (let i = 0; i < 8; i++) {
    // The phone's dump now and then leaves out the sheet's fields: look twice before scrolling.
    let node = findById(await dumpUi(serial), id)[0];
    if (!node) {
      await sleep(800);
      node = findById(await dumpUi(serial), id)[0];
    }
    if (node) {
      tap(serial, node.cx, node.cy);
      await sleep(600);
      // Clear what is there.
      shell(serial, 'input keyevent KEYCODE_MOVE_END');
      shell(serial, `input keyevent ${Array(40).fill('KEYCODE_DEL').join(' ')}`);
      typeText(serial, text);
      await sleep(400);
      // Back closes the keyboard; without one it would close the sheet.
      if (keyboardTop(serial) != null) pressBack(serial);
      await sleep(600);
      return;
    }
    const sheet = findById(await dumpUi(serial), 'resource-form-sheet')[0];
    if (sheet) swipe(serial, sheet.cx, sheet.cy + 250, sheet.cx, sheet.cy - 250, 400);
    await sleep(700);
  }
  throw new Error(`field ${id} not found`);
}

/** Tap a control of the form, scrolling down to it: on a phone turned sideways the button scrolls with the fields. */
async function tapInSheet(id) {
  for (let i = 0; i < 10; i++) {
    const node = findById(await dumpUi(serial), id)[0];
    if (node) {
      tap(serial, node.cx, node.cy);
      return;
    }
    const sheet = findById(await dumpUi(serial), 'resource-form-sheet')[0];
    if (sheet) swipe(serial, sheet.cx, sheet.cy + 250, sheet.cx, sheet.cy - 250, 400);
    await sleep(700);
  }
  throw new Error(`${id} not found in the form`);
}

async function resourceFlow() {
  await openActivities();
  await tapId(serial, 'activities-tab-resources');
  await sleep(1500);
  await tapId(serial, 'new-resource');
  await waitForId(serial, 'resource-name', { timeout: 20000 });
  shot('sb04-neu');
  const name = `Dart ${LABEL}`.slice(0, 60);
  sql(`delete from resources where name = '${name}'`);
  await setField('resource-name', name);
  await setField('resource-maxPartySize', '5');
  shot('sb04-neu-ausgefuellt');
  await tapInSheet('resource-form-save');
  await waitForId(serial, 'toast-success', { timeout: 20000 }).catch(() => null);
  let row = '';
  for (let i = 0; i < 10 && !row; i++) {
    await sleep(800);
    row = sql(`select max_party_size || ',' || is_active || ',' || use_restaurant_hours from resources where name = '${name}'`);
  }
  check(row === '5,true,true', `the new activity is in the database with 5 persons, active, restaurant hours (${row})`);
  await sleep(1500);
  const id = sql(`select id from resources where name = '${name}'`);
  shot('sb04-liste');
  for (let i = 0; i < 8; i++) {
    if (findById(await dumpUi(serial), `resource-${id}`).length) break;
    const scroll = findById(await dumpUi(serial), 'activities-scroll')[0];
    if (scroll) swipe(serial, scroll.cx, scroll.cy + 300, scroll.cx, scroll.cy - 300, 400);
    await sleep(800);
  }
  await tapId(serial, `resource-${id}`);
  await waitForId(serial, 'resource-name', { timeout: 20000 });
  shot('sb04-bearbeiten');
  await setField('resource-maxPartySize', '7');
  await tapInSheet('resource-form-save');
  let edited = '';
  for (let i = 0; i < 10 && edited !== '7'; i++) {
    await sleep(800);
    edited = sql(`select max_party_size from resources where id = '${id}'`);
  }
  check(edited === '7', `the change is in the database (${edited})`);
  // A value outside the web's limits is refused in the form.
  await tapId(serial, `resource-${id}`);
  await waitForId(serial, 'resource-name', { timeout: 20000 });
  await setField('resource-maxPartySize', '0');
  await tapInSheet('resource-form-save');
  await sleep(1500);
  const refused = findAll(await dumpUi(serial), 'Bitte eine ganze Zahl von 1 bis 200.').length > 0;
  check(refused, 'a party size of 0 is refused with the limits of the web form');
  shot('sb04-fehler');
  check(sql(`select max_party_size from resources where id = '${id}'`) === '7', 'nothing was saved');
  pressBack(serial);
  await sleep(800);
  const discard = findAll(await dumpUi(serial), 'Verwerfen');
  if (discard.length) tap(serial, discard[0].cx, discard[0].cy);
  await sleep(800);
}

/** The privacy screen (MF-12, R2-05, S2SC-03): top, the push section, the end. */
async function privacyFlow() {
  const nodes = await dumpUi(serial);
  if (!findById(nodes, 'privacy-scroll').length) {
    await openMenu();
    await sleep(1500);
    for (let i = 0; i < 4; i++) {
      if (findById(await dumpUi(serial), 'menu-privacy').length) break;
      const scroll = findById(await dumpUi(serial), 'menu-scroll')[0];
      if (scroll) swipe(serial, scroll.cx, scroll.cy + 200, scroll.cx, scroll.cy - 200, 300);
      await sleep(800);
    }
    await tapId(serial, 'menu-privacy');
    await waitForId(serial, 'privacy-scroll', { timeout: 20000 });
  }
  await sleep(1000);
  const scroll = findById(await dumpUi(serial), 'privacy-scroll')[0];
  // The screen may come back where it was left: start at the top.
  for (let i = 0; i < 8; i++) swipe(serial, scroll.cx, scroll.cy - 300, scroll.cx, scroll.cy + 300, 150);
  await sleep(1500);
  shot('datenschutz-1');
  let sawPush = false;
  for (let i = 2; i <= 20; i++) {
    const h = scroll.bounds.y2 - scroll.bounds.y1;
    // Slow, so the list does not fling past a section between two looks.
    swipe(serial, scroll.cx, scroll.cy + h * 0.25, scroll.cx, scroll.cy - h * 0.25, 1500);
    await sleep(900);
    const texts = (await dumpUi(serial)).map((n) => n.text).join(' ');
    if (!sawPush && /8\. Push-Benachrichtigungen|Die Staff-App kann Push-Benachrichtigungen/.test(texts)) {
      sawPush = true;
      shot('datenschutz-push');
    }
    if (texts.includes('Stand: 25. Dezember 2026')) {
      shot('datenschutz-ende');
      break;
    }
  }
  check(sawPush, 'the privacy screen has the push section');
  const all = (await dumpUi(serial)).map((n) => n.text).join(' ');
  check(!/Allergien|iOS/.test(all), 'no "Allergien" and no iOS at the end of the screen');
  pressBack(serial);
  await sleep(1000);
}

if (flow === 'drag') await dragFlow();
else if (flow === 'privacy') await privacyFlow();
else if (flow === 'resource') await resourceFlow();
else {
  console.log('usage: node e2e/flows-s4.mjs <serial> drag|resource|privacy [--out <dir>] [--label <name>]');
  process.exit(2);
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
