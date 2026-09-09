import { useMemo } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import {
  Building2,
  ChevronLeft,
  Globe,
  Monitor,
  Smartphone,
  Timer,
  User as UserIcon,
} from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { useAuth } from '../../lib/auth-context';
import { API_BASE } from '../../lib/config';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

function formatDate(d: Date | null) {
  if (!d) return '–';
  return d.toLocaleString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function tail(value: string | undefined, n = 6) {
  if (!value) return '–';
  return value.length <= n ? value : `…${value.slice(-n)}`;
}

export default function SettingsScreen() {
  const { user, restaurant, device, expiresAt } = useAuth();

  const apiHost = useMemo(() => {
    try {
      return new URL(API_BASE).host;
    } catch {
      return API_BASE;
    }
  }, []);

  const platformLabel =
    Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  const appVersion =
    Constants.expoConfig?.version ||
    (Constants.nativeAppVersion as string | undefined) ||
    '–';
  const buildEnv = __DEV__ ? 'Entwicklung' : 'Produktion';

  return (
    <View style={styles.root}>
      <ScreenHeader title="Einstellungen" showAvatar={false} />

      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
        >
          <ChevronLeft size={18} color={colors.onSurfaceVariant} />
          <Text style={styles.backText}>Zurück</Text>
        </Pressable>

        <Section icon={UserIcon} label="Konto">
          <Row label="Name" value={user ? `${user.firstName} ${user.lastName}` : '–'} />
          <Row label="E-Mail" value={user?.email ?? '–'} />
          <Row
            label="Rolle"
            value={(user?.role ?? '–').replace(/_/g, ' ')}
            valueStyle={{ textTransform: 'capitalize' }}
          />
        </Section>

        <Section icon={Building2} label="Restaurant">
          <Row label="Name" value={restaurant?.name ?? '–'} />
          <Row label="Restaurant-ID" value={tail(restaurant?.id, 8)} mono />
        </Section>

        <Section icon={Smartphone} label="Gerät">
          <Row label="Gerätename" value={device?.name ?? '–'} />
          <Row label="Geräte-ID" value={tail(device?.id, 8)} mono />
          <Row label="Betriebssystem" value={platformLabel} />
        </Section>

        <Section icon={Timer} label="Sitzung">
          <Row label="Läuft ab" value={formatDate(expiresAt)} />
          <Row
            label="Hinweis"
            value="Die Sitzung gilt 365 Tage ab QR-Anmeldung. Ohne Serverkontakt läuft sie nach 24 Stunden ab; eine automatische Abmeldung bei Inaktivität gibt es nicht. Der Betreiber kann das Gerät jederzeit im Dashboard sperren."
            wrap
          />
        </Section>

        <Section icon={Monitor} label="App">
          <Row label="Version" value={appVersion} />
          <Row label="Modus" value={buildEnv} />
        </Section>

        <Section icon={Globe} label="Server">
          <Row label="API" value={apiHost} mono />
          <Pressable
            onPress={() => Linking.openURL('https://www.platzeo.de').catch(() => {})}
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.linkText}>www.platzeo.de öffnen</Text>
          </Pressable>
        </Section>
      </ScrollView>
    </View>
  );
}

function Section({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Icon size={14} color={colors.onSurfaceVariant} />
        <Text style={styles.sectionLabel}>{label}</Text>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({
  label,
  value,
  mono = false,
  wrap = false,
  valueStyle,
}: {
  label: string;
  value: string;
  mono?: boolean;
  wrap?: boolean;
  valueStyle?: { [k: string]: any };
}) {
  return (
    <View style={[styles.row, wrap && { alignItems: 'flex-start' }]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        numberOfLines={wrap ? 0 : 2}
        style={[
          styles.rowValue,
          mono && { fontFamily: fonts.sans, letterSpacing: 0.5 },
          wrap && { flex: 1, textAlign: 'left', marginLeft: spacing.md },
          valueStyle,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 6,
    paddingRight: spacing.sm,
  },
  backText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xs,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  sectionBody: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.outlineVariant,
  },
  rowLabel: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  rowValue: {
    flexShrink: 1,
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    textAlign: 'right',
  },
  link: {
    paddingVertical: spacing.sm + 2,
    alignItems: 'flex-start',
  },
  linkText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.primary,
  },
});
