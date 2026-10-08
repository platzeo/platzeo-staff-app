// Get a fresh staff-app login token for the LOCAL dev database.
//
// This wraps `node scripts/local.mjs staff-link` in web/, which inserts the
// token the same way POST /api/admin/staff-app/generate does (5 minutes,
// single use) and can only reach the local docker databases. Keeping the
// SQL there means this folder does not have to follow schema changes.
//
//   node e2e/mint-token.mjs                 -> prints the token
//   node e2e/mint-token.mjs --url           -> prints platzeo-staff://login?token=...
//   node e2e/mint-token.mjs --slug hafenkueche --email tresen@hafenkueche.test
//   node e2e/mint-token.mjs --db platzeo_audit   (or STAFF_E2E_DB=platzeo_audit)
//
// Seeded restaurants and users are listed in .full-pass/LOGINS.md.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_SLUG = 'alte-muehle';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const LOCAL_MJS = join(HERE, '..', '..', 'web', 'scripts', 'local.mjs');

/**
 * Returns { token, url, info }. Without `email` the helper picks the
 * restaurant's owner. `info` is what the helper printed, minus the token.
 */
export function mintToken({ slug = DEFAULT_SLUG, email, db = process.env.STAFF_E2E_DB } = {}) {
  if (!existsSync(LOCAL_MJS)) {
    throw new Error(`cannot find ${LOCAL_MJS}; pass --token with a token from the admin UI instead`);
  }
  const args = [LOCAL_MJS, 'staff-link', slug];
  if (email) args.push('--user', email);
  if (db) args.push('--db', db);
  const res = spawnSync(process.execPath, args, { encoding: 'utf8' });
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const match = out.match(/platzeo-staff:\/\/login\?token=([a-f0-9]{64})/);
  if (res.status !== 0 || !match) {
    throw new Error(`staff-link failed for "${slug}"${email ? ` / ${email}` : ''}:\n${out.trim()}`);
  }
  const info = out
    .split(/\r?\n/)
    .filter((line) => /^(Restaurant|Logs in as|Device)\s*:/.test(line))
    .join('\n');
  return { token: match[1], url: match[0], info };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--slug') args.slug = argv[++i];
    else if (argv[i] === '--email') args.email = argv[++i];
    else if (argv[i] === '--db') args.db = argv[++i];
    else if (argv[i] === '--url') args.url = true;
  }
  return args;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = parseArgs(process.argv.slice(2));
  const { token, url, info } = mintToken(args);
  console.error(info);
  console.log(args.url ? url : token);
}
