import { useEffect } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Armchair,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { appEvents } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { eventStream } from '../../lib/stream';
import { RAIL_WIDTH, useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { useQuery } from '../../lib/use-query';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { SessionExpiryBanner, sessionExpiryVisible } from '../../components/session-expiry-banner';
import { ArchivedBanner, RestaurantLockedScreen } from '../../components/restaurant-notice';
import { OfflineBanner } from '../../components/ui/offline-banner';
import { useNetState } from '../../lib/net-status';

/**
 * The icon of a tab. `count` is drawn as a plain number at the icon's
 * upper right corner, in the colour of open requests: it is a number, not
 * a badge.
 */
function TabIcon({
  Icon,
  color,
  size,
  count,
  countColor,
}: {
  Icon: LucideIcon;
  color: string;
  size: number;
  count?: number;
  countColor?: string;
}) {
  return (
    <View>
      <Icon size={size} color={color} strokeWidth={2} />
      {count ? (
        <Text
          allowFontScaling={false}
          style={[tabStyles.count, { color: countColor }]}
          testID="tab-pending-count"
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {count > 99 ? '99+' : count}
        </Text>
      ) : null}
    </View>
  );
}

const tabStyles = StyleSheet.create({
  count: {
    position: 'absolute',
    top: -5,
    left: '100%',
    marginLeft: 1,
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    lineHeight: 13,
  },
});

interface TabDef {
  name: string;
  title: string;
  icon: LucideIcon;
  testID: string;
  /** The tab is only shown to devices that hold this permission. */
  needs: string;
}

const TABS: TabDef[] = [
  { name: 'dashboard', title: 'Start', icon: LayoutDashboard, testID: 'tab-start', needs: PERMISSION.reservationsRead },
  // A device that only sees today's plan has no use for a month.
  { name: 'calendar', title: 'Kalender', icon: Calendar, testID: 'tab-kalender', needs: PERMISSION.reservationsReadAll },
  {
    name: 'reservations',
    title: 'Reservierungen',
    icon: CalendarDays,
    testID: 'tab-reservierungen',
    needs: PERMISSION.reservationsRead,
  },
  { name: 'tables', title: 'Tische', icon: Armchair, testID: 'tab-tische', needs: PERMISSION.tablesRead },
];

/**
 * How many requests wait for an answer, from today on. Devices that only
 * see today count today's. The server counts: the first 50 coming
 * reservations of a busy restaurant do not contain its later requests.
 */
function usePendingCount(enabled: boolean, allDays: boolean): number {
  const query = useQuery<number>(
    async () => (await api.openRequests()).length,
    [allDays],
    { refreshMs: 60_000, live: ['reservation'], enabled },
  );
  const { reload } = query;
  useEffect(() => appEvents.on('reservations-changed', () => void reload()), [reload]);
  return query.data ?? 0;
}

export default function AdminLayout() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { user, restaurant, loading, expiresAt, can, permissions, refreshSession } = useAuth();
  const insets = useSafeAreaInsets();
  const netState = useNetState();
  const { sideTabs, compactHeight, fontScale, width } = useLayout();
  const pending = usePendingCount(
    !!user && !restaurant?.locked && can(PERMISSION.reservationsRead),
    can(PERMISSION.reservationsReadAll),
  );

  // The server's event stream runs while somebody is logged in and the
  // restaurant is not locked. It tells the screens to load again
  // (lib/events.ts) and asks for the session when the rights changed.
  const userId = user?.id ?? null;
  const restaurantId = restaurant?.id ?? null;
  const locked = !!restaurant?.locked;
  useEffect(() => {
    if (!userId || locked) return;
    return eventStream.start({ onAccessChanged: () => void refreshSession() });
  }, [userId, restaurantId, locked, refreshSession]);
  // A stream the server refused may be allowed after the rights changed.
  const permissionKey = permissions ? permissions.join(',') : '';
  useEffect(() => {
    eventStream.retryIfRefused();
  }, [permissionKey]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!user) return <Redirect href="/login" />;

  // A locked restaurant answers 403 to everything: one screen says so
  // instead of an error state on every tab.
  if (restaurant?.locked) return <RestaurantLockedScreen />;

  const bottomInset = Math.max(insets.bottom, 8);
  // Four labels share the width of the bar, and "Reservierungen" at 11 px
  // just fits a quarter of a phone. So the labels follow the system font
  // size only where each tab is wide enough for it (tablets).
  const roomy = !sideTabs && width / 4 >= 130;
  const labelSize = roomy ? Math.round(fontSize.tiny * Math.min(fontScale, 1.3)) : fontSize.tiny;
  // A larger label needs a taller bar, or its lower edge is cut (S2VT-04).
  const barContentHeight = 56 + Math.ceil((labelSize - fontSize.tiny) * 1.5);

  // A banner at the top takes over the status bar inset. Whatever is below
  // it (a second banner, the screen headers) must not add it again.
  const showExpiry = sessionExpiryVisible(expiresAt);
  const showOffline = netState !== 'online';
  const showArchived = !!restaurant?.archived;
  const bannerShown = showExpiry || showOffline || showArchived;
  const insetsBelow = bannerShown ? { ...insets, top: 0 } : insets;

  return (
    <View style={styles.root}>
      <SessionExpiryBanner />
      <OfflineBanner topInset={!showExpiry} />
      <ArchivedBanner topInset={!showExpiry && !showOffline} />
      <SafeAreaInsetsContext.Provider value={insetsBelow}>
      <Tabs
        // Back returns to the screen you came from: from Gäste to the menu,
        // from the menu to the tab it was opened on, from the floor plan to
        // Tische. The default sent every Back press to the first tab.
        backBehavior="history"
        screenListeners={{ tabPress: () => haptics.selection() }}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.surface },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.outline,
          tabBarAllowFontScaling: false,
          tabBarLabelStyle: {
            fontFamily: fonts.sansMedium,
            fontSize: labelSize,
            letterSpacing: sideTabs ? 0 : 0.2,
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
                // A fixed width: the screens next to it are laid out for
                // exactly what is left (lib/layout.ts).
                width: RAIL_WIDTH + insets.left,
                // The items bring 10 dp of padding themselves; more here
                // would cut "Reservierungen" off.
                paddingStart: insets.left + 2,
                paddingEnd: 2,
                // On a tablet the rail starts below the height of the header.
                paddingTop: insets.top + (compactHeight ? 0 : spacing.md),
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
          tabBarItemStyle: sideTabs
            ? { paddingVertical: compactHeight ? 4 : 10, paddingHorizontal: 0 }
            : { gap: 2 },
        }}
      >
        {TABS.map(({ name, title, icon, testID, needs }) => {
          const count = name === 'reservations' ? pending : 0;
          return (
            <Tabs.Screen
              key={name}
              name={name}
              options={{
                title,
                // A tab the device may not use is not offered.
                href: can(needs) ? undefined : null,
                tabBarAccessibilityLabel: count
                  ? `${title}, ${count === 1 ? '1 offene Anfrage' : `${count} offene Anfragen`}`
                  : title,
                tabBarButtonTestID: testID,
                tabBarIcon: ({ color, size }) => (
                  <TabIcon
                    Icon={icon}
                    color={color}
                    size={size - 2}
                    count={count}
                    countColor={colors.statusPending}
                  />
                ),
              }}
            />
          );
        })}
        {/* Secondary screens - hidden from tab bar, reachable via the menu */}
        <Tabs.Screen name="guests" options={{ href: null }} />
        <Tabs.Screen name="activities" options={{ href: null }} />
        <Tabs.Screen name="settings" options={{ href: null }} />
        <Tabs.Screen name="more" options={{ href: null }} />
        <Tabs.Screen name="tables-plan" options={{ href: null }} />
        <Tabs.Screen name="privacy" options={{ href: null }} />
        <Tabs.Screen name="handover" options={{ href: null }} />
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
