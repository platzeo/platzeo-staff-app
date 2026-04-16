import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuth } from '../lib/auth-context';
import { colors, fonts, fontSize, spacing } from '../lib/theme';

const WARN_DAYS = 30;
// TEMP: force-show banner for testing - revert to `false` before release.
const ALWAYS_SHOW_FOR_TESTING = true;

export function SessionExpiryBanner() {
  const { expiresAt, logout } = useAuth();
  const insets = useSafeAreaInsets();
  if (!expiresAt && !ALWAYS_SHOW_FOR_TESTING) return null;

  const msRemaining = expiresAt ? expiresAt.getTime() - Date.now() : 0;
  const daysRemaining = Math.ceil(msRemaining / (24 * 60 * 60 * 1000));

  if (!ALWAYS_SHOW_FOR_TESTING && daysRemaining > WARN_DAYS) return null;

  const expired = msRemaining <= 0;
  const label = expired
    ? 'Sitzung abgelaufen - bitte erneut anmelden.'
    : daysRemaining <= 1
      ? 'Sitzung läuft heute ab - bitte erneut anmelden.'
      : `Sitzung läuft in ${daysRemaining} Tagen ab - bitte erneut anmelden.`;

  const handlePress = () => {
    Alert.alert(
      'Jetzt abmelden?',
      'Sie werden abgemeldet und müssen sich mit dem QR-Code neu anmelden.',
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
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.banner,
        { paddingTop: insets.top + spacing.sm },
        pressed && { opacity: 0.85 },
      ]}
    >
      <AlertTriangle size={16} color={colors.onErrorContainer} />
      <Text style={styles.text} numberOfLines={2}>
        {label}
      </Text>
      <View style={styles.cta}>
        <Text style={styles.ctaText}>Anmelden</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.errorContainer,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: {
    flex: 1,
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.xs,
    color: colors.onErrorContainer,
  },
  cta: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: colors.onErrorContainer,
  },
  ctaText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.errorContainer,
    letterSpacing: 0.5,
  },
});
