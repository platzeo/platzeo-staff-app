import { useState } from 'react';
import { Alert, Dimensions, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Path } from 'react-native-svg';
import { Camera, Check, Gift } from 'lucide-react-native';
import { router, Stack } from 'expo-router';
import { api, ApiError, LoyaltyScanResult } from '../lib/api';
import { Button } from '../components/ui/button';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function extractReservationId(data: string): string | null {
  const m = data.match(UUID_RE);
  return m ? m[0] : null;
}

function extractLoyaltyToken(data: string): string | null {
  // qrToken is URL-safe base64, ~43 chars. If scanned payload is a URL, take
  // the last path segment; otherwise use the raw string.
  let candidate = data.trim();
  const urlMatch = candidate.match(/[?&]token=([A-Za-z0-9_\-]+)/);
  if (urlMatch) candidate = urlMatch[1];
  else if (candidate.includes('/')) {
    const parts = candidate.split(/[?#]/)[0].split('/').filter(Boolean);
    candidate = parts[parts.length - 1] ?? candidate;
  }
  if (/^[A-Za-z0-9_\-]{16,128}$/.test(candidate)) return candidate;
  return null;
}

export default function GuestCheckinScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [loyalty, setLoyalty] = useState<LoyaltyScanResult | null>(null);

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
        <Stack.Screen options={{ title: 'QR Scan' }} />
        <View style={styles.permissionCard}>
          <View style={styles.permIcon}>
            <Camera size={28} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>Kamera-Zugriff</Text>
          <Text style={styles.permissionText}>
            Die Kamera wird benötigt, um Reservierungs- oder Treuekarten-QRs zu
            scannen.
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

  function reset() {
    setScanned(false);
    setProcessing(false);
    setSuccess(null);
    setLoyalty(null);
  }

  async function tryLoyalty(data: string) {
    const token = extractLoyaltyToken(data);
    if (!token) return false;
    try {
      const res = await api.loyaltyScan(token);
      setLoyalty(res);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return false;
      throw e;
    }
  }

  async function handleBarCodeScanned({ data }: { data: string }) {
    if (scanned || processing) return;
    setScanned(true);
    setProcessing(true);

    const resId = extractReservationId(data);

    try {
      if (resId) {
        try {
          const r = await api.reservation(resId);
          await handleReservation(r);
          return;
        } catch (e) {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
          // fall through to loyalty
        }
      }

      const matched = await tryLoyalty(data);
      if (!matched) {
        Alert.alert(
          'Unbekannter QR-Code',
          'Dieser Code gehört weder zu einer Reservierung noch zu einer Treuekarte.',
          [{ text: 'Nochmal scannen', onPress: reset }],
        );
      }
    } catch (e: any) {
      Alert.alert('Fehler', e.message || 'Abfrage fehlgeschlagen.', [
        { text: 'Nochmal scannen', onPress: reset },
      ]);
    } finally {
      setProcessing(false);
    }
  }

  async function handleReservation(r: {
    id: string;
    status: string;
    partySize: number;
    guest: { firstName: string | null; lastName: string | null } | null;
    table: { name: string } | null;
  }) {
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
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'QR Scan' }} />
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
      />

      <ScanMask />

      <View style={styles.overlay}>
        <View style={styles.overlayTop}>
          <Text style={styles.title}>QR scannen</Text>
          <Text style={styles.subtitle}>
            Reservierung oder Treuekarte
          </Text>
        </View>

        <View style={styles.scanFrame}>
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
        </View>

        <View style={styles.overlayBottom}>
          {loyalty ? (
            <LoyaltyCard
              data={loyalty}
              onDone={() => router.back()}
              onAgain={reset}
              onUpdated={(next) =>
                setLoyalty((prev) =>
                  prev ? { ...prev, card: { ...prev.card, ...next } } : prev,
                )
              }
            />
          ) : success ? (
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
              {processing
                ? 'Wird überprüft…'
                : 'Halten Sie die Kamera auf den QR-Code'}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

function LoyaltyCard({
  data,
  onDone,
  onAgain,
  onUpdated,
}: {
  data: LoyaltyScanResult;
  onDone: () => void;
  onAgain: () => void;
  onUpdated: (next: {
    stampCount: number;
    pointsBalance: number;
    redeemedCount: number;
  }) => void;
}) {
  const [working, setWorking] = useState<'stamp' | 'redeem' | null>(null);
  const { card, program, guest } = data;
  const isStamp = program.mode === 'stamp';
  const current = isStamp ? card.stampCount : card.pointsBalance;
  const goal = isStamp ? program.stampsRequired : program.stampsRequired; // points reward threshold varies; show stamp-only goal
  const canRedeem =
    isStamp && card.stampCount >= program.stampsRequired && program.stampsRequired > 0;

  async function stamp() {
    setWorking('stamp');
    try {
      const delta = isStamp ? 1 : program.pointsPerVisit || 1;
      const updated = await api.loyaltyAdjust(card.id, delta, 'earn');
      onUpdated(updated);
    } catch (e: any) {
      Alert.alert('Fehler', e.message || 'Aktion fehlgeschlagen');
    } finally {
      setWorking(null);
    }
  }

  async function redeem() {
    setWorking('redeem');
    try {
      const delta = isStamp ? -program.stampsRequired : -1;
      const updated = await api.loyaltyAdjust(card.id, delta, 'redeem');
      onUpdated(updated);
    } catch (e: any) {
      Alert.alert('Fehler', e.message || 'Aktion fehlgeschlagen');
    } finally {
      setWorking(null);
    }
  }

  const name = `${guest.firstName ?? ''} ${guest.lastName ?? ''}`.trim() || 'Gast';

  return (
    <View style={styles.loyaltyCard}>
      <View style={styles.loyaltyHeader}>
        <View style={styles.loyaltyIcon}>
          <Gift size={22} color={colors.onPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.loyaltyName}>{name}</Text>
          <Text style={styles.loyaltyMeta}>Karte {card.cardNumber}</Text>
        </View>
      </View>

      <View style={styles.progressBlock}>
        <Text style={styles.progressValue}>
          {isStamp ? `${card.stampCount} / ${program.stampsRequired}` : card.pointsBalance}
        </Text>
        <Text style={styles.progressLabel}>
          {isStamp ? 'Stempel' : 'Punkte'}
          {program.rewardTitle ? `  ·  ${program.rewardTitle}` : ''}
        </Text>
      </View>

      <View style={styles.btnRow}>
        <Button
          onPress={stamp}
          loading={working === 'stamp'}
          disabled={working !== null}
          style={{ flex: 1 }}
        >
          {isStamp ? '+1 Stempel' : `+${program.pointsPerVisit || 1} Pkt`}
        </Button>
        {canRedeem ? (
          <Button
            onPress={redeem}
            loading={working === 'redeem'}
            disabled={working !== null}
            variant="secondary"
            style={{ flex: 1 }}
          >
            Einlösen
          </Button>
        ) : null}
      </View>
      <View style={styles.btnRow}>
        <Button onPress={onAgain} variant="ghost" style={{ flex: 1 }}>
          Nochmal
        </Button>
        <Button onPress={onDone} variant="ghost" style={{ flex: 1 }}>
          Fertig
        </Button>
      </View>
    </View>
  );
}

function guestName(g: { firstName: string | null; lastName: string | null } | null) {
  if (!g) return 'Gast';
  return `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim() || 'Gast';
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
    alignSelf: 'stretch',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  overlayBottom: {
    flex: 1,
    alignSelf: 'stretch',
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
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 24,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 24,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 24,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 24,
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
    alignSelf: 'stretch',
  },
  loyaltyCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    width: '100%',
    maxWidth: 360,
  },
  loyaltyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  loyaltyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loyaltyName: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.md,
    color: colors.onSurface,
  },
  loyaltyMeta: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  progressBlock: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  progressValue: {
    fontFamily: fonts.displayBold,
    fontSize: 32,
    color: colors.primary,
    letterSpacing: -0.5,
  },
  progressLabel: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    textAlign: 'center',
  },
});
