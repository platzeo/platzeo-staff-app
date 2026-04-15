import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Users, Clock } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

interface StatusRibbonProps {
  seated: number;
  capacity: number;
  nextReservation?: {
    inMinutes: number;
    name: string;
    partySize: number;
    tableName?: string | null;
  } | null;
}

export function StatusRibbon({ seated, capacity, nextReservation }: StatusRibbonProps) {
  const pct = capacity > 0 ? Math.min(1, seated / capacity) : 0;

  return (
    <LinearGradient
      colors={[colors.primary, colors.primaryContainer]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <View>
          <Text style={styles.label}>GÄSTE IM HAUS</Text>
          <View style={styles.valueRow}>
            <Users size={18} color="rgba(255,255,255,0.8)" />
            <Text style={styles.bigValue}>
              {seated}
              <Text style={styles.bigValueSep}> / </Text>
              <Text style={styles.bigValueDim}>{capacity}</Text>
            </Text>
          </View>
        </View>
        <View style={styles.pctBadge}>
          <Text style={styles.pctText}>{Math.round(pct * 100)}%</Text>
        </View>
      </View>

      {/* Progress bar */}
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${pct * 100}%` }]} />
      </View>

      {/* Next reservation */}
      <View style={styles.nextRow}>
        <Clock size={14} color="rgba(255,255,255,0.7)" />
        {nextReservation ? (
          <Text style={styles.nextText} numberOfLines={1}>
            <Text style={styles.nextBold}>in {nextReservation.inMinutes} Min</Text>
            {'  ·  '}
            {nextReservation.name}
            {'  ·  '}
            {nextReservation.partySize} Pers.
            {nextReservation.tableName
              ? `  ·  ${/^tisch/i.test(nextReservation.tableName) ? '' : 'Tisch '}${nextReservation.tableName}`
              : ''}
          </Text>
        ) : (
          <Text style={styles.nextText}>Keine anstehende Reservierung</Text>
        )}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: 'rgba(255,255,255,0.7)',
    letterSpacing: 1,
    marginBottom: 6,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bigValue: {
    fontFamily: fonts.displayBold,
    fontSize: 32,
    color: '#fff',
    letterSpacing: -0.5,
  },
  bigValueSep: {
    color: 'rgba(255,255,255,0.4)',
    fontFamily: fonts.display,
  },
  bigValueDim: {
    color: 'rgba(255,255,255,0.6)',
    fontFamily: fonts.displayMedium,
  },
  pctBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  pctText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
    color: '#fff',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#fff',
    borderRadius: 3,
  },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  nextText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: 'rgba(255,255,255,0.85)',
  },
  nextBold: {
    fontFamily: fonts.sansSemibold,
    color: '#fff',
  },
});
