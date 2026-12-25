import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Clock, Layers, Users } from 'lucide-react-native';
import { Sheet } from '../ui/sheet';
import type { Resource, ResourceBooking, TableStatus } from '../../lib/api';
import { bookingStateLabel, formatPriceCents, guestName } from '../../lib/api';
import { serverNow } from '../../lib/clock';
import { formatDateRelative, formatInstantTime, instantToISODate } from '../../lib/dates';
import { fonts, fontSize, spacing, tableStatusColor, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { Rows } from '../ui/rows';
import { SectionTitle } from '../ui/section-title';
import { StatusLabel } from '../ui/status-label';
import { Block, DetailRow, SlotRow } from './sheet-parts';

/** "Heute, 19:00–21:00" for a booking, in the restaurant's time zone. */
export function formatBookingRange(startsAt: string, endsAt: string) {
  const day = formatDateRelative(instantToISODate(startsAt));
  return `${day}, ${formatInstantTime(startsAt)}–${formatInstantTime(endsAt)} Uhr`;
}

// The floor status of an activity uses the table words, except that a
// booked activity is "Belegt" rather than "Besetzt".
function activityStatusLabel(s: TableStatus) {
  switch (s) {
    case 'free':
      return 'Frei';
    case 'reserved':
      return 'Reserviert';
    case 'occupied':
      return 'Belegt';
    default:
      return 'Gesperrt';
  }
}

interface ActivityInfoSheetProps {
  activity: Resource | null;
  bookings: ResourceBooking[];
  onClose: () => void;
}

/** Detail of one activity on the floor plan: current and next booking. */
export function ActivityInfoSheet({ activity, bookings, onClose }: ActivityInfoSheetProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { current, next } = useMemo(() => {
    if (!activity)
      return { current: null as ResourceBooking | null, next: null as ResourceBooking | null };
    const now = serverNow().getTime();
    const forResource = bookings
      .filter(
        (b) =>
          b.resourceId === activity.id &&
          (b.status === 'confirmed' || b.status === 'pending'),
      )
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const current =
      forResource.find((b) => {
        const s = new Date(b.startsAt).getTime();
        const e = new Date(b.endsAt).getTime();
        return s <= now && now < e;
      }) ?? null;
    const next = forResource.find((b) => new Date(b.startsAt).getTime() > now) ?? null;
    return { current, next };
  }, [activity, bookings]);

  const status: TableStatus = activity?.floorStatus ?? 'free';

  const lines = (b: ResourceBooking) => {
    const out = [
      formatBookingRange(b.startsAt, b.endsAt),
      b.partySize === 1 ? '1 Person' : `${b.partySize} Personen`,
      bookingStateLabel(b),
    ];
    if (b.priceCents > 0) out.push(formatPriceCents(b.priceCents));
    return out;
  };

  return (
    <Sheet
      visible={!!activity}
      onClose={onClose}
      testID="activity-sheet"
      title={activity?.name ?? ''}
      subtitle="Aktivität"
    >
      {activity && (
        <View style={{ gap: spacing.lg }}>
          <StatusLabel testID="status-line" color={tableStatusColor(colors, status)} text={activityStatusLabel(status)} />

          {current || next ? (
            <Rows>
              {current ? (
                <SlotRow
                  label="Läuft gerade"
                  title={guestName(current.guest)}
                  lines={lines(current)}
                  note={current.notes}
                  accent={colors.statusSeated}
                />
              ) : null}
              {next ? (
                <SlotRow
                  label="Nächste Buchung"
                  title={guestName(next.guest)}
                  lines={lines(next)}
                  note={next.notes}
                  accent={colors.statusPending}
                />
              ) : null}
            </Rows>
          ) : (
            <Text style={styles.emptyText}>Keine anstehenden Buchungen</Text>
          )}

          <Block>
            <SectionTitle>Details</SectionTitle>
            <DetailRow icon={Users} label="Höchstens" value={`${activity.maxPartySize} Personen`} />
            {activity.quantity > 1 ? (
              <DetailRow icon={Layers} label="Anzahl" value={`${activity.quantity} Stück`} />
            ) : null}
            <DetailRow
              icon={Clock}
              label="Dauer"
              value={`${activity.minDurationMinutes}–${activity.maxDurationMinutes} Minuten`}
            />
          </Block>
        </View>
      )}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    emptyText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
  });
