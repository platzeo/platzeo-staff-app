import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { QrCode, ChevronRight } from 'lucide-react-native';
import { PlatzeoIcon } from '../components/platzeo-logo';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAuth } from '../lib/auth-context';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';

// Same token shape the QR scanner accepts (see app/scan.tsx).
const TOKEN_RE = /^[a-f0-9]{64}$/;

export default function LoginScreen() {
  const { loginWithQr, lockedMessage, dismissLocked } = useAuth();
  // Deep link: platzeo-staff://login?token=<hex64> lands here with `token`.
  const { token: linkToken } = useLocalSearchParams<{ token?: string | string[] }>();
  const [showManual, setShowManual] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const attemptedLinkToken = useRef<string | null>(null);

  const handleScanQr = () => {
    router.push('/scan');
  };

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
      .then(() => {
        if (!cancelled) router.replace('/(admin)/dashboard');
      })
      .catch((e: any) => {
        if (cancelled) return;
        setShowManual(true);
        setError(e?.message || 'Login-Link ungültig oder abgelaufen.');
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
    const token = manualToken.trim();
    const match = token.match(/token=([a-f0-9]{64})/);
    const actualToken = match ? match[1] : token;

    if (!actualToken) {
      setError('Bitte Token eingeben.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await loginWithQr(actualToken);
      router.replace('/(admin)/dashboard');
    } catch (e: any) {
      setError(e.message || 'Token ungültig oder abgelaufen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.container}>
            {/* Logo */}
            <View style={styles.logoBlock}>
              <PlatzeoIcon size={56} color={colors.primary} />
              <Text style={styles.brand}>platzeo</Text>
              <Text style={styles.tagline}>Melden Sie sich an</Text>
            </View>

            {lockedMessage ? (
              <Pressable onPress={dismissLocked} style={styles.lockedBanner}>
                <Text style={styles.lockedText}>{lockedMessage}</Text>
                <Text style={styles.lockedHint}>
                  Bitte wenden Sie sich an Ihre Restaurantleitung. Tippen zum Ausblenden.
                </Text>
              </Pressable>
            ) : null}

            {/* Primary CTA - QR scan */}
            <Pressable
              onPress={handleScanQr}
              style={({ pressed }) => [styles.qrCard, pressed && { opacity: 0.85 }]}
            >
              <View style={styles.qrIconWrap}>
                <QrCode size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.qrTitle}>Mit QR-Code anmelden</Text>
                <Text style={styles.qrSub}>QR-Code vom Dashboard scannen</Text>
              </View>
              <ChevronRight size={18} color={colors.outline} />
            </Pressable>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>ODER</Text>
              <View style={styles.dividerLine} />
            </View>

            {showManual ? (
              <View style={styles.form}>
                <Input
                  label="Login-Link oder Token"
                  value={manualToken}
                  onChangeText={setManualToken}
                  placeholder="platzeo-staff://login?token=..."
                  autoCapitalize="none"
                  autoCorrect={false}
                  error={error || undefined}
                />
                <Button
                  onPress={handleManualLogin}
                  loading={loading}
                  disabled={loading}
                  fullWidth
                  size="lg"
                >
                  Anmelden
                </Button>
              </View>
            ) : (
              <Pressable
                onPress={() => setShowManual(true)}
                style={({ pressed }) => [styles.manualToggle, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.manualToggleText}>Token manuell eingeben</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
    paddingVertical: spacing.xxl,
    maxWidth: 380,
    width: '100%',
    alignSelf: 'center',
  },
  logoBlock: {
    alignItems: 'center',
    marginBottom: 40,
  },
  lockedBanner: {
    backgroundColor: colors.errorContainer,
    borderRadius: borderRadius.sm,
    padding: spacing.md,
    marginBottom: spacing.lg,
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
    color: colors.primary,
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
    borderRadius: borderRadius.sm,
    // Ghost border
    borderWidth: 1,
    borderColor: 'rgba(190,200,207,0.15)',
  },
  qrIconWrap: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrTitle: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  qrSub: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.outlineVariant,
  },
  dividerText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
  },
  form: {
    gap: spacing.lg,
  },
  manualToggle: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  manualToggleText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
});
