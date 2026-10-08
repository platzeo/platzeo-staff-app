import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { ChevronRight, Settings as SettingsIcon } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { ChoiceRow } from '../../components/reservations/form-parts';
import { Button } from '../../components/ui/button';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { Sheet } from '../../components/ui/sheet';
import { TwoPane } from '../../components/ui/two-pane';
import { useAuth } from '../../lib/auth-context';
import { roleLabel } from '../../lib/auth';
import { apiBase, defaultApiBase, isValidApiBase, setDevApiBase } from '../../lib/config';
import { formatDateTime } from '../../lib/dates';
import { haptics } from '../../lib/haptics';
import { useLayout } from '../../lib/layout';
import { describePermissions, PERMISSION } from '../../lib/permissions';
import {
  AccentSource,
  Density,
  DEV_API_BASE_KEY,
  setPreference as storePreference,
  StartScreen,
  usePreferences,
} from '../../lib/preferences';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { ThemePreference, useStyles, useTheme } from '../../lib/theme-context';

function tail(value: string | undefined, n = 6) {
  if (!value) return '–';
  return value.length <= n ? value : `…${value.slice(-n)}`;
}

type SectionKey = 'look' | 'use' | 'device' | 'session' | 'app' | 'dev';

interface SectionDef {
  key: SectionKey;
  label: string;
  /** One line under the label in the list of a tablet. */
  hint: string;
  /** Controls sit directly on the screen instead of on a card. */
  bare?: boolean;
  content: ReactNode;
}

