import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  ChevronRight,
  ClipboardList,
  Users,
  Settings,
  LogOut,
  QrCode,
  Shield,
  Ticket,
  Gamepad2,
  User as UserIcon,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useAuth } from '../../lib/auth-context';
import { roleLabel } from '../../lib/auth';
import { formatDateTime } from '../../lib/dates';
import { useLayout } from '../../lib/layout';
import { describePermissions, PERMISSION } from '../../lib/permissions';
import { useVouchersShown } from '../../lib/use-vouchers';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { Sheet } from '../../components/ui/sheet';
import { TwoPane } from '../../components/ui/two-pane';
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
  const { twoPane } = useLayout();
  const { user, restaurant, device, expiresAt, permissions, can, logout } = useAuth();

  const vouchersShown = useVouchersShown();

  // Rows the device may not use are left out.
  const rows: Row[] = [
    ...(can(PERMISSION.guestsRead)
      ? [
          {
            key: 'guests',
            label: 'Gäste',
            icon: Users,
            onPress: () => router.push('/(admin)/guests'),
          },
        ]
      : []),
    ...(can(PERMISSION.resourceBookingsRead) || can(PERMISSION.resourcesRead)
      ? [
          {
            key: 'activities',
            label: 'Aktivitäten',
            icon: Gamepad2,
            onPress: () => router.push('/(admin)/activities'),
          },
        ]
      : []),
    ...(vouchersShown
      ? [
          {
            key: 'voucher',
            label: 'Gutschein einlösen',
            icon: Ticket,
            onPress: () => router.push('/guest-checkin'),
          },
        ]
      : []),
    ...(can(PERMISSION.reservationsRead)
      ? [
          {
            key: 'handover',
            label: 'Schichtübergabe',
            hint: 'Was heute war und was noch offen ist.',
            icon: ClipboardList,
            onPress: () => router.push('/(admin)/handover'),
          },
        ]
      : []),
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
      'Für die nächste Anmeldung brauchen Sie einen neuen QR-Code aus Platzeo im Browser.',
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

  const facts: { label: string; value: string }[] = [
    { label: 'Rolle', value: roleLabel(user) || '–' },
    { label: 'Restaurant', value: restaurant?.name ?? '–' },
    { label: 'Gerät', value: device?.name ?? '–' },
    { label: 'Angemeldet bis', value: expiresAt ? `${formatDateTime(expiresAt)} Uhr` : '–' },
  ];

  return (
    <Screen>
      <ScreenHeader
        title="Menü"
        subtitle={restaurant?.name}
        showBack
        backFallback="/(admin)/dashboard"
        showAvatar={false}
      />

      <TwoPane
        placeholder={{ icon: UserIcon, title: 'Menü' }}
        detail={
          // Next to the menu a tablet shows who is logged in on this device
          // and what the device may do. A phone has this in Einstellungen.
          twoPane ? (
            <Sheet
              visible
              persistent
              onClose={() => {}}
              testID="account-pane"
              title={user ? `${user.firstName} ${user.lastName}` : 'Dieses Gerät'}
              subtitle={user?.email}
            >
              <View style={styles.card}>
                {facts.map((f) => (
                  <Fact key={f.label} label={f.label} value={f.value} />
                ))}
              </View>
              <Text style={styles.paneHeading} accessibilityRole="header">
                Was dieses Gerät darf
              </Text>
              <View style={styles.card}>
                {describePermissions(permissions).map((p) => (
                  <Fact key={p.label} label={p.label} value={p.value} />
                ))}
              </View>
              <Text style={styles.rowHint}>
                Die Rechte legt Ihre Restaurantleitung in Platzeo im Browser fest. Mehr zu diesem Gerät steht in den
                Einstellungen.
              </Text>
            </Sheet>
          ) : null
        }
      >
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
              {user?.email && !twoPane ? <Text style={styles.profileEmail}>{user.email}</Text> : null}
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
      </TwoPane>
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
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
      lineHeight: 18,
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
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: spacing.md,
      gap: spacing.sm + 4,
    },
    paneHeading: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    fact: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      columnGap: spacing.md,
      rowGap: 2,
    },
    factLabel: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    factValue: {
      flexShrink: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
      textAlign: 'right',
    },
  });
