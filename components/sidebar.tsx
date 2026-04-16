import {
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Armchair,
  Users,
  Settings,
  ChevronRight,
  UtensilsCrossed,
  LogOut,
  X,
  LucideIcon,
} from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuth } from '../lib/auth-context';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';

const SIDEBAR_WIDTH = 240; // matches web w-60
const { width: screenWidth } = Dimensions.get('window');
const isTablet = screenWidth >= 768;

interface SidebarProps {
  visible: boolean;
  onClose: () => void;
  activeRoute: string;
}

const navItems: { key: string; label: string; icon: LucideIcon; route: string }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, route: '/(admin)/dashboard' },
  { key: 'calendar', label: 'Kalender', icon: Calendar, route: '/(admin)/calendar' },
  { key: 'reservations', label: 'Reservierungen', icon: CalendarDays, route: '/(admin)/reservations' },
  { key: 'tables', label: 'Tische', icon: Armchair, route: '/(admin)/tables' },
  { key: 'guests', label: 'Gäste', icon: Users, route: '/(admin)/guests' },
  { key: 'settings', label: 'Einstellungen', icon: Settings, route: '/(admin)/settings' },
];

export default function Sidebar({ visible, onClose, activeRoute }: SidebarProps) {
  const { user, restaurant, logout } = useAuth();

  if (!visible) return null;

  const handleNav = (route: string) => {
    if (!isTablet) onClose();
    router.push(route as any);
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const roleName = user?.role?.replace(/_/g, ' ') || '';
  const restaurantName = restaurant?.name || 'Restaurant';

  const sidebar = (
    <View style={styles.sidebar}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.sidebarInner}>
        {/* Close button - mobile only */}
        {!isTablet && (
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <X size={20} color={colors.inverseOnSurfaceMuted} />
          </Pressable>
        )}

        {/* Restaurant header */}
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <LinearGradient
              colors={[colors.primary, colors.primaryContainer]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.logoMark}
            >
              <UtensilsCrossed size={16} color="#fff" />
            </LinearGradient>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={styles.brandName}>
                {restaurantName}
              </Text>
              <Text numberOfLines={1} style={styles.brandCity}>Staff App</Text>
            </View>
          </View>
        </View>

        {/* Navigation */}
        <View style={styles.nav}>
          {navItems.map(({ key, label, icon: Icon, route }) => {
            const active = activeRoute === key;
            return (
              <Pressable
                key={key}
                onPress={() => handleNav(route)}
                style={({ pressed }) => [
                  styles.navItem,
                  active && styles.navItemActive,
                  pressed && !active && styles.navItemHover,
                ]}
              >
                <Icon
                  size={16}
                  color={active ? colors.primaryContainer : colors.inverseOnSurfaceMuted}
                />
                <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                  {label}
                </Text>
                {active && (
                  <ChevronRight size={12} color={colors.inverseOnSurfaceMuted} />
                )}
              </Pressable>
            );
          })}
        </View>

        {/* User profile */}
        <View style={styles.userSection}>
          <View style={styles.userRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {user?.firstName?.[0] ?? '?'}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={styles.userName}>
                {user ? `${user.firstName} ${user.lastName}` : '...'}
              </Text>
              <Text numberOfLines={1} style={styles.userRole}>{roleName}</Text>
            </View>
            <Pressable
              onPress={handleLogout}
              style={({ pressed }) => [styles.logoutBtn, pressed && { opacity: 0.6 }]}
            >
              <LogOut size={14} color={colors.inverseOnSurfaceMuted} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );

  if (isTablet) return sidebar;

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      {sidebar}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
    flexDirection: 'row',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  sidebar: {
    width: SIDEBAR_WIDTH,
    backgroundColor: colors.inverseSurface,
    height: '100%',
  },
  sidebarInner: {
    flex: 1,
    justifyContent: 'space-between',
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoMark: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  brandName: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.sm,
    color: colors.inverseOnSurface,
    lineHeight: 18,
  },
  brandCity: {
    fontFamily: fonts.sans,
    fontSize: fontSize.tiny,
    color: colors.inverseOnSurfaceMuted,
    lineHeight: 14,
    marginTop: 2,
  },
  nav: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 16,
    gap: 2,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
  },
  navItemActive: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  navItemHover: {
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  navLabel: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.inverseOnSurfaceMuted,
  },
  navLabelActive: {
    color: colors.inverseOnSurface,
    fontFamily: fonts.sansMedium,
  },
  userSection: {
    paddingHorizontal: 12,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
    color: '#fff',
  },
  userName: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.xs,
    color: colors.inverseOnSurface,
  },
  userRole: {
    fontFamily: fonts.sans,
    fontSize: fontSize.tiny,
    color: colors.inverseOnSurfaceMuted,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  logoutBtn: {
    padding: 6,
    borderRadius: borderRadius.sm,
  },
});
