// Writes lib/api-generated.ts: what each route of platzeo-web the app calls
// sends and accepts.
//
//   node e2e/api-types.mjs --web <checkout of platzeo-web> [--out <file>] [--check]
//
// The work is done by scripts/staff-api-types.mjs of platzeo-web, which needs
// its node_modules. That script has a list of routes of its own; the ones the
// app calls and the list does not have yet are added here. Runs in CI (job
// `api` of .github/workflows/ci.yml), which keeps the file as an artifact.

import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const web = resolve(option('--web', join(HERE, '..', '..', 'web')));
const out = resolve(option('--out', join(HERE, '..', 'lib', 'api-generated.ts')));

const MORE_ROUTES = [
  'GET /api/admin/me',
  'POST /api/admin/events/check-in',
  'POST /api/admin/vouchers/lookup',
  'POST /api/admin/vouchers/redeem',
  'DELETE /api/admin/vouchers/redeem',
  'GET /api/admin/reservations/[id]/payment',
  'POST /api/admin/reservations/[id]/payment',
  'POST /api/admin/reservations/[id]/accept-offer',
  'POST /api/admin/reservations/[id]/change-request',
  'GET /api/admin/shifts/closures',
  'GET /api/admin/waitlist',
  'DELETE /api/admin/waitlist/[id]',
  'POST /api/admin/waitlist/[id]/offer',
  'DELETE /api/admin/waitlist/[id]/offer',
];

const source = readFileSync(join(web, 'scripts', 'staff-api-types.mjs'), 'utf8');
const list = /export const ROUTES = \[[\s\S]*?\n\];/.exec(source)?.[0];
if (!list) throw new Error('scripts/staff-api-types.mjs of web has no ROUTES list any more');
const missing = MORE_ROUTES.filter((route) => !list.includes(`"${route}"`));
const extended = list.replace(/\n\];$/, `\n${missing.map((route) => `  ${JSON.stringify(route)},`).join('\n')}\n];`);

// The generator prints a list of two shapes as `{…} | {…}[]`, without the
// brackets around the shapes. Until that is mended there, it is here.
const listRule = '/[|&{]/.test(s) && !s.startsWith("{")';
const listRuleMended = '/[|&{]/.test(s) && (!s.startsWith("{") || el.isUnion())';

// Next to the original: it finds its repository from its own place.
const script = join(web, 'scripts', 'staff-api-types.app.mjs');
writeFileSync(script, source.replace(list, extended).replace(listRule, listRuleMended));
try {
  const run = spawnSync(process.execPath, [script, '--out', out, ...(args.includes('--check') ? ['--check'] : [])], {
    cwd: web,
    stdio: 'inherit',
  });
  process.exitCode = run.status ?? 1;
} finally {
  rmSync(script);
}
