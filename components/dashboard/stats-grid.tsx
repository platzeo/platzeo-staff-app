import { StyleSheet, Text, View } from 'react-native';
import { Calendar, Users, Armchair, Clock } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

interface Stat {
  key: string;
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  color: string;
}

interface StatsGridProps {
  reservations?: number;
  covers?: number;
  freeTables?: number;
  totalTables?: number;
  pending?: number;
  loading?: boolean;
}

export function StatsGrid({
  reservations,
  covers,
  freeTables,
  totalTables,
  pending,
  loading,
}: StatsGridProps) {
  const fmt = (v?: number) => (loading ? '–' : v?.toString() ?? '0');

  const stats: Stat[] = [
    {
      key: 'reservations',
      label: 'Reservierungen',
      value: fmt(reservations),
      sub: 'heute aktiv',
      icon: Calendar,
      color: colors.primary,
    },
    {
      key: 'covers',
      label: 'Gäste',
      value: fmt(covers),
      sub: 'erwartet',
      icon: Users,
      color: colors.tertiary,
    },
    {
      key: 'free-tables',
      label: 'Freie Tische',
      value: fmt(freeTables),
      sub: totalTables != null ? `von ${totalTables} gesamt` : undefined,
      icon: Armchair,
      color: colors.statusConfirmed,
    },
    {
      key: 'pending',
      label: 'Offene Anfragen',
      value: fmt(pending),
      sub: 'warten auf Bestätigung',
      icon: Clock,
      color: colors.statusPending,
    },
  ];

  return (
    <View style={styles.grid}>
      {stats.map(({ key, label, value, sub, icon: Icon, color }) => (
        <View key={key} style={styles.card}>
          <View style={styles.headerRow}>
            <View style={[styles.iconWrap, { backgroundColor: color + '15' }]}>
              <Icon size={14} color={color} />
            </View>
            <View style={[styles.accent, { backgroundColor: color }]} />
          </View>
          <Text style={styles.value}>{value}</Text>
          <Text style={styles.label}>{label.toUpperCase()}</Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 4,
  },
  card: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: 4,
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accent: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    opacity: 0.18,
  },
  value: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    color: colors.onSurface,
    letterSpacing: -0.5,
    lineHeight: 32,
  },
  label: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.6,
    marginTop: 2,
  },
  sub: {
    fontFamily: fonts.sans,
    fontSize: fontSize.tiny,
    color: colors.outline,
  },
});
