import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserPlus, CalendarPlus, Search, QrCode } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { router } from 'expo-router';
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
  onWalkin?: () => void;
  onNewReservation?: () => void;
  onScanQr?: () => void;
  compact?: boolean;
}

export function QuickActions({
  onWalkin,
  onNewReservation,
  onScanQr,
  compact,
}: QuickActionsProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const actions: Action[] = [
    {
      key: 'walkin',
      label: 'Walk-in',
      spoken: 'Walk-in aufnehmen',
      icon: UserPlus,
      onPress: () => onWalkin?.(),
      tone: 'primary',
    },
    {
      key: 'reservation',
      label: 'Reservierung',
      spoken: 'Neue Reservierung',
      icon: CalendarPlus,
      onPress: () => onNewReservation?.(),
    },
    {
      key: 'guests',
      label: 'Gast suchen',
      icon: Search,
      onPress: () => router.push('/(admin)/guests'),
    },
    {
      key: 'scan',
      label: 'QR-Code scannen',
      spoken: 'QR-Code einer Reservierung oder Treuekarte scannen',
      icon: QrCode,
      onPress: () => onScanQr?.(),
    },
  ];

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
                onPress={onPress}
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
                  numberOfLines={2}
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
