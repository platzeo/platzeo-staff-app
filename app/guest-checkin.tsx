import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Check, Gift } from 'lucide-react-native';
import { api, ApiError, guestName, LoyaltyScanResult, Reservation, tableLabel } from '../lib/api';
import { messageFor } from '../lib/errors';
import { toast } from '../lib/toast';
import { formatDateRelative, formatTime } from '../lib/dates';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Sheet } from '../components/ui/sheet';
import { CameraPermission, ScanHint, ScanOverlay } from '../components/scan-overlay';
import { goBack } from '../components/dashboard/screen-header';
import { borderRadius, cameraColors, fonts, fontSize, spacing, type Palette } from '../lib/theme';
import { useStyles, useTheme } from '../lib/theme-context';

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

/** What the last code led to. The camera pauses while one of these shows. */
type Outcome =
  | { kind: 'loyalty'; data: LoyaltyScanResult }
  | { kind: 'seat'; reservation: Reservation }
  | { kind: 'done'; text: string }
  | { kind: 'problem'; text: string };

function describe(r: Reservation) {
  return `${guestName(r.guest)} · ${r.partySize} Pers.${r.table ? ` · ${tableLabel(r.table.name)}` : ''}`;
}

/**
 * Scans a guest's QR code: a reservation (the guest is seated) or a loyalty
 * card (a stamp or points are added). The code can also be typed in, for a
 * camera that does not focus or a code that is damaged.
 */
