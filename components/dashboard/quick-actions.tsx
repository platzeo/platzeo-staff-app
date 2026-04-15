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
}

export function QuickActions({
  onWalkin,
  onNewReservation,
  onScanQr,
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

  return (
    <View style={styles.grid}>
      {actions.map(({ key, label, icon: Icon, onPress, tone }) => (
        <Pressable
          key={key}
          onPress={onPress}
          style={({ pressed }) => [
            styles.tile,
            tone === 'primary' && styles.tilePrimary,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View
            style={[
              styles.iconWrap,
              tone === 'primary' && { backgroundColor: 'rgba(255,255,255,0.15)' },
            ]}
          >
            <Icon
              size={20}
              color={tone === 'primary' ? '#fff' : colors.primary}
            />
          </View>
          <Text style={[styles.label, tone === 'primary' && { color: '#fff' }]}>
            {label}
          </Text>
        </Pressable>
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
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 88,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
    justifyContent: 'center',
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
