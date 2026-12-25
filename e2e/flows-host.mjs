import { join } from 'node:path';
import { dumpUi, findById, screenshot, sleep, tap } from './adb.mjs';
const [serial, ...rest] = process.argv.slice(2);
const out = rest[rest.indexOf('--out') + 1];
for (const id of ['tab-start', 'tab-kalender', 'tab-reservierungen', 'tab-tische']) {
  const node = findById(await dumpUi(serial), id)[0];
  if (node) tap(serial, node.cx, node.cy);
  await sleep(4000);
  screenshot(serial, join(out, `${id}.png`));
}
