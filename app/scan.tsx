import { useState } from 'react';
import { View, Text, StyleSheet, Alert, Dimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Path } from 'react-native-svg';
import { Camera, Hourglass } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuth } from '../lib/auth-context';
import { Button } from '../components/ui/button';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';

export default function ScanScreen() {
  const { loginWithQr } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [processing, setProcessing] = useState(false);

  if (!permission) {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Kamera wird geladen…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.container, { backgroundColor: colors.surface }]}>
        <View style={styles.permissionCard}>
          <View style={styles.permIcon}>
            <Camera size={28} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>Kamera-Zugriff</Text>
          <Text style={styles.permissionText}>
            Die Kamera wird benötigt, um den QR-Code zu scannen.
          </Text>
          <Button onPress={requestPermission} fullWidth size="md">
            Kamera erlauben
          </Button>
        </View>
      </View>
    );
  }

  async function handleBarCodeScanned({ data }: { data: string }) {
    if (scanned || processing) return;

    const match = data.match(/^platzeo-staff:\/\/login\?token=([a-f0-9]{64})$/);
    if (!match) {
      setScanned(true);
      Alert.alert(
        'Ungültiger QR-Code',
        'Dieser QR-Code ist kein platzeo Staff Login-Code.',
        [{ text: 'Nochmal scannen', onPress: () => setScanned(false) }]
      );
      return;
    }

    setScanned(true);
    setProcessing(true);

    try {
      await loginWithQr(match[1]);
      router.replace('/(admin)/dashboard');
    } catch (err: any) {
      Alert.alert(
        'Anmeldung fehlgeschlagen',
        err.message || 'Der QR-Code ist abgelaufen oder wurde bereits verwendet.',
        [{ text: 'Nochmal scannen', onPress: () => { setScanned(false); setProcessing(false); } }]
      );
    }
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
      />

      <ScanMask />


      <View style={styles.overlay}>
        <View style={styles.overlayTop}>
          <Text style={styles.title}>QR-Code scannen</Text>
          <Text style={styles.subtitle}>
            Scannen Sie den Code aus dem platzeo Dashboard
          </Text>
        </View>

        <View style={styles.scanFrame}>
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
        </View>

        <View style={styles.overlayBottom}>
          {processing ? (
            <View style={styles.statusBadge}>
              <Hourglass size={16} color={colors.onPrimary} />
              <Text style={styles.statusText}>Wird angemeldet…</Text>
            </View>
          ) : (
            <Text style={styles.hint}>
              Halten Sie die Kamera auf den QR-Code
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const SCAN_SIZE = 260;
const SCAN_RADIUS = 28;

function ScanMask() {
  const { width, height } = Dimensions.get('window');
  const x = (width - SCAN_SIZE) / 2;
  const y = (height - SCAN_SIZE) / 2;
  const r = SCAN_RADIUS;
  const outer = `M0 0 H${width} V${height} H0 Z`;
  const inner =
    `M${x + r} ${y}` +
    ` H${x + SCAN_SIZE - r}` +
    ` A${r} ${r} 0 0 1 ${x + SCAN_SIZE} ${y + r}` +
    ` V${y + SCAN_SIZE - r}` +
    ` A${r} ${r} 0 0 1 ${x + SCAN_SIZE - r} ${y + SCAN_SIZE}` +
    ` H${x + r}` +
    ` A${r} ${r} 0 0 1 ${x} ${y + SCAN_SIZE - r}` +
    ` V${y + r}` +
    ` A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
  return (
    <Svg
      style={StyleSheet.absoluteFillObject}
      width={width}
      height={height}
      pointerEvents="none"
    >
      <Path d={`${outer} ${inner}`} fill="rgba(0,0,0,0.6)" fillRule="evenodd" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    color: '#fff',
    fontFamily: fonts.sans,
    fontSize: fontSize.md,
  },
  permissionCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
    maxWidth: 340,
    margin: spacing.lg,
  },
  permIcon: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.xl,
    color: colors.onSurface,
  },
  permissionText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 22,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  overlayTop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  overlayBottom: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  scanFrame: {
    width: SCAN_SIZE,
    height: SCAN_SIZE,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: colors.primary,
  },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 24 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 24 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 24 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 24 },
  title: {
    color: '#fff',
    fontFamily: fonts.displayBold,
    fontSize: fontSize.xxl,
    marginBottom: spacing.xs,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.7)',
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    textAlign: 'center',
  },
  hint: {
    color: 'rgba(255,255,255,0.6)',
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.full,
  },
  statusText: {
    color: colors.onPrimary,
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
  },
});
