import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloudOff, TriangleAlert } from 'lucide-react-native';
import { api } from '../../lib/api';
import { useDayLoadedAt } from '../../lib/day-cache';
import { untilLabel } from '../../lib/payment-words';
import { netStatus, useNetState } from '../../lib/net-status';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

// While the banner is up, ask the server this often whether it is back.
const PROBE_MS = 8000;

/**
 * Sits above every screen while the server cannot be reached or answers
 * with errors. "Erneut versuchen" reloads every mounted screen; the banner
 * also checks on its own and goes away when a request succeeds.
 */
export function OfflineBanner({ topInset = true }: { topInset?: boolean }) {
  const state = useNetState();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [busy, setBusy] = useState(false);
  const loadedAt = useDayLoadedAt();

  useEffect(() => {
    if (state === 'online') return;
    const id = setInterval(() => {
      // Any answer flips the state back to online through lib/api.ts.
      api.ping().catch(() => {});
    }, PROBE_MS);
    return () => clearInterval(id);
  }, [state]);

  if (state === 'online') return null;

  const offline = state === 'offline';
  const Icon = offline ? CloudOff : TriangleAlert;

  const retry = async () => {
    if (busy) return;
    setBusy(true);
    await api.ping().catch(() => {});
    // Recovery already reloads the screens; when still down, reload anyway
    // so screens in the error state show that something happened.
    if (netStatus.get() !== 'online') netStatus.retry();
    setBusy(false);
  };

  return (
    <View
      style={[styles.banner, { paddingTop: (topInset ? insets.top : 0) + spacing.sm }]}
      accessibilityRole="alert"
      testID="offline-banner"
    >
      <Icon size={18} color={colors.onWarningContainer} />
      <View style={styles.texts}>
        <Text style={styles.title}>
          {offline ? 'Keine Verbindung zum Server' : 'Der Server meldet einen Fehler'}
        </Text>
        <Text style={styles.hint} testID="offline-as-of">
          {loadedAt
            ? `Stand von ${untilLabel(loadedAt)}. Änderungen werden nicht gespeichert.`
            : 'Änderungen werden nicht gespeichert.'}
        </Text>
      </View>
      <Pressable
        onPress={retry}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Erneut versuchen"
        testID="offline-retry"
        hitSlop={8}
        style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.onWarningContainer} />
        ) : (
          <Text style={styles.retryText}>Erneut versuchen</Text>
        )}
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      backgroundColor: colors.warningContainer,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    texts: {
      flex: 1,
      gap: 1,
    },
    title: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
    },
    hint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onWarningContainer,
    },
    retry: {
      minHeight: 36,
      minWidth: 48,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.sm,
    },
    retryText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
      textDecorationLine: 'underline',
    },
  });
