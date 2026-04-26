import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UtensilsCrossed } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';
import { tableLabel, type UpcomingReservation } from '../../lib/api';

interface UpcomingListProps {
  items: UpcomingReservation[];
  loading?: boolean;
  emptyText?: string;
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

function fmtShortDate(date: string) {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: 'short' });
}

function isLate(date: string, time: string, status: string): boolean {
  if (status === 'seated' || status === 'completed' || status === 'cancelled' || status === 'no_show') {
    return false;
  }
  const dt = new Date(`${date}T${(time || '00:00').substring(0, 5)}:00`);
  if (Number.isNaN(dt.getTime())) return false;
  return dt.getTime() < Date.now();
}

function shouldShowDate(date: string, time: string): boolean {
  const dt = new Date(`${date}T${(time || '00:00').substring(0, 5)}:00`);
  if (Number.isNaN(dt.getTime())) return false;
  const now = new Date();
  const diffHours = (dt.getTime() - now.getTime()) / 3_600_000;
  if (diffHours < 12) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const resDay = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  return resDay.getTime() !== today.getTime() && resDay.getTime() !== tomorrow.getTime();
}

export function UpcomingList({ items, loading, emptyText, onPressItem }: UpcomingListProps) {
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
        <Text style={styles.emptyText}>{emptyText ?? 'Keine anstehenden Reservierungen'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {items.map((r) => {
        const accent = statusColor[r.status] ?? colors.statusCompleted;
        const late = isLate(r.date, r.time, r.status);
        const name = r.guest
          ? `${r.guest.firstName ?? ''} ${r.guest.lastName ?? ''}`.trim() || '-'
          : 'Gast unbekannt';
        return (
          <Pressable
            key={r.id}
            onPress={onPressItem ? () => onPressItem(r.id) : undefined}
            style={({ pressed }) => [
              styles.item,
              late && styles.itemLate,
              pressed && { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <View style={[styles.accent, { backgroundColor: accent }]} />
            <View style={styles.time}>
              {shouldShowDate(r.date, r.time) ? (
                <Text style={styles.dateText}>{fmtShortDate(r.date)}</Text>
              ) : null}
              <Text style={styles.timeText}>{fmtTime(r.time)}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{name}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {r.partySize} Pers.
                {r.table ? `  ·  ${tableLabel(r.table.name)}` : '  ·  Kein Tisch'}
              </Text>
            </View>
            <View style={{ gap: 4, alignItems: 'flex-end' }}>
              <View style={[styles.statusPill, { backgroundColor: accent + '15' }]}>
                <Text style={[styles.statusText, { color: accent }]}>
                  {statusLabel(r.status)}
                </Text>
              </View>
              {late ? (
                <View style={styles.latePill}>
                  <Text style={styles.lateText}>VERSPÄTET</Text>
                </View>
              ) : null}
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
  dateText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 2,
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
  itemLate: {
    borderLeftWidth: 0,
    backgroundColor: colors.errorContainer,
  },
  latePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    backgroundColor: colors.error,
  },
  lateText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: '#fff',
    letterSpacing: 0.4,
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
