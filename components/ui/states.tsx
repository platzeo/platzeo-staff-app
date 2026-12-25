import { ReactNode, useEffect, useRef } from 'react';
import { Animated, DimensionValue, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { CloudOff, Lock, RefreshCw, TriangleAlert } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Button } from './button';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

/**
 * The four things a screen can show instead of its content: loading
 * (skeletons), nothing there (EmptyState), could not load (ErrorState, with
 * a different text when the server could not be reached).
 */

// ── Skeletons ──────────────────────────────────────────────────────

/** A grey block that stands in for text or a number while it loads. */
export function Skeleton({
  width = '100%',
  height = 14,
  radius = 6,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        { width, height, borderRadius: radius, backgroundColor: colors.surfaceContainerHigh, opacity: pulse },
        style,
      ]}
    />
  );
}

/** Placeholder rows shaped like the reservation and guest lists. */
export function SkeletonRows({ count = 4 }: { count?: number }) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={styles.rows}
      accessible
      accessibilityLabel="Wird geladen"
      accessibilityRole="progressbar"
      testID="loading"
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton width={44} height={18} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width={i % 2 ? '55%' : '70%'} height={14} />
            <Skeleton width={i % 2 ? '40%' : '30%'} height={11} />
          </View>
          <Skeleton width={56} height={12} />
        </View>
      ))}
    </View>
  );
}

/** Placeholder cards for grids (tables, activities). */
export function SkeletonCards({ count = 6, minWidth = 150 }: { count?: number; minWidth?: number }) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={styles.cards}
      accessible
      accessibilityLabel="Wird geladen"
      accessibilityRole="progressbar"
      testID="loading"
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.card, { minWidth }]}>
          <Skeleton width="50%" height={16} />
          <Skeleton width="70%" height={11} />
          <Skeleton width="35%" height={11} />
        </View>
      ))}
    </View>
  );
}

// ── Empty and error ────────────────────────────────────────────────

interface StateProps {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
  /** Draw without the surface behind it (inside a sheet or a card). */
  plain?: boolean;
  testID?: string;
}

export function EmptyState({ icon: Icon, title, hint, action, plain, testID = 'empty-state' }: StateProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.state, plain && styles.statePlain]} testID={testID}>
      {Icon ? <Icon size={28} color={colors.outline} /> : null}
      <Text style={styles.stateTitle}>{title}</Text>
      {hint ? <Text style={styles.stateHint}>{hint}</Text> : null}
      {action ? <View style={styles.stateAction}>{action}</View> : null}
    </View>
  );
}

/**
 * A screen this device may not use. The tabs and menu rows that lead to it
 * are hidden, so this only shows when the rights changed while the screen
 * was open, or after a deep link.
 */
export function NoAccessState({ what }: { what: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.noAccess}>
      <EmptyState
        icon={Lock}
        title={`Dieses Gerät darf ${what} nicht ansehen`}
        hint="Ihre Restaurantleitung kann das in Platzeo im Browser unter „Team-App“ ändern."
        testID="no-access"
      />
    </View>
  );
}

export function ErrorState({
  message,
  offline,
  onRetry,
  plain,
}: {
  message: string;
  /** The server could not be reached at all. */
  offline?: boolean;
  onRetry?: () => void;
  plain?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const Icon = offline ? CloudOff : TriangleAlert;
  return (
    <View
      style={[styles.state, plain && styles.statePlain]}
      testID={offline ? 'offline-state' : 'error-state'}
      accessibilityRole="alert"
    >
      <Icon size={28} color={offline ? colors.outline : colors.error} />
      <Text style={styles.stateTitle}>
        {offline ? 'Keine Verbindung zum Server' : 'Die Daten konnten nicht geladen werden'}
      </Text>
      <Text style={styles.stateHint}>
        {offline ? 'Bitte prüfen Sie das WLAN. Die App versucht es von selbst weiter.' : message}
      </Text>
      {onRetry ? (
        <View style={styles.stateAction}>
          <Button
            variant="secondary"
            onPress={onRetry}
            leftIcon={<RefreshCw size={16} color={colors.onSurface} />}
            testID="retry"
          >
            Erneut versuchen
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    rows: {
      gap: spacing.sm + 4,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    cards: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm + 4,
    },
    card: {
      flexGrow: 1,
      flexBasis: 0,
      gap: 10,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: spacing.md,
    },
    state: {
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xl,
    },
    statePlain: {
      backgroundColor: 'transparent',
      paddingVertical: spacing.lg,
    },
    stateTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
      textAlign: 'center',
    },
    stateHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      maxWidth: 420,
    },
    stateAction: {
      marginTop: spacing.sm,
    },
    noAccess: {
      padding: spacing.lg,
    },
  });
