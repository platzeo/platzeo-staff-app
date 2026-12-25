import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Archive, Lock } from 'lucide-react-native';
import { Button } from './ui/button';
import { useAuth } from '../lib/auth-context';
import { fonts, fontSize, spacing, type Palette } from '../lib/theme';
import { useStyles, useTheme } from '../lib/theme-context';

/**
 * Shown instead of the app while the platform has locked the restaurant.
 * Every request answers 403 TENANT_LOCKED then, so the tabs would only show
 * one error state after the other. The device stays logged in: when the
 * lock is lifted, "Erneut prüfen" (or the next start) brings the app back.
 */
export function RestaurantLockedScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { restaurant, refreshSession, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);

  const check = async () => {
    if (checking) return;
    setChecking(true);
    await refreshSession();
    setChecking(false);
    // Still here after the answer: the restaurant is still locked.
    setChecked(true);
  };

  const signOut = () => {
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

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl },
      ]}
      testID="restaurant-locked"
    >
      <View style={styles.column}>
        <Lock size={32} color={colors.onSurfaceVariant} strokeWidth={1.75} />
        <Text style={styles.title} accessibilityRole="header" testID="restaurant-locked-title">
          {restaurant?.name ? `${restaurant.name} ist gesperrt` : 'Dieses Restaurant ist gesperrt'}
        </Text>
        <Text style={styles.text}>
          Platzeo hat dieses Restaurant gesperrt. Reservierungen, Tische und Gäste lassen sich in der App
          deshalb im Moment nicht öffnen.
        </Text>
        <Text style={styles.text}>
          Bitte wenden Sie sich an Ihre Restaurantleitung oder an den Platzeo-Support. Sobald die Sperre
          aufgehoben ist, arbeitet dieses Gerät ohne neue Anmeldung weiter.
        </Text>
        {checked && !checking ? (
          <Text style={styles.still} accessibilityLiveRegion="polite" testID="restaurant-locked-still">
            Das Restaurant ist weiterhin gesperrt.
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button onPress={check} loading={checking} fullWidth testID="restaurant-locked-retry">
            Erneut prüfen
          </Button>
          <Button onPress={signOut} variant="ghost" fullWidth testID="restaurant-locked-logout">
            Abmelden
          </Button>
        </View>
      </View>
    </ScrollView>
  );
}

/**
 * A line above every screen of an archived restaurant. The day plan stays
 * usable: bookings that exist can still be confirmed, changed and
 * cancelled, the server only refuses new entries.
 */
export function ArchivedBanner({ topInset = true }: { topInset?: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { restaurant } = useAuth();
  if (!restaurant?.archived) return null;

  return (
    <View
      style={[styles.banner, { paddingTop: (topInset ? insets.top : 0) + spacing.sm }]}
      accessibilityRole="alert"
      testID="archived-banner"
    >
      <Archive size={18} color={colors.onWarningContainer} />
      <View style={styles.bannerTexts}>
        <Text style={styles.bannerTitle}>Dieses Restaurant ist archiviert</Text>
        <Text style={styles.bannerHint}>
          Gäste können online nicht buchen. Bestehende Buchungen können Sie weiterhin bestätigen, ändern
          und absagen; neue lassen sich nicht eintragen.
        </Text>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    content: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
    },
    column: {
      width: '100%',
      maxWidth: 460,
      gap: spacing.md,
    },
    title: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.xxl,
      lineHeight: 32,
      color: colors.onSurface,
    },
    text: {
      fontFamily: fonts.sans,
      fontSize: fontSize.md,
      lineHeight: 24,
      color: colors.onSurfaceVariant,
    },
    still: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    actions: {
      marginTop: spacing.md,
      gap: spacing.sm,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm + 4,
      backgroundColor: colors.warningContainer,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    bannerTexts: {
      flex: 1,
      gap: 1,
    },
    bannerTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
    },
    bannerHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 17,
      color: colors.onWarningContainer,
    },
  });
