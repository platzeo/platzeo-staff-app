import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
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
import { roleLabel } from '../../lib/auth';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface Row {
  key: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  onPress: () => void;
}

export default function MoreScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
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
    {
      key: 'relogin',
      label: 'Mit anderem QR-Code anmelden',
      hint: 'Meldet dieses Gerät für eine andere Person an.',
      icon: QrCode,
      onPress: () => router.push('/scan'),
    },
  ];

  const handleLogout = () => {
    Alert.alert(
      'Abmelden?',
      'Für die nächste Anmeldung brauchen Sie einen neuen QR-Code aus dem Dashboard.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Abmelden',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/login');
          },
        },
      ],
    );
  };

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '?';

  return (
    <Screen>
      <ScreenHeader
        title="Menü"
        subtitle={restaurant?.name}
        showBack
        backFallback="/(admin)/dashboard"
        showAvatar={false}
      />

      <ScreenScroll testID="menu-scroll" contentStyle={{ gap: spacing.lg }}>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText} allowFontScaling={false}>
              {initials}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>
              {user ? `${user.firstName} ${user.lastName}` : '–'}
            </Text>
            <Text style={styles.profileRole} testID="menu-role">
              {roleLabel(user)}
            </Text>
            {user?.email ? <Text style={styles.profileEmail}>{user.email}</Text> : null}
          </View>
        </View>

        <View style={styles.rows}>
          {rows.map(({ key, label, hint, icon: Icon, onPress }) => (
            <Pressable
              key={key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={hint}
              testID={`menu-${key}`}
              style={({ pressed }) => [
                styles.row,
                pressed && { backgroundColor: colors.surfaceContainerLow },
              ]}
            >
              <Icon size={20} color={colors.onSurfaceVariant} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowLabel}>{label}</Text>
                {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
              </View>
              <ChevronRight size={18} color={colors.outline} />
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={handleLogout}
          accessibilityRole="button"
          testID="menu-logout"
          style={({ pressed }) => [styles.logout, pressed && { opacity: 0.8 }]}
        >
          <LogOut size={20} color={colors.error} />
          <Text style={styles.logoutText}>Abmelden</Text>
        </Pressable>
      </ScreenScroll>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    profile: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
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
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.lg,
      color: colors.onPrimary,
    },
    profileName: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.lg,
      color: colors.onSurface,
    },
    profileRole: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.accent,
      marginTop: 1,
    },
    profileEmail: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    rows: {
      gap: spacing.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 56,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
    },
    rowLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    rowHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    logout: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 56,
      paddingHorizontal: spacing.md,
    },
    logoutText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.md,
      color: colors.error,
    },
  });
