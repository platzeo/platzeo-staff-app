import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../lib/auth-context';
import { messageFor, MESSAGES } from '../lib/errors';
import { homeHref } from '../lib/navigation';
import { Button } from '../components/ui/button';
import { CameraPermission, ScanHint, ScanOverlay } from '../components/scan-overlay';
import { goBack } from '../components/dashboard/screen-header';
import { borderRadius, cameraColors, fonts, fontSize, spacing, type Palette } from '../lib/theme';
import { useStyles, useTheme } from '../lib/theme-context';

// Both link forms carry the same code. `platzeo-staff://` is what the
// dashboard shows today and what the old apps also claim; only this app
// answers to `com.platzeo.staff://` (app.json names `platzeo-staff`, the
// plugin plugins/with-package-scheme.js adds the package name).
const LOGIN_QR = /^(?:platzeo-staff|com\.platzeo\.staff):\/\/login\?token=([a-f0-9]{64})$/;

/** Scans the login QR code from the web dashboard. */
export default function ScanScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { loginWithQr, user } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [processing, setProcessing] = useState(false);
  // What went wrong with the last code. The camera pauses while it shows.
  const [problem, setProblem] = useState<string | null>(null);

  const back = () => goBack(user ? '/(admin)/more' : '/login');

  if (!permission) {
    return <View style={styles.container} />;
  }

  if (!permission.granted) {
    return (
      <CameraPermission
        text="Die Kamera wird benötigt, um den QR-Code für die Anmeldung zu scannen."
        onAllow={requestPermission}
        onBack={back}
      />
    );
  }

  async function handleBarCodeScanned({ data }: { data: string }) {
    if (processing || problem) return;

    const match = data.match(LOGIN_QR);
    if (!match) {
      setProblem('Das ist kein Anmelde-Code von Platzeo. Bitte scannen Sie den Code aus dem Platzeo-Dashboard.');
      return;
    }

    setProcessing(true);
    try {
      const permissions = await loginWithQr(match[1]);
      router.replace(homeHref(permissions));
    } catch (err) {
      setProblem(messageFor(err, MESSAGES.loginCodeSpent));
    } finally {
      setProcessing(false);
    }
  }

  return (
    <View style={styles.container}>
      {/* The camera picture is dark in both themes: light status bar icons. */}
      <StatusBar style="light" />
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={processing || problem ? undefined : handleBarCodeScanned}
      />

      <ScanOverlay
        title="QR-Code scannen"
        subtitle="Scannen Sie den Code aus dem Platzeo-Dashboard."
        onBack={back}
      >
        {processing ? (
          <View style={styles.card} accessibilityRole="progressbar" testID="login-progress">
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.cardText}>Sie werden angemeldet …</Text>
          </View>
        ) : problem ? (
          <View style={styles.card} accessibilityRole="alert" testID="scan-problem">
            <Text style={styles.cardText}>{problem}</Text>
            <Button onPress={() => setProblem(null)} fullWidth testID="scan-again">
              Erneut scannen
            </Button>
          </View>
        ) : (
          <ScanHint>Halten Sie die Kamera auf den QR-Code.</ScanHint>
        )}
      </ScanOverlay>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: cameraColors.backdrop,
    },
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      padding: spacing.lg,
      gap: spacing.md,
      alignItems: 'center',
      maxWidth: 380,
      width: '100%',
    },
    cardText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurface,
      textAlign: 'center',
    },
  });
