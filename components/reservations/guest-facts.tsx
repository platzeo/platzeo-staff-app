/**
 * Who is coming: what the restaurant knows about a guest. Only what is there
 * is shown. The server sends these fields to devices with `guests.read` and
 * to nobody else, so there is nothing to hide here.
 */
import { StyleSheet, Text, View } from 'react-native';
import { Star, UserX, WheatOff, type LucideIcon } from 'lucide-react-native';
import { api, type FoundGuest, type ReservationGuest, type Restaurant } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatDateLong } from '../../lib/dates';
import { appEvents, useAppEvent } from '../../lib/events';
import { PERMISSION } from '../../lib/permissions';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { useQuery } from '../../lib/use-query';

type Known = Partial<Pick<ReservationGuest, 'vip' | 'allergies' | 'noShowCount' | 'visits' | 'lastVisit' | 'notes' | 'sameNumberAs'>> &
  Partial<Pick<FoundGuest, 'visits'>>;

export const visitsLabel = (n: number) => (n === 1 ? '1 Besuch' : `${n} Besuche`);
const noShowsLabel = (n: number) => (n === 1 ? '1 No-Show' : `${n} No-Shows`);

interface Sign {
  key: string;
  icon: LucideIcon;
  text: string;
  alert?: boolean;
}

/** The signs that matter at the door: VIP, allergies, somebody who often did not come. */
export function guestSigns(guest: Known | null | undefined, warnAfter: number): Sign[] {
  if (!guest) return [];
  const signs: Sign[] = [];
  if (guest.vip) signs.push({ key: 'vip', icon: Star, text: 'VIP' });
  const allergies = guest.allergies?.trim();
  if (allergies) signs.push({ key: 'allergies', icon: WheatOff, text: `Allergien: ${allergies}`, alert: true });
  if ((guest.noShowCount ?? 0) >= warnAfter) {
    signs.push({ key: 'no-shows', icon: UserX, text: noShowsLabel(guest.noShowCount!), alert: true });
  }
  if (guest.sameNumberAs) {
    const { name, noShowCount } = guest.sameNumberAs;
    signs.push({ key: 'same-number', icon: UserX, text: `Gleiche Nummer wie ${name} (${noShowsLabel(noShowCount)})`, alert: true });
  }
  return signs;
}

// Every list asks; one answer per restaurant is enough until the app starts again.
const rulesOf = new Map<string, Promise<Restaurant>>();
// Registered before any list: it forgets the old answer before they ask again.
appEvents.on('settings-changed', () => rulesOf.clear());

/** The settings of the restaurant that decide what a host is told. */
export function useRestaurantRules(): Restaurant | undefined {
  const { can, restaurant } = useAuth();
  const id = restaurant?.id ?? '';
  const query = useQuery(
    () => {
      const known = rulesOf.get(id) ?? api.restaurant();
      rulesOf.set(id, known);
      known.catch(() => rulesOf.delete(id));
      return known;
    },
    [id],
    { enabled: can(PERMISSION.settingsRead) },
  );
  useAppEvent('settings-changed', query.reload);
  return query.data;
}

/** From how many no-shows on staff are warned. */
export const useNoShowWarnAfter = (): number => useRestaurantRules()?.noShowWarnAfter ?? 2;

/**
 * The signs and how often the guest was here. `full` adds the last visit and
 * the note; a row of a list has no room for them.
 */
export function GuestFacts({ guest, warnAfter, full }: { guest: Known | null | undefined; warnAfter: number; full?: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const signs = guestSigns(guest, warnAfter);
  const visits = guest?.visits ?? 0;
  const noShows = guest?.noShowCount ?? 0;
  const note = guest?.notes?.trim();
  const quiet = [
    visits > 0 ? visitsLabel(visits) : '',
    full && guest?.lastVisit ? `zuletzt ${formatDateLong(guest.lastVisit)}` : '',
    full && noShows > 0 && noShows < warnAfter ? noShowsLabel(noShows) : '',
  ].filter(Boolean);
  if (!signs.length && !quiet.length && !(full && note)) return null;
  const size = full ? fontSize.sm : fontSize.xs;
  return (
    <View style={styles.facts} testID={full ? 'guest-facts' : undefined}>
      {signs.map(({ key, icon: Icon, text, alert }) => {
        const color = alert ? colors.error : colors.accent;
        return (
          <View key={key} style={styles.sign}>
            <Icon size={full ? 15 : 12} color={color} />
            <Text
              style={[styles.signText, { color, fontSize: size }]}
              // An allergy is never cut off.
              numberOfLines={full || key === 'allergies' ? undefined : 1}
            >
              {text}
            </Text>
          </View>
        );
      })}
      {quiet.length ? <Text style={[styles.quiet, { fontSize: size }]}>{quiet.join(', ')}</Text> : null}
      {full && note ? <Text style={[styles.note, { fontSize: size }]}>{note}</Text> : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    facts: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: spacing.sm + 4,
      rowGap: 2,
      marginTop: 2,
    },
    sign: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      maxWidth: '100%',
    },
    signText: {
      fontFamily: fonts.sansSemibold,
      flexShrink: 1,
    },
    quiet: {
      fontFamily: fonts.sans,
      color: colors.onSurfaceVariant,
    },
    note: {
      width: '100%',
      fontFamily: fonts.sans,
      color: colors.onSurface,
      lineHeight: 20,
    },
  });
