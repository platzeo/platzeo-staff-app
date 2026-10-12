import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserPlus, CalendarPlus, Search, QrCode } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { haptics } from '../../lib/haptics';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface Action {
  key: string;
  label: string;
  /** Spoken name, when the visible label is too short to explain itself. */
  spoken?: string;
  icon: LucideIcon;
  onPress: () => void;
  tone?: 'primary' | 'neutral';
}

interface QuickActionsProps {
  /** An action without a handler is not offered (missing permission). */
  onWalkin?: () => void;
  onNewReservation?: () => void;
  onFindGuest?: () => void;
  onScanQr?: () => void;
  compact?: boolean;
}

/** True when at least one quick action would be shown. */
export function hasQuickActions(p: QuickActionsProps): boolean {
  return !!(p.onWalkin || p.onNewReservation || p.onFindGuest || p.onScanQr);
}

export function QuickActions({
  onWalkin,
  onNewReservation,
  onFindGuest,
  onScanQr,
  compact,
}: QuickActionsProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const all: (Action | null)[] = [
    onWalkin
      ? {
          key: 'walkin',
          label: 'Walk-in',
          spoken: 'Walk-in aufnehmen',
          icon: UserPlus,
          onPress: onWalkin,
          tone: 'primary',
        }
      : null,
    onNewReservation
      ? {
          key: 'reservation',
          label: 'Reservierung',
          spoken: 'Neue Reservierung',
          icon: CalendarPlus,
          onPress: onNewReservation,
        }
      : null,
    onFindGuest
      ? {
          key: 'guests',
          label: 'Gast suchen',
          icon: Search,
          onPress: onFindGuest,
        }
      : null,
    onScanQr
      ? {
          key: 'scan',
          label: 'QR-Code scannen',
          spoken: 'QR-Code einer Reservierung oder Treuekarte scannen',
          icon: QrCode,
          onPress: onScanQr,
        }
      : null,
  ];
  const actions = all.filter((a): a is Action => a !== null);

  const rows: Action[][] = [];
  for (let i = 0; i < actions.length; i += 2) {
    rows.push(actions.slice(i, i + 2));
  }

  return (
    <View style={styles.grid}>
      {rows.map((row, idx) => (
        <View key={idx} style={styles.row}>
          {row.map(({ key, label, spoken, icon: Icon, onPress, tone }) => {
            const primary = tone === 'primary';
            return (
              <Pressable
                key={key}
                onPress={() => {
                  haptics.tap();
                  onPress();
                }}
                accessibilityRole="button"
                accessibilityLabel={spoken ?? label}
                testID={`quick-${key}`}
                style={({ pressed }) => [
                  styles.tile,
                  compact && styles.tileCompact,
                  primary && styles.tilePrimary,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Icon size={22} color={primary ? colors.onPrimary : colors.accent} />
                <Text
                  style={[styles.label, primary && { color: colors.onPrimary }]}
                  // One line per word at most, and smaller type rather than a
                  // word cut in two ("Reservie / rung", S2VT-04).
                  numberOfLines={lineCount(label)}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A label of one word stays on one line; longer ones may take two. */
export function lineCount(label: string): number {
  return Math.min(2, label.trim().split(/\s+/).length);
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    grid: {
      gap: spacing.sm + 4,
    },
    row: {
      flexDirection: 'row',
      gap: spacing.sm + 4,
    },
    tile: {
      flex: 1,
      minHeight: 84,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: spacing.md,
      gap: spacing.sm,
      justifyContent: 'center',
    },
    tileCompact: {
      minHeight: 68,
      padding: spacing.sm + 4,
    },
    tilePrimary: {
      backgroundColor: colors.primary,
    },
    label: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
  });
