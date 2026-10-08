// Small command line for poking at the app by hand. See README.md.
//
//   node e2e/ui.mjs <serial> dump                 texts, descriptions and testIDs on screen
//   node e2e/ui.mjs <serial> tap <text>           tap the first node with this text or description
//   node e2e/ui.mjs <serial> id <testID>          tap the node with this testID
//   node e2e/ui.mjs <serial> shot <file.png>      screenshot
//   node e2e/ui.mjs <serial> rotate <portrait|landscape>
//   node e2e/ui.mjs <serial> back
//   node e2e/ui.mjs <serial> type <ascii text>

import { dumpUi, pressBack, rotate, screenshot, tapId, tapText, typeText } from './adb.mjs';

const [serial, cmd, ...rest] = process.argv.slice(2);
const arg = rest.join(' ');

if (cmd === 'dump') {
  const nodes = await dumpUi(serial);
  for (const n of nodes) {
    if (!n.text && !n.desc && !n.id) continue;
    const b = n.bounds;
    const parts = [`[${b.x1},${b.y1} ${b.x2},${b.y2}]`];
    if (n.id) parts.push(`#${n.id}`);
    if (n.text) parts.push(JSON.stringify(n.text));
    if (n.desc && n.desc !== n.text) parts.push(`desc=${JSON.stringify(n.desc)}`);
    if (n.selected) parts.push('selected');
    if (!n.enabled) parts.push('disabled');
    console.log(parts.join(' '));
  }
} else if (cmd === 'tap') {
  await tapText(serial, arg);
} else if (cmd === 'id') {
  await tapId(serial, arg);
} else if (cmd === 'shot') {
  console.log(screenshot(serial, arg));
} else if (cmd === 'rotate') {
  await rotate(serial, arg);
} else if (cmd === 'back') {
  pressBack(serial);
} else if (cmd === 'type') {
  typeText(serial, arg);
} else {
  console.error('usage: node e2e/ui.mjs <serial> <dump|tap|id|shot|rotate|back|type> [argument]');
  process.exit(2);
}
