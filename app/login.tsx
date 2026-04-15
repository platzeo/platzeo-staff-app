import { useState } from 'react';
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
import { router } from 'expo-router';
import { QrCode, ChevronRight } from 'lucide-react-native';
import { PlatzeoIcon } from '../components/platzeo-logo';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAuth } from '../lib/auth-context';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';

export default function LoginScreen() {
  const { loginWithQr } = useAuth();
  const [showManual, setShowManual] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleScanQr = () => {
    router.push('/scan');
  };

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

            {/* Primary CTA — QR scan */}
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
