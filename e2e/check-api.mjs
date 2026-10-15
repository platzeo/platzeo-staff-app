// Checks every request the app makes against the server's route handlers.
//
//   node e2e/check-api.mjs                 against ../web (the working tree)
//   node e2e/check-api.mjs --web <dir>     against another checkout of web/
//
// The app's API client is written by hand (lib/api.ts, lib/auth.ts). This
// script reads the paths and methods out of those files and looks each one
// up in web/app/api: the route file must exist and export the method. It
// also prints which permission the handler asks `authorize()` for, so a new
// call can be matched with the permission checks in the app.
//
// It would have caught the two calls the server never offered (DELETE on a
// reservation, a table rename through the status call).
//
// Shapes (SB-21): lib/api-generated.ts holds what each route sends and
// accepts, written by web/scripts/staff-api-types.mjs from the route
// handlers, and lib/api-contract.ts holds the app's types against it in the
// type check. This script fails when a call of the app has no entry in that
// file, or when the file is out of step with the route handlers of the web
// checkout (it runs the generator with --check; --no-types skips that).
//
// Exits with 1 when a call has no handler, no generated type, or the
// generated file is stale.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const webDir = resolve(args.includes('--web') ? args[args.indexOf('--web') + 1] : join(HERE, '..', '..', 'web'));
const apiRoot = join(webDir, 'app');

if (!existsSync(join(apiRoot, 'api'))) {
  console.error(`no app/api under ${webDir}`);
  process.exit(2);
}

const SOURCES = ['lib/api.ts', 'lib/auth.ts', 'lib/push.ts', 'lib/stream.ts'];
// Answers that are not JSON, so they have no generated type.
const NOT_JSON = new Set(['GET /api/admin/stream']);
const GENERATED = join(HERE, '..', 'lib', 'api-generated.ts');
const generated = existsSync(GENERATED) ? readFileSync(GENERATED, 'utf8') : '';

/** Every `/api/...` literal in a source file with the method used on it. */
function callsIn(file) {
  const text = readFileSync(join(HERE, '..', file), 'utf8');
  const calls = [];
  // A path literal, or a template that starts with the server's address.
  const literal = /(['"`])(\/api\/[^'"`]*)\1|`\$\{apiBase\(\)\}(\/api\/[^`]*)`/g;
  let m;
  while ((m = literal.exec(text))) {
    // The options object, if any, follows the path within the same call.
    const rest = text.slice(literal.lastIndex, literal.lastIndex + 400);
    const end = rest.search(/\/api\/|\n {2}\w+: |\n\}/);
    const options = end === -1 ? rest : rest.slice(0, end);
    const method = (options.match(/method:\s*'(\w+)'/) || [])[1] || 'GET';
    const line = text.slice(0, m.index).split('\n').length;
    // `${id}` is a path parameter; a query string is not part of the route.
    // A template that goes on (`…bookings${qs ? … : ''}`) only adds a query.
    const path = (m[2] ?? m[3])
      .split('?')[0]
      .replace(/\$\{[^}]+\}/g, '[param]')
      .replace(/\$\{.*$/, '');
    calls.push({ file, line, method: method.toUpperCase(), path });
  }
  return calls;
}

/** The route.ts that serves `path`, or null. */
function routeFile(path) {
  let dir = apiRoot;
  for (const segment of path.split('/').filter(Boolean)) {
    let next = join(dir, segment);
    if (segment === '[param]' || !existsSync(next)) {
      const dynamic = existsSync(dir)
        ? readdirSync(dir).find((d) => /^\[.+\]$/.test(d) && statSync(join(dir, d)).isDirectory())
        : null;
      if (!dynamic) return null;
      next = join(dir, dynamic);
    }
    dir = next;
  }
  const file = join(dir, 'route.ts');
  return existsSync(file) ? file : null;
}

/** What the handler of `method` in a route file asks authorize() for. */
function permissionOf(source, method) {
  const start = source.search(new RegExp(`export async function ${method}\\b`));
  if (start === -1) return null;
  const next = source.slice(start + 10).search(/export async function /);
  const body = next === -1 ? source.slice(start) : source.slice(start, start + 10 + next);
  const single = body.match(/authorize\(\s*"([^"]+)"/);
  if (single) return single[1];
  const many = body.match(/authorize\(\s*\[([^\]]+)\]/);
  if (many) return many[1].replace(/["\s]/g, '').split(',').filter(Boolean).join(' | ');
  return '(no authorize call: own check)';
}

const seen = new Set();
let missing = 0;
const rows = [];
for (const file of SOURCES) {
  for (const call of callsIn(file)) {
    const key = `${call.method} ${call.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const route = routeFile(call.path);
    if (!route) {
      missing++;
      rows.push([`FAIL`, key, `${call.file}:${call.line}`, 'no route file']);
      continue;
    }
    const source = readFileSync(route, 'utf8');
    const permission = permissionOf(source, call.method);
    // The route as web names it: app/api/admin/reservations/[id]/route.ts.
    const routeKey = `${call.method} /${relative(apiRoot, route).split(sep).slice(0, -1).join('/')}`;
    if (permission == null) {
      missing++;
      const offered = [...source.matchAll(/export async function (\w+)/g)].map((x) => x[1]).join(', ');
      rows.push([`FAIL`, key, `${call.file}:${call.line}`, `route exports only ${offered || 'nothing'}`]);
    } else if (!NOT_JSON.has(routeKey) && !generated.includes(`"${routeKey}": {`)) {
      missing++;
      rows.push([`FAIL`, key, `${call.file}:${call.line}`, `no type in lib/api-generated.ts (${routeKey})`]);
    } else {
      rows.push([`ok  `, key, `${call.file}:${call.line}`, permission]);
    }
  }
}

const width = Math.max(...rows.map((r) => r[1].length));
for (const [state, key, where, note] of rows) {
  console.log(`${state} ${key.padEnd(width)}  ${where.padEnd(16)} ${note}`);
}
console.log(
  missing
    ? `\n${missing} call(s) without a handler or a generated type in ${webDir}`
    : `\n${rows.length} calls, each has a handler in ${webDir} and a generated type`,
);

// The generated types must be the ones the route handlers give today.
let stale = false;
if (!args.includes('--no-types')) {
  const generator = join(webDir, 'scripts', 'staff-api-types.mjs');
  if (!existsSync(generator)) {
    console.log(`\nno scripts/staff-api-types.mjs in ${webDir}: cannot check lib/api-generated.ts`);
    stale = true;
  } else {
    const run = spawnSync(process.execPath, [generator, '--check', '--out', GENERATED], { cwd: webDir, encoding: 'utf8' });
    process.stdout.write(`\n${run.stdout}${run.stderr}`);
    stale = run.status !== 0;
  }
}
process.exit(missing || stale ? 1 : 0);
