/**
 * What this device may do.
 *
 * The server sends the effective permission keys with the session
 * (`permissions[]` of GET /api/admin/staff-app/session): the paired
 * person's role in this restaurant, cut down to what a device can hold and
 * to the set chosen for this device. The app shows a control only when its
 * key is in the list. The server checks every request again, so this is
 * about not offering what would be refused, not about security.
 *
 * Keys are the ones of web/lib/permissions/catalogue.ts. Only the keys the
 * app has a use for are named here.
 */

export const PERMISSION = {
  /** Today's reservations (yesterday's until 06:00). */
  reservationsRead: 'reservations.read',
  /** Reservations of every day: calendar, "Demnächst", "Gestern". */
  reservationsReadAll: 'reservations.read_all',
  reservationsCreate: 'reservations.create',
  /** Confirm, seat, complete, no-show. */
  reservationsStatus: 'reservations.status',
  reservationsUpdate: 'reservations.update',
  reservationsCancel: 'reservations.cancel',
  tablesRead: 'tables.read',
  tablesSetStatus: 'tables.set_status',
  /** Contact data and the guest list. Without it reservations carry names only. */
  guestsRead: 'guests.read',
  guestsUpdate: 'guests.update',
  resourcesRead: 'resources.read',
  /** Create and edit activities (SB-04), as in the web admin. */
  resourcesManage: 'resources.manage',
  resourceBookingsRead: 'resources.bookings.read',
  resourceBookingsUpdate: 'resources.bookings.update',
  resourceBookingsDelete: 'resources.bookings.delete',
  loyaltyScan: 'loyalty.scan',
  loyaltyStamp: 'loyalty.stamp',
  loyaltyRedeem: 'loyalty.redeem',
  vouchersRedeem: 'vouchers.redeem',
  /** The books of the vouchers; decides whether they stay in the menu once nobody holds one any more. */
  vouchersRead: 'vouchers.read',
  /** Mark guests of an event as there. */
  eventsCheckIn: 'events.signups.manage',
  settingsRead: 'settings.read',
} as const;

export type PermissionKey = (typeof PERMISSION)[keyof typeof PERMISSION];

/**
 * True when `key` is granted. `granted` is null when the server did not
 * send a list (an old server): then nothing is hidden and the server
 * decides.
 */
export function has(granted: readonly string[] | null | undefined, key: string): boolean {
  if (!granted) return true;
  return granted.includes(key);
}

/** A device that may do something with at least one kind of code. */
export const mayScanCodes = (can: (key: string) => boolean): boolean =>
  [PERMISSION.loyaltyScan, PERMISSION.reservationsStatus, PERMISSION.vouchersRedeem, PERMISSION.eventsCheckIn].some(can);

/** What a refused permission means in words, for the message after a 403. */
const REFUSED: Record<string, string> = {
  'reservations.read': 'Dieses Gerät darf keine Reservierungen ansehen.',
  'reservations.read_all': 'Dieses Gerät zeigt nur die Reservierungen von heute.',
  'reservations.create': 'Dieses Gerät darf keine Reservierungen oder Walk-ins anlegen.',
  'reservations.status': 'Dieses Gerät darf den Status von Reservierungen nicht ändern.',
  'reservations.update': 'Dieses Gerät darf Reservierungen nicht bearbeiten.',
  'reservations.cancel': 'Dieses Gerät darf keine Reservierungen absagen.',
  'tables.read': 'Dieses Gerät darf die Tische nicht ansehen.',
  'tables.set_status': 'Dieses Gerät darf den Tischstatus nicht ändern.',
  'tables.manage': 'Tische werden in Platzeo im Browser bearbeitet, nicht in der App.',
  'guests.read': 'Dieses Gerät darf keine Gästedaten ansehen.',
  'guests.update': 'Dieses Gerät darf Gästedaten nicht ändern.',
  'resources.read': 'Dieses Gerät darf die Aktivitäten nicht ansehen.',
  'resources.manage': 'Dieses Gerät darf keine Aktivitäten anlegen oder bearbeiten.',
  'resources.bookings.read': 'Dieses Gerät darf die Buchungen von Aktivitäten nicht ansehen.',
  'resources.bookings.update': 'Dieses Gerät darf Buchungen von Aktivitäten nicht ändern.',
  'resources.bookings.delete': 'Dieses Gerät darf Buchungen von Aktivitäten nicht löschen.',
  'loyalty.scan': 'Dieses Gerät darf keine Treuekarten scannen.',
  'loyalty.stamp': 'Dieses Gerät darf keine Stempel oder Punkte gutschreiben.',
  'loyalty.redeem': 'Dieses Gerät darf keine Belohnungen einlösen.',
  'vouchers.redeem': 'Dieses Gerät darf keine Gutscheine einlösen.',
  'events.signups.manage': 'Dieses Gerät darf Gäste von Veranstaltungen nicht einlassen.',
};

const ASK_MANAGER = 'Ihre Restaurantleitung kann das in Platzeo im Browser unter „Team-App“ ändern.';

/**
 * German sentence for a 403 FORBIDDEN answer. `permission` is what the
 * server says was missing: one key, or several of which one would have been
 * enough.
 */
export function refusedMessage(permission: unknown): string | null {
  const keys = Array.isArray(permission) ? permission : [permission];
  for (const key of keys) {
    if (typeof key === 'string' && REFUSED[key]) {
      return key === 'tables.manage' ? REFUSED[key] : `${REFUSED[key]} ${ASK_MANAGER}`;
    }
  }
  return null;
}

/** One line per area for Einstellungen: what this device may do, in words. */
export function describePermissions(granted: readonly string[] | null | undefined): { label: string; value: string }[] {
  const can = (key: string) => has(granted, key);
  const list = (parts: (string | false)[]) => parts.filter(Boolean).join(', ') || 'kein Zugriff';

  return [
    {
      label: 'Reservierungen',
      value: list([
        can(PERMISSION.reservationsReadAll)
          ? 'alle Tage ansehen'
          : can(PERMISSION.reservationsRead) && 'nur heute ansehen',
        can(PERMISSION.reservationsCreate) && 'anlegen',
        can(PERMISSION.reservationsStatus) && 'Status ändern',
        can(PERMISSION.reservationsCancel) && 'absagen',
      ]),
    },
    {
      label: 'Tische',
      value: list([can(PERMISSION.tablesRead) && 'ansehen', can(PERMISSION.tablesSetStatus) && 'Status ändern']),
    },
    {
      label: 'Gäste',
      value: can(PERMISSION.guestsRead) ? 'Liste und Kontaktdaten ansehen' : 'nur Namen in Reservierungen',
    },
    {
      label: 'Treuekarten',
      value: list([
        can(PERMISSION.loyaltyScan) && 'scannen',
        can(PERMISSION.loyaltyStamp) && 'Stempel und Punkte gutschreiben',
        can(PERMISSION.loyaltyRedeem) && 'Belohnungen einlösen',
      ]),
    },
    { label: 'Gutscheine', value: list([can(PERMISSION.vouchersRedeem) && 'einlösen']) },
    { label: 'Veranstaltungen', value: list([can(PERMISSION.eventsCheckIn) && 'Gäste einlassen']) },
    {
      label: 'Aktivitäten',
      value: list([
        can(PERMISSION.resourceBookingsRead) && 'Buchungen ansehen',
        can(PERMISSION.resourceBookingsUpdate) && 'Status ändern',
        can(PERMISSION.resourceBookingsDelete) && 'löschen',
        can(PERMISSION.resourcesManage) && 'Angebot anlegen und bearbeiten',
      ]),
    },
  ];
}
