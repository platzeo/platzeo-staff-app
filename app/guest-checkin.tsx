import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Camera, Check } from 'lucide-react-native';
import { router, Stack } from 'expo-router';
import { api } from '../lib/api';
import { Button } from '../components/ui/button';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function extractReservationId(data: string): string | null {
  const m = data.match(UUID_RE);
  return m ? m[0] : null;
}

export default function GuestCheckinScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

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
        <Stack.Screen options={{ title: 'Gast Check-in' }} />
        <View style={styles.permissionCard}>
          <View style={styles.permIcon}>
            <Camera size={28} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>Kamera-Zugriff</Text>
          <Text style={styles.permissionText}>
            Die Kamera wird benötigt, um den Reservierungs-QR zu scannen.
          </Text>
          <Button onPress={requestPermission} fullWidth size="md">
            Kamera erlauben
          </Button>
          <Button onPress={() => router.back()} variant="ghost" fullWidth>
            Abbrechen
          </Button>
        </View>
      </View>
    );
  }

  async function handleBarCodeScanned({ data }: { data: string }) {
    if (scanned || processing) return;

    const id = extractReservationId(data);
    if (!id) {
      setScanned(true);
      Alert.alert(
        'Ungültiger QR-Code',
        'Dieser QR-Code enthält keine Reservierungs-ID.',
        [{ text: 'Nochmal scannen', onPress: () => setScanned(false) }],
      );
      return;
    }

    setScanned(true);
    setProcessing(true);

    try {
      const r = await api.reservation(id);
      if (r.status === 'seated') {
        setSuccess(
          `${guestName(r.guest)} sitzt bereits${r.table ? ' · Tisch ' + r.table.name : ''}.`,
        );
        return;
      }
      if (r.status === 'cancelled' || r.status === 'no_show') {
        Alert.alert(
          'Nicht möglich',
          `Reservierung ist ${r.status === 'cancelled' ? 'abgesagt' : 'No-Show'}.`,
          [{ text: 'Nochmal scannen', onPress: reset }],
        );
        return;
      }
      Alert.alert(
        'Gast setzen?',
        `${guestName(r.guest)} · ${r.partySize} Pers.${
          r.table ? '  ·  Tisch ' + r.table.name : ''
        }`,
        [
          { text: 'Abbrechen', style: 'cancel', onPress: reset },
          {
            text: 'Setzen',
            onPress: async () => {
              try {
                await api.updateReservation(r.id, { status: 'seated' });
                setSuccess(
                  `${guestName(r.guest)} gesetzt${r.table ? ' · Tisch ' + r.table.name : ''}.`,
                );
              } catch (e: any) {
                Alert.alert('Fehler', e.message || 'Aktion fehlgeschlagen', [
                  { text: 'OK', onPress: reset },
                ]);
              }
            },
          },
        ],
      );
    } catch (e: any) {
      Alert.alert(
        'Nicht gefunden',
        e.message || 'Reservierung konnte nicht geladen werden.',
        [{ text: 'Nochmal scannen', onPress: reset }],
      );
    } finally {
      setProcessing(false);
    }
  }

  function reset() {
    setScanned(false);
    setProcessing(false);
    setSuccess(null);
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Gast Check-in' }} />
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
      />

      <View style={styles.overlay}>
        <View style={styles.overlaySection}>
          <Text style={styles.title}>Gast Check-in</Text>
          <Text style={styles.subtitle}>
            Reservierungs-QR des Gastes scannen
          </Text>
        </View>

        <View style={styles.scanRow}>
          <View style={styles.overlayFill} />
          <View style={styles.scanFrame}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>
          <View style={styles.overlayFill} />
        </View>

        <View style={styles.overlaySection}>
          {success ? (
            <View style={styles.successCard}>
              <View style={styles.successIcon}>
                <Check size={22} color={colors.onPrimary} />
              </View>
              <Text style={styles.successText}>{success}</Text>
              <View style={styles.btnRow}>
                <Button onPress={reset} variant="secondary">
                  Nochmal
                </Button>
                <Button onPress={() => router.back()}>Fertig</Button>
              </View>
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

function guestName(g: { firstName: string | null; lastName: string | null } | null) {
  if (!g) return 'Gast';
  return `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim() || 'Gast';
}

const SCAN_SIZE = 260;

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
  },
  overlaySection: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  overlayFill: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  scanRow: {
    flexDirection: 'row',
    height: SCAN_SIZE,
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
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 8,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 8,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 8,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 8,
  },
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
  successCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.md,
    width: '100%',
    maxWidth: 340,
  },
  successIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    textAlign: 'center',
  },
  btnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
