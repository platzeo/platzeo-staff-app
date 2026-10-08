import { ReactNode, useMemo } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { ChoiceRow } from '../../components/reservations/form-parts';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { useAuth } from '../../lib/auth-context';
import { roleLabel } from '../../lib/auth';
import { API_BASE } from '../../lib/config';
import { formatDateTime } from '../../lib/dates';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { ThemePreference, useStyles, useTheme } from '../../lib/theme-context';

function tail(value: string | undefined, n = 6) {
  if (!value) return '–';
  return value.length <= n ? value : `…${value.slice(-n)}`;
}

export default function SettingsScreen() {
  const styles = useStyles(makeStyles);
  const { user, restaurant, device, expiresAt } = useAuth();
  const { preference, setPreference, scheme } = useTheme();

  const apiHost = useMemo(() => {
    try {
      return new URL(API_BASE).host;
    } catch {
      return API_BASE;
    }
  }, []);

  const platformLabel =
    Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  // The version of the installed app. The JS config is the fallback for
  // development clients that report their own version.
  const appVersion =
    (Constants.nativeAppVersion as string | null | undefined) ||
    Constants.expoConfig?.version ||
    '–';
  const buildNumber = (Constants.nativeBuildVersion as string | null | undefined) || null;

  return (
    <Screen>
      <ScreenHeader title="Einstellungen" showBack backFallback="/(admin)/more" showAvatar={false} />

      <ScreenScroll testID="settings-scroll" contentStyle={{ gap: spacing.lg }}>
        <Section label="Darstellung" bare>
          <ChoiceRow<ThemePreference>
            label="Farbschema"
            testID="theme"
            value={preference}
            onChange={setPreference}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' },
            ]}
          />
          <Text style={styles.note} testID="theme-note">
            {preference === 'system'
              ? `Folgt der Einstellung des Geräts (zurzeit ${scheme === 'dark' ? 'dunkel' : 'hell'}).`
              : 'Gilt für diese App auf diesem Gerät.'}
          </Text>
        </Section>

        <Section label="Konto">
          <Row label="Name" value={user ? `${user.firstName} ${user.lastName}` : '–'} />
          <Row label="E-Mail" value={user?.email ?? '–'} />
          <Row label="Rolle" value={roleLabel(user) || '–'} testID="settings-role" />
        </Section>

        <Section label="Restaurant">
          <Row label="Name" value={restaurant?.name ?? '–'} />
          <Row label="Kennung" value={tail(restaurant?.id, 8)} />
        </Section>

        <Section label="Gerät">
          <Row label="Gerätename" value={device?.name ?? '–'} />
          <Row label="Kennung" value={tail(device?.id, 8)} />
          <Row label="Betriebssystem" value={platformLabel} />
        </Section>

        <Section label="Sitzung">
          <Row label="Gültig bis" value={expiresAt ? `${formatDateTime(expiresAt)} Uhr` : '–'} />
          <Text style={styles.note}>
            Die Sitzung gilt 365 Tage ab der Anmeldung mit dem QR-Code. Ohne Verbindung zum Server
            endet sie nach 24 Stunden. Eine automatische Abmeldung bei Inaktivität gibt es nicht. Ihre
            Restaurantleitung kann dieses Gerät jederzeit im Dashboard sperren.
          </Text>
        </Section>

        <Section label="App">
          <Row
            label="Version"
            value={buildNumber ? `${appVersion} (${buildNumber})` : appVersion}
            testID="settings-version"
          />
          {__DEV__ ? <Row label="Modus" value="Entwicklung" /> : null}
          <Row label="Server" value={apiHost} />
          <Pressable
            onPress={() => Linking.openURL('https://www.platzeo.de').catch(() => {})}
            accessibilityRole="link"
            testID="settings-website"
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.linkText}>www.platzeo.de öffnen</Text>
          </Pressable>
        </Section>
      </ScreenScroll>
    </Screen>
  );
}

function Section({
  label,
  children,
  bare,
}: {
  label: string;
  children: ReactNode;
  /** Controls sit directly on the screen instead of on a card. */
  bare?: boolean;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel} accessibilityRole="header">
        {label}
      </Text>
      <View style={bare ? styles.sectionBare : styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`} testID={testID}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    section: {
      gap: spacing.sm,
    },
    sectionLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    sectionBare: {
      gap: spacing.sm,
    },
    sectionBody: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: spacing.md,
      gap: spacing.sm + 4,
    },
    // Label and value share a line while they fit and wrap below each
    // other with a large system font or a long value.
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      columnGap: spacing.md,
      rowGap: 2,
    },
    rowLabel: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    rowValue: {
      flexShrink: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
      textAlign: 'right',
    },
    note: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
    link: {
      minHeight: 44,
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    linkText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.accent,
      textDecorationLine: 'underline',
    },
  });