export default function GuestCheckinScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [processing, setProcessing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [seating, setSeating] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const back = () => goBack('/(admin)/dashboard');
  const reset = () => {
    setOutcome(null);
    setProcessing(false);
  };

  async function tryLoyalty(data: string) {
    const token = extractLoyaltyToken(data);
    if (!token) return false;
    try {
      const res = await api.loyaltyScan(token);
      setOutcome({ kind: 'loyalty', data: res });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return false;
      throw e;
    }
  }

  async function handleCode(data: string) {
    if (processing || outcome) return;
    setProcessing(true);

    const resId = extractReservationId(data);

    try {
      if (resId) {
        try {
          const r = await api.reservation(resId);
          handleReservation(r);
          return;
        } catch (e) {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
          // fall through to loyalty
        }
      }

      const matched = await tryLoyalty(data);
      if (!matched) {
        setOutcome({
          kind: 'problem',
          text: 'Dieser Code gehört weder zu einer Reservierung noch zu einer Treuekarte dieses Restaurants.',
        });
      }
    } catch (e) {
      setOutcome({ kind: 'problem', text: messageFor(e, 'Der Code konnte nicht geprüft werden.') });
    } finally {
      setProcessing(false);
    }
  }

  function handleReservation(r: Reservation) {
    if (r.status === 'seated') {
      setOutcome({ kind: 'done', text: `${describe(r)} ist bereits am Tisch.` });
    } else if (r.status === 'cancelled') {
      setOutcome({ kind: 'problem', text: `Die Reservierung von ${guestName(r.guest)} wurde abgesagt.` });
    } else if (r.status === 'no_show') {
      setOutcome({ kind: 'problem', text: `Die Reservierung von ${guestName(r.guest)} ist als No-Show markiert.` });
    } else if (r.status === 'completed') {
      setOutcome({ kind: 'problem', text: `Der Besuch von ${guestName(r.guest)} ist bereits abgeschlossen.` });
    } else {
      setOutcome({ kind: 'seat', reservation: r });
    }
  }

  async function seat(r: Reservation) {
    setSeating(true);
    try {
      await api.updateReservation(r.id, { status: 'seated' });
      setOutcome({ kind: 'done', text: `${describe(r)} ist am Tisch.` });
    } catch (e) {
      toast.error(messageFor(e, 'Der Gast konnte nicht gesetzt werden.'));
    } finally {
      setSeating(false);
    }
  }

  function submitManual() {
    const code = manualCode.trim();
    if (!code) return;
    setManualOpen(false);
    setManualCode('');
    handleCode(code);
  }

  const manualButton = (
    <Button
      variant="secondary"
      onPress={() => setManualOpen(true)}
      fullWidth
      testID="checkin-manual"
    >
      Code eingeben
    </Button>
  );

  const manualSheet = (
    <Sheet
      visible={manualOpen}
      onClose={() => setManualOpen(false)}
      title="Code eingeben"
      subtitle="Geben Sie den Code der Reservierung oder der Treuekarte ein."
      testID="checkin-manual-sheet"
      footer={
        <Button onPress={submitManual} fullWidth size="lg" disabled={!manualCode.trim()} testID="checkin-manual-submit">
          Code prüfen
        </Button>
      }
    >
      <Input
        label="Code oder Link"
        value={manualCode}
        onChangeText={setManualCode}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="go"
        onSubmitEditing={submitManual}
        testID="checkin-manual-input"
      />
    </Sheet>
  );

  const panel = outcome ? (
    outcome.kind === 'loyalty' ? (
      <LoyaltyCard
        data={outcome.data}
        onDone={back}
        onAgain={reset}
        onUpdated={(next) =>
          setOutcome((prev) =>
            prev && prev.kind === 'loyalty'
              ? { kind: 'loyalty', data: { ...prev.data, card: { ...prev.data.card, ...next } } }
              : prev,
          )
        }
      />
    ) : outcome.kind === 'seat' ? (
      <View style={styles.card} testID="checkin-seat">
        <Text style={styles.cardTitle}>Gast an den Tisch setzen?</Text>
        <Text style={styles.cardText}>
          {describe(outcome.reservation)}
          {'\n'}
          {formatDateRelative(outcome.reservation.date)}, {formatTime(outcome.reservation.time)} Uhr
        </Text>
        <View style={styles.btnRow}>
          <Button onPress={reset} variant="secondary" style={{ flex: 1 }} disabled={seating} testID="checkin-seat-cancel">
            Abbrechen
          </Button>
          <Button
            onPress={() => seat(outcome.reservation)}
            style={{ flex: 1 }}
            loading={seating}
            testID="checkin-seat-confirm"
          >
            Setzen
          </Button>
        </View>
      </View>
    ) : outcome.kind === 'done' ? (
      <View style={styles.card} testID="checkin-done">
        <Check size={26} color={colors.accent} />
        <Text style={styles.cardText}>{outcome.text}</Text>
        <View style={styles.btnRow}>
          <Button onPress={reset} variant="secondary" style={{ flex: 1 }} testID="checkin-again">
            Weiterer Code
          </Button>
          <Button onPress={back} style={{ flex: 1 }} testID="checkin-finish">
            Fertig
          </Button>
        </View>
      </View>
    ) : (
      <View style={styles.card} accessibilityRole="alert" testID="checkin-problem">
        <Text style={styles.cardText}>{outcome.text}</Text>
        <Button onPress={reset} fullWidth testID="checkin-again">
          Erneut versuchen
        </Button>
      </View>
    )
  ) : processing ? (
    <View style={styles.card} accessibilityRole="progressbar" testID="checkin-progress">
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.cardText}>Der Code wird geprüft …</Text>
    </View>
  ) : null;

  if (!permission) {
    return <View style={styles.container} />;
  }

  if (!permission.granted) {
    // Without the camera the screen still works with a typed code.
    return (
      <View style={styles.noCamera}>
        {panel ? (
          <View style={styles.noCameraPanel}>{panel}</View>
        ) : (
          <CameraPermission
            text="Die Kamera wird benötigt, um den QR-Code einer Reservierung oder Treuekarte zu scannen. Sie können den Code auch eintippen."
            onAllow={requestPermission}
            onBack={back}
            extra={manualButton}
          />
        )}
        {manualSheet}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={processing || outcome || manualOpen ? undefined : ({ data }) => handleCode(data)}
      />

      <ScanOverlay title="QR-Code scannen" subtitle="Reservierung oder Treuekarte" onBack={back}>
        {panel ?? (
          <View style={styles.idle}>
            <ScanHint>Halten Sie die Kamera auf den QR-Code.</ScanHint>
            <View style={{ alignSelf: 'center', minWidth: 200 }}>{manualButton}</View>
          </View>
        )}
      </ScanOverlay>
      {manualSheet}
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
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [working, setWorking] = useState<'stamp' | 'redeem' | null>(null);
  const { card, program, guest } = data;
  const isStamp = program.mode === 'stamp';
  const canRedeem =
    isStamp && card.stampCount >= program.stampsRequired && program.stampsRequired > 0;
  const usable = card.status === 'active';
  const perVisit = program.pointsPerVisit || 1;

  async function stamp() {
    setWorking('stamp');
    try {
      const delta = isStamp ? 1 : perVisit;
      const updated = await api.loyaltyAdjust(card.id, delta, 'earn');
      onUpdated(updated);
      toast.success(isStamp ? 'Stempel eingetragen.' : `${delta} Punkte gutgeschrieben.`);
    } catch (e) {
      toast.error(messageFor(e, 'Die Karte konnte nicht gestempelt werden.'));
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
      toast.success('Prämie eingelöst.');
    } catch (e) {
      toast.error(messageFor(e, 'Die Prämie konnte nicht eingelöst werden.'));
    } finally {
      setWorking(null);
    }
  }

  return (
    <View style={styles.card} testID="checkin-loyalty">
      <View style={styles.loyaltyHeader}>
        <Gift size={24} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{guestName(guest)}</Text>
          <Text style={styles.cardMeta}>Karte {card.cardNumber}</Text>
        </View>
      </View>

      <View style={styles.progressBlock}>
        <Text style={styles.progressValue} testID="loyalty-balance">
          {isStamp ? `${card.stampCount} / ${program.stampsRequired}` : card.pointsBalance}
        </Text>
        <Text style={styles.cardMeta}>
          {isStamp ? 'Stempel' : 'Punkte'}
          {program.rewardTitle ? `  ·  ${program.rewardTitle}` : ''}
        </Text>
      </View>

      {!usable ? (
        <Text style={styles.cardWarning}>
          {card.status === 'blocked'
            ? 'Diese Karte ist gesperrt.'
            : card.status === 'expired'
              ? 'Diese Karte ist abgelaufen.'
              : 'Diese Karte ist nicht aktiv.'}
        </Text>
      ) : null}

      <View style={styles.btnRow}>
        <Button
          onPress={stamp}
          loading={working === 'stamp'}
          disabled={working !== null || !usable}
          style={{ flex: 1 }}
          testID="loyalty-earn"
        >
          {isStamp ? '1 Stempel eintragen' : `${perVisit} Punkte gutschreiben`}
        </Button>
        {canRedeem ? (
          <Button
            onPress={redeem}
            loading={working === 'redeem'}
            disabled={working !== null || !usable}
            variant="secondary"
            style={{ flex: 1 }}
            testID="loyalty-redeem"
          >
            Prämie einlösen
          </Button>
        ) : null}
      </View>
      <View style={styles.btnRow}>
        <Button onPress={onAgain} variant="ghost" style={{ flex: 1 }} testID="checkin-again">
          Weiterer Code
        </Button>
        <Button onPress={onDone} variant="ghost" style={{ flex: 1 }} testID="checkin-finish">
          Fertig
        </Button>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: cameraColors.backdrop,
    },
    noCamera: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    noCameraPanel: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    idle: {
      gap: spacing.md,
      alignSelf: 'stretch',
    },
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      padding: spacing.lg,
      gap: spacing.md,
      alignItems: 'center',
      maxWidth: 420,
      width: '100%',
      alignSelf: 'center',
    },
    cardTitle: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.lg,
      color: colors.onSurface,
    },
    cardText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurface,
      textAlign: 'center',
    },
    cardMeta: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    cardWarning: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.error,
      textAlign: 'center',
    },
    btnRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      alignSelf: 'stretch',
    },
    loyaltyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      alignSelf: 'stretch',
    },
    progressBlock: {
      alignItems: 'center',
      gap: 2,
    },
    progressValue: {
      fontFamily: fonts.displayBold,
      fontSize: 32,
      color: colors.onSurface,
      letterSpacing: -0.5,
    },
  });
