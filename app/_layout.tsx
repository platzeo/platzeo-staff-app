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
 * Fetches the restaurant's colour once somebody is logged in and hands it
 * to the theme, which bends it into a readable accent (lib/brand.ts).
 * Logging out goes back to Platzeo's green.
 */
function BrandSync() {
  const { user, restaurant, loading } = useAuth();
  const { setBrandColor } = useTheme();
  const userId = user?.id ?? null;
  const restaurantId = restaurant?.id ?? null;

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      setBrandColor(null);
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
  }, [userId, restaurantId, loading, setBrandColor]);

  return null;
}
