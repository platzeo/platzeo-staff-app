import { Alert } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuth } from '../lib/auth-context';
import { serverNow } from '../lib/clock';
import { Banner } from './ui/banner';
import { Button } from './ui/button';

const WARN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** True while the banner shows: the session ends within 30 days. */
export function sessionExpiryVisible(expiresAt: Date | null): boolean {
  if (!expiresAt) return false;
  return Math.ceil((expiresAt.getTime() - serverNow().getTime()) / DAY_MS) <= WARN_DAYS;
}

/** Warns in the last 30 days before the 365-day session runs out. */
export function SessionExpiryBanner() {
  const { expiresAt, logout } = useAuth();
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
    <Banner
      icon={AlertTriangle}
      tone="error"
      title={label}
      testID="session-expiry-banner"
      action={
        <Button variant="tertiary" onPress={handlePress} testID="session-expiry-login">
          Neu anmelden
        </Button>
      }
    />
  );
}
