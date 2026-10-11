import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { api } from '../lib/api';
import { AuthProvider, useAuth } from '../lib/auth-context';
import { push } from '../lib/push';
import { ThemeProvider, useTheme } from '../lib/theme-context';
import { ToastHost } from '../components/ui/toast-host';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ThemedRoot />
    </ThemeProvider>
  );
}

function ThemedRoot() {
  const { colors, scheme, ready: themeReady } = useTheme();
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });

  // The splash stays until fonts and the stored theme choice are there, so
  // the first frame is already in the right scheme.
  const ready = fontsLoaded && themeReady;

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (!ready) {
    return <View style={{ flex: 1, backgroundColor: colors.surface }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.surface }}>
      <SafeAreaProvider>
        <AuthProvider>
          <BrandSync />
          <PushSync />
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          {/* A stack, so Android Back returns from the scanner screens to
              the screen that opened them. */}
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'fade',
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <ToastHost />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Registers this device for push notifications while somebody is logged
 * in: after the login and on every start (lib/push.ts). Not for a locked
 * restaurant, whose routes all answer 403.
 */
function PushSync() {
  const { user, restaurant, loading } = useAuth();
  const userId = user?.id ?? null;
  const restaurantId = restaurant?.id ?? null;
  const locked = !!restaurant?.locked;

  useEffect(() => {
    push.start();
  }, []);

  useEffect(() => {
    if (loading) return;
    if (userId && restaurantId && !locked) void push.signedIn(restaurantId);
    else push.signedOut();
  }, [userId, restaurantId, locked, loading]);

  return null;
}

/**
 * Fetches the restaurant's colour once somebody is logged in and hands it
 * to the theme, which bends it into a readable accent (lib/brand.ts).
 * Logging out goes back to Platzeo's green.
 */
function BrandSync() {
  const { user, restaurant, loading } = useAuth();
  const { setBrandColor } = useTheme();
  const userId = user?.id ?? null;
  const restaurantId = restaurant?.id ?? null;
  // The session carries the colour (R2-02); an older server does not, and
  // then the restaurant is read as before.
  const sessionColor = restaurant?.primaryColor;

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      setBrandColor(null);
      return;
    }
    if (sessionColor !== undefined) {
      setBrandColor(sessionColor);
      return;
    }
    let cancelled = false;
    api
      .restaurant()
      .then((r) => {
        if (!cancelled) setBrandColor(r.primaryColor ?? null);
      })
      .catch(() => {
        // Keeps the colour of the last start; the app works in any colour.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, restaurantId, sessionColor, loading, setBrandColor]);

  return null;
}
