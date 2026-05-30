import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  Users,
  Settings,
  LogOut,
  QrCode,
  Shield,
  Gamepad2,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useAuth } from '../../lib/auth-context';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

interface Row {
  key: string;
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  tone?: 'default' | 'danger';
}

export default function MoreScreen() {
  const { user, restaurant, logout } = useAuth();

  const rows: Row[] = [
    {
      key: 'guests',
      label: 'Gäste',
      icon: Users,
      onPress: () => router.push('/(admin)/guests'),
    },
    {
      key: 'activities',
      label: 'Aktivitäten',
      icon: Gamepad2,
      onPress: () => router.push('/(admin)/activities'),
    },
    {
      key: 'scan',
      label: 'QR-Code scannen',
      icon: QrCode,
      onPress: () => router.push('/scan'),
    },
    {
      key: 'settings',
      label: 'Einstellungen',
      icon: Settings,
      onPress: () => router.push('/(admin)/settings'),
    },
    {
      key: 'privacy',
      label: 'Datenschutz',
      icon: Shield,
      onPress: () => router.push('/(admin)/privacy'),
    },
  ];

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '?';
  const roleName = user?.role?.replace(/_/g, ' ') ?? '';

  return (
    <View style={styles.root}>
      <ScreenHeader title="Menü" subtitle={restaurant?.name} showAvatar={false} />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Back */}
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
        >
          <ChevronLeft size={18} color={colors.onSurfaceVariant} />
          <Text style={styles.backText}>Zurück</Text>
        </Pressable>

        {/* Profile card */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>
              {user ? `${user.firstName} ${user.lastName}` : '-'}
            </Text>
            <Text style={styles.profileRole}>{roleName}</Text>
            {user?.email ? <Text style={styles.profileEmail}>{user.email}</Text> : null}
          </View>
        </View>

        {/* Rows */}
        <View style={styles.rows}>
          {rows.map(({ key, label, icon: Icon, onPress }) => (
            <Pressable
              key={key}
              onPress={onPress}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceContainerLow }]}
            >
              <View style={styles.rowIcon}>
                <Icon size={18} color={colors.onSurfaceVariant} />
              </View>
              <Text style={styles.rowLabel}>{label}</Text>
              <ChevronRight size={16} color={colors.outline} />
            </Pressable>
          ))}
        </View>

        {/* Logout */}
        <Pressable
          onPress={handleLogout}
          style={({ pressed }) => [styles.logout, pressed && { opacity: 0.85 }]}
        >
          <LogOut size={18} color={colors.error} />
          <Text style={styles.logoutText}>Abmelden</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 6,
    paddingRight: spacing.sm,
  },
  backText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.lg,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.lg,
    color: '#fff',
  },
  profileName: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.md,
    color: colors.onSurface,
  },
  profileRole: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  profileEmail: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.outline,
    marginTop: 2,
  },
  rows: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.errorContainer,
    borderRadius: borderRadius.sm,
    paddingVertical: 14,
  },
  logoutText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.error,
  },
});
