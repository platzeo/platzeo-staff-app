import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserPlus, CalendarPlus, Search, QrCode } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { router } from 'expo-router';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

interface Action {
  key: string;
  label: string;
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
  const actions: Action[] = [
    {
      key: 'walkin',
      label: 'Walk-in',
      icon: UserPlus,
      onPress: () => onWalkin?.(),
      tone: 'primary',
    },
    {
      key: 'reservation',
      label: 'Reservierung',
      icon: CalendarPlus,
      onPress: () => onNewReservation?.(),
    },
    {
      key: 'search',
      label: 'Gast suchen',
      icon: Search,
      onPress: () => router.push('/(admin)/guests'),
    },
    {
      key: 'qr',
      label: 'QR scannen',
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
          {row.map(({ key, label, icon: Icon, onPress, tone }) => (
            <Pressable
              key={key}
              onPress={onPress}
              style={({ pressed }) => [
                styles.tile,
                compact && styles.tileCompact,
                tone === 'primary' && styles.tilePrimary,
                pressed && { opacity: 0.85 },
              ]}
            >
              <View
                style={[
                  styles.iconWrap,
                  tone === 'primary' && {
                    backgroundColor: 'rgba(255,255,255,0.15)',
                  },
                ]}
              >
                <Icon
                  size={20}
                  color={tone === 'primary' ? '#fff' : colors.primary}
                />
              </View>
              <Text
                style={[styles.label, tone === 'primary' && { color: '#fff' }]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: spacing.sm + 4,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm + 4,
  },
  tile: {
    flex: 1,
    minHeight: 88,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
    justifyContent: 'center',
  },
  tileCompact: {
    minHeight: 72,
    padding: spacing.sm + 2,
  },
  tilePrimary: {
    backgroundColor: colors.primary,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
});
