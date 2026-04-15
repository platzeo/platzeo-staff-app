import { StyleSheet, Text, View } from 'react-native';
import { Calendar, Clock, CheckCircle2, Users } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

interface Stat {
  key: string;
  label: string;
  value: string | number;
  icon: LucideIcon;
  color: string;
}

interface StatsGridProps {
  total?: number;
  pending?: number;
  confirmed?: number;
  totalCovers?: number;
  loading?: boolean;
}

export function StatsGrid({ total, pending, confirmed, totalCovers, loading }: StatsGridProps) {
  const fmt = (v?: number) => (loading ? '—' : v?.toString() ?? '0');
  const stats: Stat[] = [
    { key: 'today', label: 'Heute', value: fmt(total), icon: Calendar, color: colors.primary },
    { key: 'pending', label: 'Ausstehend', value: fmt(pending), icon: Clock, color: colors.statusPending },
    { key: 'confirmed', label: 'Bestätigt', value: fmt(confirmed), icon: CheckCircle2, color: colors.statusConfirmed },
    { key: 'covers', label: 'Gäste', value: fmt(totalCovers), icon: Users, color: colors.tertiary },
  ];

  return (
    <View style={styles.grid}>
      {stats.map(({ key, label, value, icon: Icon, color }) => (
        <View key={key} style={styles.card}>
          <View style={[styles.iconWrap, { backgroundColor: color + '15' }]}>
            <Icon size={16} color={color} />
          </View>
          <Text style={styles.value}>{value}</Text>
          <Text style={styles.label}>{label}</Text>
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
    gap: 6,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontFamily: fonts.displayBold,
    fontSize: fontSize.xxl,
    color: colors.onSurface,
  },
  label: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
});
