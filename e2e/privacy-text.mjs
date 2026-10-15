// Holds the privacy screen (app/(admin)/privacy.tsx) against what the code
// does (MF-12, LA-08, R2-05, S2SC-03).
//
//   node e2e/privacy-text.mjs                 against ../web (the working tree)
//   node e2e/privacy-text.mjs --web <dir>     against another checkout of web/
//
// Each rule names a fact of the code and the sentence that has to say it, or
// a sentence that must not be there because no code does it. The numbers are
// read from web, so a changed retention period fails here until the text
// follows. Exits with 1 when a rule fails.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const webDir = args.includes('--web') ? args[args.indexOf('--web') + 1] : join(HERE, '..', '..', 'web');
const read = (dir, file) => readFileSync(join(dir, file), 'utf8');
const app = (file) => read(join(HERE, '..'), file);
const web = (file) => {
  if (!existsSync(join(webDir, file))) throw new Error(`missing ${file} in ${webDir}`);
  return read(webDir, file);
};

// The screen's text: every string literal of the sections and the lead.
const source = app('app/(admin)/privacy.tsx');
const text = source.replace(/\s+/g, ' ');

/** A number constant of a web file, e.g. `export const PUSH_LOG_DAYS = 7;`. */
function constant(file, name) {
  const m = web(file).match(new RegExp(`export const ${name}\\s*=\\s*([\\d_]+)`));
  if (!m) throw new Error(`${name} not found in ${file}`);
  return Number(m[1].replace(/_/g, ''));
}

const pushDays = constant('components/marketing/privacy-facts.ts', 'PUSH_LOG_DAYS');
const realtimeHours = constant('lib/events/retention.ts', 'REALTIME_RETENTION_HOURS');
const codeDays = constant('lib/account-retention.ts', 'ACCOUNT_TOKEN_RETENTION_DAYS');
const schema = web('lib/db/schema.ts');
const deviceTable = schema.slice(schema.indexOf('export const staffDevices = pgTable('));
const deviceColumns = deviceTable.slice(0, deviceTable.indexOf('\n  },\n'));
const pushContent = web('lib/events/push/content.ts');
const pushTransport = web('lib/events/push/transport.ts');
const guestColumns = schema.slice(schema.indexOf('export const guests = pgTable('));
const walkin = app('components/reservations/walkin-modal.tsx');
const permissions = JSON.parse(app('app.json')).expo.android.permissions;

const rules = [
  // What the server keeps about a device (staff_devices).
  ...[
    ['fingerprint', 'zufällige Kennung'],
    ['name', 'Gerätenamen'],
    ['platform', 'Betriebssystem'],
    ['app_version', 'App-Version'],
    ['permissions', 'erteilten Berechtigungen'],
    ['first_seen_at', 'ersten'],
    ['last_seen_at', 'letzten Nutzung'],
    ['locked_at', 'Sperre des Geräts'],
  ].map(([column, words]) => ({
    what: `the device record's ${column} is named`,
    holds: () => !deviceColumns.includes(`"${column}"`) || text.includes(words),
  })),
  {
    what: 'the device record is kept while the device is paired',
    holds: () => /solange das Gerät mit dem Restaurant gekoppelt ist/.test(text),
  },
  {
    what: `login codes are deleted after ${codeDays} days`,
    holds: () => text.includes(`Login-Codes löschen wir ${codeDays} Tage`),
  },
  // Push through Firebase Cloud Messaging.
  {
    what: 'push goes through Firebase Cloud Messaging',
    holds: () => !/firebase\.messaging/.test(pushTransport) || text.includes('Firebase Cloud Messaging von Google'),
  },
  {
    what: 'a notification carries the shortened guest name, date, time and party size',
    holds: () =>
      /guestName/.test(pushContent) &&
      /partySize/.test(pushContent) &&
      text.includes('abgekürzten Namen des Gastes') &&
      text.includes('Datum, Uhrzeit und Personenzahl'),
  },
  {
    what: `push queue and log are kept ${pushDays} days`,
    holds: () => text.includes(`bewahren wir ${pushDays} Tage auf`),
  },
  {
    what: 'the push paragraph says what /datenschutz section 10 says, sentence by sentence',
    holds: () => {
      const page = web('app/datenschutz/page.tsx');
      const start = page.indexOf('Die Staff-App kann Push-Benachrichtigungen');
      if (start === -1) return text.includes('Firebase Cloud Messaging');
      const end = page.indexOf('</p>', start);
      const plain = (t) => t.replace(/&nbsp;/g, ' ').replace(/[„“”"]/g, '').replace(/\s+/g, ' ').trim();
      const sentences = plain(page.slice(start, end)).split(/(?<=[a-z]\.)\s+(?=[A-ZÄÖÜ])/);
      const app = plain(text);
      const missing = sentences.filter((x) => !app.includes(x));
      if (missing.length) console.log(`     missing: ${missing.join(' | ')}`);
      return missing.length === 0;
    },
  },
  // Realtime updates.
  {
    what: `realtime events are kept ${realtimeHours} hours and carry no names`,
    holds: () => text.includes(`speichert der Server ${realtimeHours} Stunden`) && text.includes('keine Namen oder Kontaktdaten'),
  },
  // Walk-ins without name or contact.
  {
    what: 'walk-ins are entered without name and contact data',
    holds: () => /source: 'walkin'/.test(walkin) && !/guestEmail|guestPhone/.test(walkin) && text.includes('ohne Namen und Kontaktdaten'),
  },
  // Consent records.
  {
    what: 'guest consents are stored with time and text',
    holds: () => !/marketing_consent_at/.test(guestColumns) || text.includes('mit Zeitpunkt und Wortlaut'),
  },
  // Permissions of the app.
  {
    what: 'the camera permission is named',
    holds: () => !permissions.includes('android.permission.CAMERA') || text.includes('Kamera:'),
  },
  {
    what: 'the notification permission is named',
    holds: () => text.includes('Benachrichtigungen: für Push-Benachrichtigungen'),
  },
  // Sentences no code backs.
  {
    what: 'no guest field "Allergien" (guests have no such column)',
    holds: () => /allerg/i.test(guestColumns.slice(0, guestColumns.indexOf('\n  },\n'))) || !/Allergien/.test(text),
  },
  {
    what: 'no deletion of request metadata after 30 days claimed by the app',
    holds: () => !/Metadaten[^.]*nach 30 Tagen gelöscht/.test(text),
  },
  {
    what: 'no iOS (the app is built for Android only)',
    holds: () => !/iOS|Keychain/.test(text),
  },
  {
    what: 'the menu is called "Mehr"',
    holds: () => !/Menü → Datenschutz/.test(text) && text.includes('Mehr → Datenschutz'),
  },
];

let failed = 0;
for (const rule of rules) {
  const ok = rule.holds();
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${rule.what}`);
}
console.log(failed ? `\n${failed} of ${rules.length} rules fail` : `\n${rules.length} rules hold`);
process.exit(failed ? 1 : 0);
