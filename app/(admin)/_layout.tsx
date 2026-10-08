import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Armchair,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useAuth } from '../../lib/auth-context';
import { useLayout } from '../../lib/layout';
import { fonts, fontSize, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { SessionExpiryBanner, sessionExpiryVisible } from '../../components/session-expiry-banner';
import { OfflineBanner } from '../../components/ui/offline-banner';
import { useNetState } from '../../lib/net-status';

function TabIcon({ Icon, color, size }: { Icon: LucideIcon; color: string; size: number }) {
  return <Icon size={size} color={color} strokeWidth={2} />;
}

const TABS: { name: string; title: string; icon: LucideIcon; testID: string }[] = [
  { name: 'dashboard', title: 'Start', icon: LayoutDashboard, testID: 'tab-start' },
  { name: 'calendar', title: 'Kalender', icon: Calendar, testID: 'tab-kalender' },
  { name: 'reservations', title: 'Reservierungen', icon: CalendarDays, testID: 'tab-reservierungen' },
  { name: 'tables', title: 'Tische', icon: Armchair, testID: 'tab-tische' },
];

export default function AdminLayout() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { user, loading, expiresAt } = useAuth();
  const insets = useSafeAreaInsets();
  const netState = useNetState();
  const { sideTabs, fontScale, width } = useLayout();

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!user) return <Redirect href="/login" />;

  const bottomInset = Math.max(insets.bottom, 8);
  const barContentHeight = 56;
  // Four labels share the width of the bar, and "Reservierungen" at 11 px
  // just fits a quarter of a phone. So the labels follow the system font
  // size only where each tab is wide enough for it (tablets).
  const roomy = !sideTabs && width / 4 >= 130;
  const labelSize = roomy ? Math.round(fontSize.tiny * Math.min(fontScale, 1.3)) : fontSize.tiny;

  // A banner at the top takes over the status bar inset. Whatever is below
  // it (a second banner, the screen headers) must not add it again.
  const showExpiry = sessionExpiryVisible(expiresAt);
  const showOffline = netState !== 'online';
  const bannerShown = showExpiry || showOffline;
  const insetsBelow = bannerShown ? { ...insets, top: 0 } : insets;

  return (
    <View style={styles.root}>
      <SessionExpiryBanner />
      <OfflineBanner topInset={!showExpiry} />
      <SafeAreaInsetsContext.Provider value={insetsBelow}>
      <Tabs
        // Back returns to the screen you came from: from Gäste to the menu,
        // from the menu to the tab it was opened on, from the floor plan to
        // Tische. The default sent every Back press to the first tab.
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.surface },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.outline,
          tabBarAllowFontScaling: false,
          tabBarLabelStyle: {
            fontFamily: fonts.sansMedium,
            fontSize: labelSize,
            letterSpacing: 0.2,
          },
          // A phone on its side has no height to spare: the tabs move to
          // the left edge.
          tabBarPosition: sideTabs ? 'left' : 'bottom',
          tabBarVariant: sideTabs ? 'material' : 'uikit',
          tabBarLabelPosition: sideTabs ? 'below-icon' : undefined,
          tabBarStyle: sideTabs
            ? {
                backgroundColor: colors.surfaceBright,
                borderRightWidth: StyleSheet.hairlineWidth,
                borderRightColor: colors.outlineVariant,
                paddingLeft: insets.left,
                paddingTop: insets.top,
                minWidth: 88 + insets.left,
                elevation: 0,
              }
            : {
                backgroundColor: colors.surfaceBright,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.outlineVariant,
                height: barContentHeight + bottomInset,
                paddingTop: 8,
                paddingBottom: bottomInset,
                elevation: 0,
              },
          tabBarItemStyle: sideTabs ? { paddingVertical: 4 } : { gap: 2 },
        }}
      >
        {TABS.map(({ name, title, icon, testID }) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title,
              tabBarAccessibilityLabel: title,
              tabBarButtonTestID: testID,
              tabBarIcon: ({ color, size }) => <TabIcon Icon={icon} color={color} size={size - 2} />,
            }}
          />
        ))}
        {/* Secondary screens - hidden from tab bar, reachable via the menu */}
        <Tabs.Screen name="guests" options={{ href: null }} />
        <Tabs.Screen name="activities" options={{ href: null }} />
        <Tabs.Screen name="settings" options={{ href: null }} />
        <Tabs.Screen name="more" options={{ href: null }} />
        <Tabs.Screen name="tables-plan" options={{ href: null }} />
        <Tabs.Screen name="privacy" options={{ href: null }} />
      </Tabs>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    loading: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.surface,
    },
  });
