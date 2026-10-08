import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UtensilsCrossed } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { EmptyState, SkeletonRows } from '../ui/states';
import { borderRadius, fonts, fontSize, reservationStatusColor, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { guestName, statusLabel, tableLabel, type UpcomingReservation } from '../../lib/api';
import { formatDateRelative, formatTime, minutesUntil, todayISO } from '../../lib/dates';

interface UpcomingListProps {
  items: UpcomingReservation[];
  loading?: boolean;
  emptyText?: string;
  emptyHint?: string;
  emptyIcon?: LucideIcon;
  emptyAction?: ReactNode;
  /** Empty state without its own surface (inside a sheet). */
  plain?: boolean;
  onPressItem?: (id: string) => void;
}

const OPEN_STATUSES = new Set(['pending', 'confirmed']);

/** A guest who has not been seated although the time has passed. */
function isLate(r: UpcomingReservation): boolean {
  return OPEN_STATUSES.has(r.status) && minutesUntil(r.date, r.time) < 0;
}

/**
 * Reservation rows. Status is shown the way DESIGN.md asks for: a 4 px
 * ribbon on the left in the status colour plus the status as plain text, no
 * pill.
 */
export function UpcomingList({
  items,
  loading,
  emptyText,
  emptyHint,
  emptyIcon = UtensilsCrossed,
  emptyAction,
  plain,
  onPressItem,
}: UpcomingListProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);

  if (loading) return <SkeletonRows count={4} />;

  if (!items.length) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyText ?? 'Keine anstehenden Reservierungen'}
        hint={emptyHint}
        action={emptyAction}
        plain={plain}
      />
    );
  }

  const today = todayISO();

  return (
    <View style={styles.list}>
      {items.map((r) => {
        const late = isLate(r);
        const accent = late ? colors.error : reservationStatusColor(colors, r.status);
        const name = guestName(r.guest, r.guest ? 'Ohne Namen' : 'Gast unbekannt');
        const where = r.table ? tableLabel(r.table.name) : 'Kein Tisch';
        const status = late ? 'Verspätet' : statusLabel(r.status);
        const otherDay = r.date !== today;
        return (
          <Pressable
            key={r.id}
            onPress={onPressItem ? () => onPressItem(r.id) : undefined}
            accessibilityRole="button"
            accessibilityLabel={`${otherDay ? `${formatDateRelative(r.date)}, ` : ''}${formatTime(
              r.time,
            )} Uhr, ${name}, ${r.partySize} Personen, ${where}, ${status}`}
            testID={`reservation-${r.id}`}
            style={({ pressed }) => [
              styles.item,
              pressed && { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <View style={[styles.ribbon, { backgroundColor: accent }]} />
            <View style={styles.time}>
              {otherDay ? <Text style={styles.dateText}>{formatDateRelative(r.date)}</Text> : null}
              <Text style={styles.timeText}>{formatTime(r.time)}</Text>
            </View>
            <View style={styles.main}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {r.partySize} Pers.{'  ·  '}
                {where}
              </Text>
            </View>
            <Text style={[styles.status, { color: accent }]} numberOfLines={1}>
              {status}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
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
      minHeight: 60,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    ribbon: {
      width: 4,
      alignSelf: 'stretch',
      marginVertical: -(spacing.sm + 4),
    },
    time: {
      minWidth: 52,
      alignItems: 'flex-start',
      paddingLeft: spacing.sm,
    },
    timeText: {
      fontFamily: fonts.displayBold,
      fontSize: fontSize.md,
      color: colors.onSurface,
      letterSpacing: -0.3,
    },
    dateText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    main: {
      flex: 1,
      minWidth: 0,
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
    status: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
      flexShrink: 0,
      maxWidth: '34%',
      textAlign: 'right',
    },
  });