export default function SettingsScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { twoPane } = useLayout();
  const { user, restaurant, device, expiresAt, permissions, can } = useAuth();
  const { preference, setPreference, scheme, brandColor } = useTheme();
  const prefs = usePreferences();
  const [selected, setSelected] = useState<SectionKey>('look');

  const apiHost = useMemo(() => {
    try {
      return new URL(apiBase()).host;
    } catch {
      return apiBase();
    }
    // The dev override changes it; `prefs` changes whenever settings do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs]);

  const platformLabel =
    Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  // The version of the installed app. The JS config is the fallback for
  // development clients that report their own version.
  const appVersion =
    (Constants.nativeAppVersion as string | null | undefined) ||
    Constants.expoConfig?.version ||
    '–';
  const buildNumber = (Constants.nativeBuildVersion as string | null | undefined) || null;

  // Only screens this device may open can be the start screen.
  const startOptions: { value: StartScreen; label: string }[] = [
    { value: 'dashboard', label: 'Start' },
    ...(can(PERMISSION.reservationsRead) ? [{ value: 'reservations' as const, label: 'Reservierungen' }] : []),
    ...(can(PERMISSION.tablesRead) ? [{ value: 'tables' as const, label: 'Tische' }] : []),
    ...(can(PERMISSION.reservationsReadAll) ? [{ value: 'calendar' as const, label: 'Kalender' }] : []),
  ];
  const startValue = startOptions.some((o) => o.value === prefs.startScreen) ? prefs.startScreen : 'dashboard';

  const sections: SectionDef[] = [
    {
      key: 'look',
      label: 'Darstellung',
      hint: 'Farbschema, Akzentfarbe, Listen',
      bare: true,
      content: (
        <>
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

          <ChoiceRow<AccentSource>
            label="Akzentfarbe"
            testID="accent"
            value={prefs.accent}
            onChange={(v) => storePreference('accent', v)}
            options={[
              { value: 'restaurant', label: 'Farbe des Restaurants' },
              { value: 'platzeo', label: 'Platzeo-Grün' },
            ]}
          />
          <Text style={styles.note} testID="accent-note">
            {prefs.accent === 'platzeo'
              ? 'Schaltflächen und Hervorhebungen sind grün.'
              : brandColor
                ? 'Schaltflächen und Hervorhebungen nehmen die Farbe der Buchungsseite an. Sehr helle Farben werden abgedunkelt, damit Text lesbar bleibt.'
                : 'Für dieses Restaurant ist keine eigene Farbe hinterlegt. Die App bleibt grün.'}
          </Text>

          <ChoiceRow<Density>
            label="Listen"
            testID="density"
            value={prefs.density}
            onChange={(v) => storePreference('density', v)}
            options={[
              { value: 'comfortable', label: 'Normal' },
              { value: 'compact', label: 'Kompakt' },
            ]}
          />
          <Text style={styles.note}>
            „Kompakt“ zeigt mehr Reservierungen, Gäste und Buchungen auf einmal.
          </Text>
        </>
      ),
    },
    {
      key: 'use',
      label: 'Bedienung',
      hint: 'Startbildschirm, Vibration',
      bare: true,
      content: (
        <>
          <ChoiceRow<StartScreen>
            label="Startbildschirm"
            testID="start-screen"
            value={startValue}
            onChange={(v) => storePreference('startScreen', v)}
            options={startOptions}
          />
          <Text style={styles.note}>Diesen Bereich zeigt die App nach dem Öffnen und nach der Anmeldung.</Text>

          <ChoiceRow<'on' | 'off'>
            label="Vibration"
            testID="haptics"
            value={prefs.haptics ? 'on' : 'off'}
            onChange={(v) => {
              storePreference('haptics', v === 'on');
              if (v === 'on') haptics.tap();
            }}
            options={[
              { value: 'on', label: 'An' },
              { value: 'off', label: 'Aus' },
            ]}
          />
          <Text style={styles.note}>
            Kurze Vibration beim Wechsel des Bereichs, bei Schnellzugriffen und nach dem Speichern.
          </Text>
          {/* Round 3: which push notifications this device gets goes here. */}
        </>
      ),
    },
    {
      key: 'device',
      label: 'Konto und Gerät',
      hint: `${roleLabel(user) || 'Teammitglied'} · ${restaurant?.name ?? ''}`,
      content: (
        <>
          <Row label="Name" value={user ? `${user.firstName} ${user.lastName}` : '–'} />
          <Row label="E-Mail" value={user?.email ?? '–'} />
          <Row label="Rolle" value={roleLabel(user) || '–'} testID="settings-role" />
          <Row label="Restaurant" value={restaurant?.name ?? '–'} />
          <Row label="Gerätename" value={device?.name ?? '–'} />
          <Row label="Gerätekennung" value={tail(device?.id, 8)} />
          <Row label="Betriebssystem" value={platformLabel} />
          <View style={styles.divider} />
          <Text style={styles.subhead} accessibilityRole="header">
            Was dieses Gerät darf
          </Text>
          {describePermissions(permissions).map((p) => (
            <Row key={p.label} label={p.label} value={p.value} testID={`right-${p.label}`} />
          ))}
          <Text style={styles.note}>
            {device?.permissions
              ? 'Die Rechte dieses Geräts wurden beim Koppeln eingeschränkt. Ihre Restaurantleitung kann sie im Dashboard unter „Geräte“ ändern.'
              : 'Die Rechte folgen Ihrer Rolle im Restaurant. Ihre Restaurantleitung kann sie im Dashboard ändern.'}
          </Text>
        </>
      ),
    },
    {
      key: 'session',
      label: 'Sitzung',
      hint: expiresAt ? `Gültig bis ${formatDateTime(expiresAt)} Uhr` : 'Dauer der Anmeldung',
      content: (
        <>
          <Row label="Gültig bis" value={expiresAt ? `${formatDateTime(expiresAt)} Uhr` : '–'} />
          <Text style={styles.note}>
            Die Sitzung gilt 365 Tage ab der Anmeldung mit dem QR-Code. Ohne Verbindung zum Server
            endet sie nach 24 Stunden. Eine automatische Abmeldung bei Inaktivität gibt es nicht. Ihre
            Restaurantleitung kann dieses Gerät jederzeit im Dashboard sperren.
          </Text>
        </>
      ),
    },
    {
      key: 'app',
      label: 'App',
      hint: `Version ${appVersion}`,
      content: (
        <>
          <Row
            label="Version"
            value={buildNumber ? `${appVersion} (${buildNumber})` : appVersion}
            testID="settings-version"
          />
          {__DEV__ ? <Row label="Modus" value="Entwicklung" /> : null}
          <Row label="Server" value={apiHost} testID="settings-server" />
          <Pressable
            onPress={() => Linking.openURL('https://www.platzeo.de').catch(() => {})}
            accessibilityRole="link"
            testID="settings-website"
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.linkText}>www.platzeo.de öffnen</Text>
          </Pressable>
        </>
      ),
    },
  ];

  // Not part of a release build: Metro drops this branch with __DEV__.
  if (__DEV__) {
    sections.push({
      key: 'dev',
      label: 'Entwicklung',
      hint: 'Server-Adresse dieses Entwicklungs-Builds',
      bare: true,
      content: <DevServerField />,
    });
  }

  const current = sections.find((s) => s.key === selected) ?? sections[0];

  return (
    <Screen>
      <ScreenHeader title="Einstellungen" showBack backFallback="/(admin)/more" showAvatar={false} />

      <TwoPane
        placeholder={{ icon: SettingsIcon, title: 'Kein Bereich gewählt' }}
        detail={
          // On a phone every section is on the one page below.
          twoPane ? (
            <Sheet
              visible
              persistent
              onClose={() => {}}
              testID="settings-pane"
              title={current.label}
              subtitle={current.hint}
            >
              <View style={current.bare ? styles.sectionBare : styles.sectionBody}>{current.content}</View>
            </Sheet>
          ) : null
        }
      >
        <ScreenScroll testID="settings-scroll" contentStyle={{ gap: twoPane ? spacing.sm : spacing.lg }}>
          {twoPane
            ? sections.map((s) => {
                const active = s.key === current.key;
                return (
                  <Pressable
                    key={s.key}
                    onPress={() => {
                      haptics.selection();
                      setSelected(s.key);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${s.label}, ${s.hint}`}
                    testID={`settings-section-${s.key}`}
                    style={({ pressed }) => [
                      styles.navRow,
                      active && { backgroundColor: colors.surfaceContainerHigh },
                      pressed && { backgroundColor: colors.surfaceContainerLow },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.navLabel}>{s.label}</Text>
                      <Text style={styles.navHint} numberOfLines={1}>
                        {s.hint}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={colors.outline} />
                  </Pressable>
                );
              })
            : sections.map((s) => (
                <View key={s.key} style={styles.section} testID={`settings-section-${s.key}`}>
                  <Text style={styles.sectionLabel} accessibilityRole="header">
                    {s.label}
                  </Text>
                  <View style={s.bare ? styles.sectionBare : styles.sectionBody}>{s.content}</View>
                </View>
              ))}
        </ScreenScroll>
      </TwoPane>
    </Screen>
  );
}

/**
 * Dev builds only: point the app at another server. The whole component is
 * referenced from inside `if (__DEV__)`, so a release bundle does not
 * contain it; `setDevApiBase` does nothing there either.
 */
function DevServerField() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { logout } = useAuth();
  const [value, setValue] = useState(apiBase());
  const [stored, setStored] = useState<string | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(DEV_API_BASE_KEY)
      .then(setStored)
      .catch(() => {});
  }, []);

  const trimmed = value.trim().replace(/\/+$/, '');
  const valid = isValidApiBase(trimmed);
  const changed = trimmed !== apiBase();

  function apply(next: string | null) {
    Alert.alert(
      'Server wechseln?',
      'Die Anmeldung gilt nur für den bisherigen Server. Sie werden abgemeldet.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Wechseln',
          style: 'destructive',
          onPress: async () => {
            await logout();
            if (next) await SecureStore.setItemAsync(DEV_API_BASE_KEY, next).catch(() => {});
            else await SecureStore.deleteItemAsync(DEV_API_BASE_KEY).catch(() => {});
            setDevApiBase(next);
            setStored(next);
            setValue(apiBase());
            router.replace('/login');
          },
        },
      ],
    );
  }

  return (
    <>
      <Text style={styles.fieldLabel}>Server-Adresse</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder={defaultApiBase()}
        placeholderTextColor={colors.outline}
        accessibilityLabel="Server-Adresse"
        testID="dev-api-base"
        style={styles.input}
      />
      {!valid ? (
        <Text style={[styles.note, { color: colors.error }]}>
          Bitte eine Adresse wie http://192.168.1.20:3000 eingeben.
        </Text>
      ) : null}
      <View style={styles.buttonRow}>
        <Button onPress={() => apply(trimmed)} disabled={!valid || !changed} testID="dev-api-base-apply">
          Übernehmen
        </Button>
        {stored ? (
          <Button variant="secondary" onPress={() => apply(null)} testID="dev-api-base-reset">
            Zurücksetzen
          </Button>
        ) : null}
      </View>
      <Text style={styles.note}>
        Nur in Entwicklungs-Builds. Standard ist {defaultApiBase()}. Eine veröffentlichte App spricht immer mit
        www.platzeo.de.
      </Text>
    </>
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
    navRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 60,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
    },
    navLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    navHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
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
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.outlineVariant,
    },
    subhead: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    note: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
    fieldLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    input: {
      minHeight: 48,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.outlineVariant,
      paddingHorizontal: spacing.md,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    buttonRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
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
