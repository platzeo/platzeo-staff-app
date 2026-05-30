import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Clock, Gamepad2, Tag, Users } from 'lucide-react-native';
import { Sheet } from '../ui/sheet';
import type {
  Resource,
  ResourceBooking,
  TableStatus,
} from '../../lib/api';
import {
  formatPriceCents,
  resourceBookingStatusLabel,
  tableStatusLabel,
} from '../../lib/api';
import {
  borderRadius,
  colors,
  fonts,
  fontSize,
  spacing,
} from '../../lib/theme';
import { STATUS_COLOR, STATUS_TINT } from './floor-plan-view';

function formatRange(startsAt: string, endsAt: string) {
  const s = new Date(startsAt);
  const e = new Date(endsAt);
  const timeOpts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
  };
  const dateStr = s.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
  return `${dateStr} · ${s.toLocaleTimeString('de-DE', timeOpts)}–${e.toLocaleTimeString('de-DE', timeOpts)}`;
}

function guestName(b: ResourceBooking) {
  const g = b.guest;
  if (!g) return 'Gast';
  return [g.firstName, g.lastName].filter(Boolean).join(' ') || g.email || 'Gast';
}

interface ActivityInfoSheetProps {
  activity: Resource | null;
  bookings: ResourceBooking[];
  onClose: () => void;
}

export function ActivityInfoSheet({
  activity,
  bookings,
  onClose,
}: ActivityInfoSheetProps) {
  const { current, next } = useMemo(() => {
    if (!activity)
      return { current: null as ResourceBooking | null, next: null as ResourceBooking | null };
    const now = Date.now();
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
    const next =
      forResource.find((b) => new Date(b.startsAt).getTime() > now) ?? null;
    return { current, next };
  }, [activity, bookings]);

  const status: TableStatus = activity?.floorStatus ?? 'free';

  return (
    <Sheet
      visible={!!activity}
      onClose={onClose}
      title={activity?.name ?? ''}
      subtitle="Aktivität"
    >
      {activity && (
        <View style={{ gap: spacing.lg }}>
          <View style={styles.chipRow}>
            <View
              style={[
                styles.statusChip,
                {
                  backgroundColor: STATUS_TINT[status],
                  borderColor: STATUS_COLOR[status],
                },
              ]}
            >
              <Gamepad2 size={13} color={STATUS_COLOR[status]} />
              <Text style={[styles.chipText, { color: STATUS_COLOR[status] }]}>
                {tableStatusLabel(status)}
              </Text>
            </View>
          </View>

          {current ? (
            <BookingRow
              label="Aktuell belegt"
              booking={current}
              accent={STATUS_COLOR.occupied}
            />
          ) : null}
          {next ? (
            <BookingRow
              label="Nächste Buchung"
              booking={next}
              accent={STATUS_COLOR.reserved}
            />
          ) : null}
          {!current && !next ? (
            <Text style={styles.emptyText}>Keine anstehenden Buchungen</Text>
          ) : null}

          <View style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Details</Text>
            <DetailRow
              icon={<Users size={14} color={colors.onSurfaceVariant} />}
              label="Max. Personen"
              value={`${activity.maxPartySize}`}
            />
            <DetailRow
              icon={<Tag size={14} color={colors.onSurfaceVariant} />}
              label="Anzahl"
              value={`${activity.quantity}×`}
            />
            <DetailRow
              icon={<Clock size={14} color={colors.onSurfaceVariant} />}
              label="Dauer"
              value={`${activity.minDurationMinutes}–${activity.maxDurationMinutes} min`}
            />
          </View>
        </View>
      )}
    </Sheet>
  );
}

function BookingRow({
  label,
  booking,
  accent,
}: {
  label: string;
  booking: ResourceBooking;
  accent: string;
}) {
  return (
    <View
      style={[
        styles.bookingCard,
        { backgroundColor: accent + '14', borderColor: accent + '55' },
      ]}
    >
      <Text style={[styles.bookingLabel, { color: accent }]}>{label}</Text>
      <Text style={styles.bookingName}>{guestName(booking)}</Text>
      <View style={styles.metaRow}>
        <View style={styles.meta}>
          <Clock size={12} color={colors.onSurfaceVariant} />
          <Text style={styles.metaText}>
            {formatRange(booking.startsAt, booking.endsAt)}
          </Text>
        </View>
        <View style={styles.meta}>
          <Users size={12} color={colors.onSurfaceVariant} />
          <Text style={styles.metaText}>
            {booking.partySize} {booking.partySize === 1 ? 'Person' : 'Personen'}
          </Text>
        </View>
      </View>
      <View style={styles.metaRow}>
        <Text style={styles.statusLine}>
          {resourceBookingStatusLabel(booking.status)}
        </Text>
        {booking.priceCents > 0 ? (
          <Text style={styles.price}>{formatPriceCents(booking.priceCents)}</Text>
        ) : null}
      </View>
    </View>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailLabelWrap}>
        {icon}
        <Text style={styles.detailLabel}>{label}</Text>
      </View>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  emptyText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
  bookingCard: {
    borderRadius: borderRadius.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 2,
  },
  bookingLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  bookingName: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.md,
    color: colors.onSurface,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metaText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  statusLine: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  price: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
    color: colors.onSurface,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  detailLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    width: 130,
  },
  detailLabel: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  detailValue: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
});
