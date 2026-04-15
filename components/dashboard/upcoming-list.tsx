import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UtensilsCrossed } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';
import type { UpcomingReservation } from '../../lib/api';

interface UpcomingListProps {
  items: UpcomingReservation[];
  loading?: boolean;
  onPressItem?: (id: string) => void;
}

const statusColor: Record<string, string> = {
  confirmed: colors.statusConfirmed,
  pending: colors.statusPending,
  seated: colors.statusSeated,
  cancelled: colors.statusCancelled,
  no_show: colors.statusNoShow,
  completed: colors.statusCompleted,
};

function fmtTime(time: string) {
  return time?.substring(0, 5) ?? '';
}

export function UpcomingList({ items, loading, onPressItem }: UpcomingListProps) {
  if (loading) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Wird geladen…</Text>
      </View>
    );
  }

  if (!items.length) {
    return (
      <View style={styles.empty}>
        <UtensilsCrossed size={28} color={colors.outlineVariant} />
        <Text style={styles.emptyText}>Keine anstehenden Reservierungen</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {items.map((r) => {
        const accent = statusColor[r.status] ?? colors.statusCompleted;
        const name = r.guest
          ? `${r.guest.firstName ?? ''} ${r.guest.lastName ?? ''}`.trim() || '—'
          : 'Gast unbekannt';
        return (
          <Pressable
            key={r.id}
            onPress={onPressItem ? () => onPressItem(r.id) : undefined}
            style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.surfaceContainerLow }]}
          >
            <View style={[styles.accent, { backgroundColor: accent }]} />
            <View style={styles.time}>
              <Text style={styles.timeText}>{fmtTime(r.time)}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{name}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {r.partySize} Pers.
                {r.table ? `  ·  Tisch ${r.table.name}` : '  ·  Kein Tisch'}
              </Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: accent + '15' }]}>
              <Text style={[styles.statusText, { color: accent }]}>
                {statusLabel(r.status)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function statusLabel(s: string) {
  switch (s) {
    case 'confirmed': return 'Bestätigt';
    case 'pending': return 'Offen';
    case 'seated': return 'Sitzt';
    case 'cancelled': return 'Abgesagt';
    case 'no_show': return 'No-Show';
    case 'completed': return 'Fertig';
    default: return s;
  }
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm + 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    backgroundColor: colors.surfaceContainerLowest,
    paddingRight: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  accent: {
    width: 4,
    alignSelf: 'stretch',
  },
  time: {
    minWidth: 48,
    alignItems: 'flex-start',
    paddingLeft: spacing.sm + 4,
  },
  timeText: {
    fontFamily: fonts.displayBold,
    fontSize: fontSize.md,
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  name: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  meta: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  statusText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  empty: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
});
