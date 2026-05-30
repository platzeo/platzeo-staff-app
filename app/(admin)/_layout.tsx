import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Armchair,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useAuth } from '../../lib/auth-context';
import { colors, fonts, fontSize } from '../../lib/theme';
import { SessionExpiryBanner } from '../../components/session-expiry-banner';

function TabIcon({ Icon, color, size }: { Icon: LucideIcon; color: string; size: number }) {
  return <Icon size={size} color={color} strokeWidth={2} />;
}

export default function AdminLayout() {
  const { user, loading } = useAuth();
  const insets = useSafeAreaInsets();

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!user) return <Redirect href="/login" />;

  const bottomInset = Math.max(insets.bottom, 8);
  const barContentHeight = 56;

  return (
    <View style={{ flex: 1 }}>
      <SessionExpiryBanner />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.outline,
          tabBarLabelStyle: {
            fontFamily: fonts.sansMedium,
            fontSize: fontSize.tiny,
            letterSpacing: 0.2,
          },
          tabBarStyle: {
            backgroundColor: colors.surfaceContainerLowest,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.outlineVariant + '40',
            height: barContentHeight + bottomInset,
            paddingTop: 8,
            paddingBottom: bottomInset,
            elevation: 8,
            shadowColor: '#191c1e',
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.04,
            shadowRadius: 12,
          },
          tabBarItemStyle: {
            gap: 2,
          },
        }}
      >
        <Tabs.Screen
          name="dashboard"
          options={{
            title: 'Start',
            tabBarIcon: ({ color, size }) => <TabIcon Icon={LayoutDashboard} color={color} size={size - 2} />,
          }}
        />
        <Tabs.Screen
          name="calendar"
          options={{
            title: 'Kalender',
            tabBarIcon: ({ color, size }) => <TabIcon Icon={Calendar} color={color} size={size - 2} />,
          }}
        />
        <Tabs.Screen
          name="reservations"
          options={{
            title: 'Reservierungen',
            tabBarIcon: ({ color, size }) => <TabIcon Icon={CalendarDays} color={color} size={size - 2} />,
          }}
        />
        <Tabs.Screen
          name="tables"
          options={{
            title: 'Tische',
            tabBarIcon: ({ color, size }) => <TabIcon Icon={Armchair} color={color} size={size - 2} />,
          }}
        />
        {/* Secondary screens - hidden from tab bar, reachable via "More" sheet */}
        <Tabs.Screen name="guests" options={{ href: null }} />
        <Tabs.Screen name="activities" options={{ href: null }} />
        <Tabs.Screen name="settings" options={{ href: null }} />
        <Tabs.Screen name="more" options={{ href: null }} />
        <Tabs.Screen name="tables-plan" options={{ href: null }} />
        <Tabs.Screen name="privacy" options={{ href: null }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
});
