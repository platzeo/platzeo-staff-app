import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { QrCode, ChevronRight } from 'lucide-react-native';
import { PlatzeoIcon } from '../components/platzeo-logo';
import { Button } from '../components/ui/button';
import { FontScaleRemount } from '../components/ui/font-scale-remount';
import { Input } from '../components/ui/input';
import { useAuth } from '../lib/auth-context';
import { messageFor, MESSAGES } from '../lib/errors';
import { useKeyboardOverlap } from '../lib/keyboard';
import { useLayout } from '../lib/layout';
import { homeHref } from '../lib/navigation';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../lib/theme';
import { useStyles, useTheme } from '../lib/theme-context';

// Same token shape the QR scanner accepts (see app/scan.tsx).
const TOKEN_RE = /^[a-f0-9]{64}$/;

export default function LoginScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { landscape, compactHeight } = useLayout();
  const { loginWithQr, lockedMessage, dismissLocked, endedMessage, dismissEnded } = useAuth();
  // Deep link: platzeo-staff://login?token=<hex64> lands here with `token`.
  const { token: linkToken } = useLocalSearchParams<{ token?: string | string[] }>();
  const [showManual, setShowManual] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const attemptedLinkToken = useRef<string | null>(null);
  const [rootHeight, setRootHeight] = useState(0);
  const keyboardOverlap = useKeyboardOverlap(rootHeight);

  const sideBySide = landscape && compactHeight;

  // Auto-exchange a token that arrived via deep link, once per token.
  useEffect(() => {
    const token = Array.isArray(linkToken) ? linkToken[0] : linkToken;
    if (!token || !TOKEN_RE.test(token)) return;
    if (attemptedLinkToken.current === token) return;
    attemptedLinkToken.current = token;

    let cancelled = false;
    setError('');
    setLoading(true);
    loginWithQr(token)
      .then((permissions) => {
        if (!cancelled) router.replace(homeHref(permissions));
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(messageFor(e, MESSAGES.loginCodeSpent));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // loginWithQr is stable enough for our purposes; re-run only on a new token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkToken]);

  const handleManualLogin = async () => {
    const raw = manualToken.trim();
    const match = raw.match(/token=([a-f0-9]{64})/i);
    const token = (match ? match[1] : raw).toLowerCase();

    if (!token) {
      setError('Bitte geben Sie den Login-Link oder den Code ein.');
      return;
    }
    if (!TOKEN_RE.test(token)) {
      setError('Das ist kein gültiger Login-Link. Bitte kopieren Sie den Link vollständig.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const permissions = await loginWithQr(token);
      router.replace(homeHref(permissions));
    } catch (e) {
      setError(messageFor(e, MESSAGES.loginCodeSpent));
    } finally {
      setLoading(false);
    }
  };

  const brand = (
    <View style={[styles.logoBlock, sideBySide && styles.logoBlockSide]}>
      <PlatzeoIcon size={sideBySide ? 48 : 56} color={colors.accent} />
      <Text style={styles.brand}>platzeo</Text>
      <Text style={styles.tagline}>Melden Sie sich an</Text>
    </View>
  );

  const form = (
    <View style={styles.formColumn}>
      {lockedMessage ? (
        <Pressable
          onPress={dismissLocked}
          style={styles.lockedBanner}
          accessibilityRole="alert"
          accessibilityHint="Tippen zum Ausblenden"
          testID="locked-banner"
        >
          <Text style={styles.lockedText}>{lockedMessage}</Text>
          <Text style={styles.lockedHint}>
            Bitte wenden Sie sich an Ihre Restaurantleitung. Tippen Sie hier, um den Hinweis auszublenden.
          </Text>
        </Pressable>
      ) : null}

      {endedMessage && !lockedMessage ? (
        <Pressable
          onPress={dismissEnded}
          style={styles.endedBanner}
          accessibilityRole="alert"
          accessibilityHint="Tippen zum Ausblenden"
          testID="session-ended-banner"
        >
          <Text style={styles.endedText}>{endedMessage}</Text>
        </Pressable>
      ) : null}

      {loading && !showManual ? (
        <View style={styles.progress} accessibilityRole="progressbar" testID="login-progress">
          <ActivityIndicator color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.progressTitle}>Sie werden angemeldet …</Text>
            <Text style={styles.progressHint}>
              Bitte lassen Sie die App geöffnet. Das kann bei langsamer Verbindung etwas dauern.
            </Text>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={() => router.push('/scan')}
          accessibilityRole="button"
          accessibilityLabel="Mit QR-Code anmelden"
          accessibilityHint="Öffnet die Kamera"
          testID="login-scan"
          style={({ pressed }) => [styles.qrCard, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.qrIconWrap}>
            <QrCode size={22} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.qrTitle}>Mit QR-Code anmelden</Text>
            <Text style={styles.qrSub}>Scannen Sie den Code aus dem Platzeo-Dashboard.</Text>
          </View>
          <ChevronRight size={18} color={colors.outline} />
        </Pressable>
      )}

      {error && !showManual ? (
        <Text style={styles.errorText} accessibilityRole="alert" testID="login-error">
          {error}
        </Text>
      ) : null}

      {showManual ? (
        <View style={styles.form}>
          <Input
            label="Login-Link oder Code"
            value={manualToken}
            onChangeText={(t) => {
              setManualToken(t);
              if (error) setError('');
            }}
            placeholder="platzeo-staff://login?token=…"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            error={error || undefined}
            returnKeyType="go"
            onSubmitEditing={handleManualLogin}
            testID="login-token"
          />
          <Button
            onPress={handleManualLogin}
            loading={loading}
            disabled={loading}
            fullWidth
            size="lg"
            testID="login-submit"
          >
            Anmelden
          </Button>
        </View>
      ) : (
        <Pressable
          onPress={() => setShowManual(true)}
          accessibilityRole="button"
          testID="login-manual"
          style={({ pressed }) => [styles.manualToggle, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.manualToggleText}>Login-Link von Hand eingeben</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View
      style={[styles.safe, { paddingTop: insets.top }]}
      onLayout={(e) => setRootHeight(e.nativeEvent.layout.height)}
    >
      <FontScaleRemount>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingBottom: Math.max(insets.bottom, spacing.lg) + keyboardOverlap,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.container, sideBySide && styles.containerSide]}>
          {brand}
          {form}
        </View>
      </ScrollView>
      </FontScaleRemount>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
    },
    container: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xl,
      maxWidth: 420,
      width: '100%',
      alignSelf: 'center',
    },
    // Phone on its side: logo on the left, form on the right.
    containerSide: {
      flexDirection: 'row',
      alignItems: 'center',
      maxWidth: 760,
      gap: spacing.xl,
      paddingVertical: spacing.md,
    },
    logoBlock: {
      alignItems: 'center',
      marginBottom: 40,
    },
    logoBlockSide: {
      marginBottom: 0,
      width: 200,
    },
    formColumn: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      gap: spacing.md,
    },
    endedBanner: {
      backgroundColor: colors.warningContainer,
      borderRadius: borderRadius.md,
      padding: spacing.md,
    },
    endedText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onWarningContainer,
    },
    lockedBanner: {
      backgroundColor: colors.errorContainer,
      borderRadius: borderRadius.sm,
      padding: spacing.md,
      gap: 2,
    },
    lockedText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onErrorContainer,
    },
    lockedHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onErrorContainer,
    },
    brand: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      color: colors.accent,
      marginTop: spacing.md,
      letterSpacing: -0.5,
    },
    tagline: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
      marginTop: spacing.xs,
    },
    qrCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surfaceContainerLowest,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderRadius: borderRadius.md,
    },
    qrIconWrap: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.sm,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qrTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    qrSub: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    progress: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surfaceContainerLowest,
      padding: spacing.md,
      borderRadius: borderRadius.md,
    },
    progressTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    progressHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    errorText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.error,
    },
    form: {
      gap: spacing.lg,
      marginTop: spacing.sm,
    },
    manualToggle: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
    },
    manualToggleText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
      textDecorationLine: 'underline',
    },
  });
