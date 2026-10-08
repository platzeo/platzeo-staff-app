import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Users, Clock } from 'lucide-react-native';
import { tableLabel } from '../../lib/api';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface StatusRibbonProps {
  /**
   * `loading`: first load is running. `unavailable`: it failed and there is
   * nothing to show. Neither may look like "nobody is coming today".
   */
  state?: 'ready' | 'loading' | 'unavailable';
  /** Guests currently seated (sum of partySize where status='seated' for today). */
  seatedCovers: number;
  /** Total guests expected today (sum of partySize for active reservations). */
  expectedCovers: number;
  nextReservation?: {
    inMinutes: number;
    name: string;
    partySize: number;
    tableName?: string | null;
  } | null;
}

function inMinutesLabel(min: number) {
  if (min <= 0) return 'jetzt';
  if (min < 60) return `in ${min} Min.`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `in ${h} Std. ${m} Min.` : `in ${h} Std.`;
}

export function StatusRibbon({
  state = 'ready',
  seatedCovers,
  expectedCovers,
  nextReservation,
}: StatusRibbonProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const pct =
    expectedCovers > 0 ? Math.min(1, seatedCovers / expectedCovers) : 0;
  const remaining = Math.max(0, expectedCovers - seatedCovers);
  const ready = state === 'ready';

  return (
    <LinearGradient
      colors={[colors.primary, colors.primaryContainer]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID="guests-in-house"
    >
      <View style={styles.topRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.label}>Gäste im Haus</Text>
          {ready ? (
            <>
              <View
                style={styles.valueRow}
                accessible
                accessibilityLabel={`${seatedCovers} von ${expectedCovers} erwarteten Gästen sind da`}
              >
                <Users size={18} color={colors.onPrimaryMuted} />
                <Text style={styles.bigValue}>
                  {seatedCovers}
                  <Text style={styles.bigValueSep}> / </Text>
                  <Text style={styles.bigValueDim}>{expectedCovers}</Text>
                </Text>
              </View>
              <Text style={styles.subline}>
                {expectedCovers === 0
                  ? 'Heute keine Reservierungen'
                  : remaining > 0
                    ? `Noch ${remaining} ${remaining === 1 ? 'Person' : 'Personen'} erwartet`
                    : 'Alle erwarteten Gäste sind da'}
              </Text>
            </>
          ) : state === 'loading' ? (
            <View accessible accessibilityLabel="Wird geladen" testID="loading" style={{ gap: 10 }}>
              <View style={[styles.placeholder, { width: 120, height: 34 }]} />
              <View style={[styles.placeholder, { width: 180, height: 12 }]} />
            </View>
          ) : (
            <>
              <View style={styles.valueRow}>
                <Users size={18} color={colors.onPrimaryMuted} />
                <Text style={styles.bigValue}>–</Text>
              </View>
              <Text style={styles.subline}>Die Zahlen konnten nicht geladen werden</Text>
            </>
          )}
        </View>
        {ready && expectedCovers > 0 ? (
          <Text style={styles.pctText}>{Math.round(pct * 100)} %</Text>
        ) : null}
      </View>

      {/* Progress bar */}
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${(ready ? pct : 0) * 100}%` }]} />
      </View>

      {/* Next reservation */}
      <View style={styles.nextRow}>
        <Clock size={14} color={colors.onPrimaryMuted} />
        {!ready ? (
          state === 'loading' ? (
            <View style={[styles.placeholder, { width: 200, height: 12 }]} />
          ) : (
            <Text style={styles.nextText}>Nächste Reservierung unbekannt</Text>
          )
        ) : nextReservation ? (
          <Text style={styles.nextText} numberOfLines={2}>
            <Text style={styles.nextBold}>{inMinutesLabel(nextReservation.inMinutes)}</Text>
            {'  ·  '}
            {nextReservation.name}
            {'  ·  '}
            {nextReservation.partySize} Pers.
            {nextReservation.tableName ? `  ·  ${tableLabel(nextReservation.tableName)}` : ''}
          </Text>
        ) : (
          <Text style={styles.nextText}>Keine anstehende Reservierung</Text>
        )}
      </View>
    </LinearGradient>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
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
      gap: spacing.sm,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onPrimaryMuted,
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
      color: colors.onPrimary,
      letterSpacing: -0.5,
    },
    bigValueSep: {
      color: colors.onPrimaryMuted,
      fontFamily: fonts.display,
    },
    bigValueDim: {
      color: colors.onPrimaryMuted,
      fontFamily: fonts.displayMedium,
    },
    subline: {
      marginTop: 6,
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onPrimaryMuted,
    },
    pctText: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.md,
      color: colors.onPrimary,
    },
    placeholder: {
      borderRadius: 6,
      backgroundColor: colors.onPrimaryFaint,
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.onPrimaryFaint,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: colors.onPrimary,
      borderRadius: 3,
    },
    nextRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs + 2,
      minHeight: 18,
    },
    nextText: {
      flex: 1,
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onPrimaryMuted,
    },
    nextBold: {
      fontFamily: fonts.sansSemibold,
      color: colors.onPrimary,
    },
  });
