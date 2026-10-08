import type { Href } from 'expo-router';
import { peekPendingReservation } from './events';
import { has, PERMISSION } from './permissions';
import { currentPreferences, type StartScreen } from './preferences';

const NEEDS: Record<StartScreen, string> = {
  dashboard: PERMISSION.reservationsRead,
  reservations: PERMISSION.reservationsRead,
  tables: PERMISSION.tablesRead,
  calendar: PERMISSION.reservationsReadAll,
};

/**
 * Where the app goes after the start and after a login: the reservation a
 * deep link asked for, else the start screen chosen in Einstellungen, as
 * long as this device may still open it.
 */
export function homeHref(permissions: readonly string[] | null): Href {
  // Reservierungen opens the reservation when it comes into view.
  if (peekPendingReservation()) return '/(admin)/reservations' as Href;
  const wanted = currentPreferences().startScreen;
  const screen: StartScreen = has(permissions, NEEDS[wanted]) ? wanted : 'dashboard';
  return `/(admin)/${screen}` as Href;
}
