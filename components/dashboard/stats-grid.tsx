import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Calendar, Users, Armchair, Clock } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { gridColumns } from '../../lib/layout';
import { Skeleton } from '../ui/states';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { lineCount } from './quick-actions';

interface Stat {
  key: string;
  label: string;
  value: number | undefined;
  sub?: string;
  icon: LucideIcon;
  color: string;
}

interface StatsGridProps {
  reservations?: number;
  covers?: number;
  freeTables?: number;
  totalTables?: number;
  /** False for a device that may not see the tables: the card is left out. */
  showTables?: boolean;
  pending?: number;
  /** First load is running: draw placeholders instead of numbers. */
  loading?: boolean;
  /** First load failed: there are no numbers. */
  unavailable?: boolean;
}

const GAP = spacing.sm + 4;

export function StatsGrid({
  reservations,
  covers,
  freeTables,
  totalTables,
  showTables = true,
  pending,
  loading,
  unavailable,
}: StatsGridProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  // Card widths are computed from the measured row. Percentage widths were
  // not resolved again after a rotation, so the cards kept the width of the
  // previous orientation.
  const [width, setWidth] = useState(0);
  const { itemWidth } = gridColumns(width, 150, GAP, 4);

  const all: (Stat | null)[] = [
    {
      key: 'reservations',
      label: 'Reservierungen',
      value: reservations,
      sub: 'heute aktiv',
      icon: Calendar,
      color: colors.statusConfirmed,
    },
    {
      key: 'covers',
      label: 'Gäste',
      value: covers,
      sub: 'heute erwartet',
      icon: Users,
      color: colors.tertiary,
    },
    showTables
      ? {
          key: 'free-tables',
          label: 'Freie Tische',
          value: freeTables,
          sub: totalTables != null && !loading && !unavailable ? `von ${totalTables}` : undefined,
          icon: Armchair,
          color: colors.statusSeated,
        }
      : null,
    {
      key: 'pending',
      label: 'Offene Anfragen',
      value: pending,
      sub: 'warten auf Bestätigung',
      icon: Clock,
      color: colors.statusPending,
    },
  ];
  const stats = all.filter((x): x is Stat => x !== null);

  return (
    <View
      style={styles.grid}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w !== width) setWidth(w);
      }}
    >
      {width > 0 &&
        stats.map(({ key, label, value, sub, icon: Icon, color }) => (
          <View
            key={key}
            style={[styles.card, { width: itemWidth }]}
            accessible
            accessibilityLabel={
              loading
                ? `${label}: wird geladen`
                : unavailable
                  ? `${label}: nicht verfügbar`
                  : `${label}: ${value ?? 0}${sub ? `, ${sub}` : ''}`
            }
            testID={`stat-${key}`}
          >
            <View style={styles.headerRow}>
              <Icon size={16} color={color} />
              <Text style={styles.label} numberOfLines={lineCount(label)} adjustsFontSizeToFit minimumFontScale={0.7}>
                {label}
              </Text>
            </View>
            {loading ? (
              <Skeleton width={56} height={28} style={{ marginVertical: 2 }} />
            ) : (
              <Text style={styles.value}>{unavailable ? '–' : (value ?? 0)}</Text>
            )}
            {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          </View>
        ))}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: GAP,
    },
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: spacing.md,
      gap: 4,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    label: {
      flex: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    value: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      color: colors.onSurface,
      letterSpacing: -0.5,
      lineHeight: 34,
    },
    sub: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.outline,
    },
  });
