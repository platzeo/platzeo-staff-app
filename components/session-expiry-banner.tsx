import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuth } from '../lib/auth-context';
import { serverNow } from '../lib/clock';
import { fonts, fontSize, spacing, type Palette } from '../lib/theme';
import { useStyles, useTheme } from '../lib/theme-context';

const WARN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** True while the banner shows: the session ends within 30 days. */
export function sessionExpiryVisible(expiresAt: Date | null): boolean {
  if (!expiresAt) return false;
  return Math.ceil((expiresAt.getTime() - serverNow().getTime()) / DAY_MS) <= WARN_DAYS;
}

/** Warns in the last 30 days before the 365-day session runs out. */
export function SessionExpiryBanner() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { expiresAt, logout } = useAuth();
  const insets = useSafeAreaInsets();
  if (!expiresAt) return null;

  const msRemaining = expiresAt.getTime() - serverNow().getTime();
  const daysRemaining = Math.ceil(msRemaining / DAY_MS);

  if (daysRemaining > WARN_DAYS) return null;

  const expired = msRemaining <= 0;
  const label = expired
    ? 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich neu an.'
    : daysRemaining <= 1
      ? 'Ihre Sitzung läuft heute ab. Bitte melden Sie sich neu an.'
      : `Ihre Sitzung läuft in ${daysRemaining} Tagen ab. Bitte melden Sie sich rechtzeitig neu an.`;

  const handlePress = () => {
    Alert.alert(
      'Jetzt abmelden?',
      'Sie werden abgemeldet und melden sich mit einem neuen QR-Code aus Platzeo im Browser wieder an.',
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
      accessibilityRole="button"
      accessibilityLabel={`${label} Neu anmelden`}
      testID="session-expiry-banner"
      style={({ pressed }) => [
        styles.banner,
        { paddingTop: insets.top + spacing.sm },
        pressed && { opacity: 0.85 },
      ]}
    >
      <AlertTriangle size={18} color={colors.onErrorContainer} />
      <Text style={styles.text}>{label}</Text>
      <Text style={styles.action}>Neu anmelden</Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      backgroundColor: colors.errorContainer,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    text: {
      flex: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onErrorContainer,
    },
    action: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onErrorContainer,
      textDecorationLine: 'underline',
    },
  });
