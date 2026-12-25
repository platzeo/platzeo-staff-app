import { useEffect, useRef, useState } from 'react';
import { formatUnitsDative, unitLabel } from '../lib/units';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { Check, Gift } from 'lucide-react-native';
import { askAfterChange, changedMeanwhile } from '../lib/reservation-changes';
import { waitingSentence, waitsForGuest } from '../lib/reservation-state';
import { api, ApiError, guestName, LoyaltyReward, LoyaltyScanResult, Reservation, tableLabel, TicketFacts, VoucherAtTill } from '../lib/api';
import { TicketCard, type TicketOutcome } from '../components/checkin/ticket-card';
import { VoucherTill } from '../components/checkin/voucher-till';
import { useVouchersShown } from '../lib/use-vouchers';
import { readTicketCode, readVoucherCode } from '../lib/voucher-code';
import { useAuth } from '../lib/auth-context';
import { messageFor, MESSAGES } from '../lib/errors';
import { appEvents } from '../lib/events';
import { haptics } from '../lib/haptics';
import { useKeyboardOverlap } from '../lib/keyboard';
import { PERMISSION, refusedMessage } from '../lib/permissions';
import { toast } from '../lib/toast';
import { useQuery } from '../lib/use-query';
import { formatDateRelative, formatTime } from '../lib/dates';
import { Button } from '../components/ui/button';
import { FontScaleRemount } from '../components/ui/font-scale-remount';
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
  | { kind: 'voucher'; voucher: VoucherAtTill }
  | { kind: 'ticket'; ticket: TicketOutcome }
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
  const { can } = useAuth();
  const insets = useSafeAreaInsets();
  const maySeat = can(PERMISSION.reservationsStatus);
  const vouchersShown = useVouchersShown();
  /** What this device can read, for the words around the camera. */
  const kinds = [
    maySeat || can(PERMISSION.reservationsRead) ? 'Reservierung' : '',
    can(PERMISSION.loyaltyScan) ? 'Treuekarte' : '',
    vouchersShown ? 'Gutschein' : '',
    can(PERMISSION.eventsCheckIn) ? 'Veranstaltung' : '',
  ].filter(Boolean);
  const kindsText = kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} oder ${kinds[kinds.length - 1]}` : (kinds[0] ?? 'Reservierung');
  const [ticketWorking, setTicketWorking] = useState(false);
  // The amount of the bill is typed on this screen: its button stays above the keyboard.
  const [rootHeight, setRootHeight] = useState(0);
  const keyboardOverlap = useKeyboardOverlap(rootHeight);
  const [permission, requestPermission] = useCameraPermissions();
  const [processing, setProcessing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [seating, setSeating] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const manualInput = useRef<TextInput>(null);
  // "Code eingeben" means typing: the cursor goes into the field once the
  // sheet stands (S2SF-03). Focusing during the slide-in was ignored.
  useEffect(() => {
    if (!manualOpen) return;
    const timer = setTimeout(() => manualInput.current?.focus(), 400);
    return () => clearTimeout(timer);
  }, [manualOpen]);

  const back = () => goBack('/(admin)/dashboard');
  const reset = () => {
    setOutcome(null);
    setProcessing(false);
  };

  async function tryLoyalty(data: string) {
    const token = extractLoyaltyToken(data);
    if (!token) return false;
    // A device without the right is told so instead of "unknown code".
    if (!can(PERMISSION.loyaltyScan)) {
      setOutcome({ kind: 'problem', text: refusedMessage(PERMISSION.loyaltyScan) ?? MESSAGES.forbidden });
      return true;
    }
    try {
      const res = await api.loyaltyScan(token);
      setOutcome({ kind: 'loyalty', data: res });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return false;
      throw e;
    }
  }

  async function checkIn(code: string, undo = false) {
    // A device without the right is told so instead of "unknown code".
    if (!can(PERMISSION.eventsCheckIn)) {
      setOutcome({ kind: 'problem', text: refusedMessage(PERMISSION.eventsCheckIn) ?? MESSAGES.forbidden });
      return;
    }
    setTicketWorking(true);
    try {
      const { already, payment, ...facts } = await api.checkInTicket(code, undo);
      if (undo) {
        toast.success('Zurückgenommen.');
        return reset();
      }
      if (already) haptics.warning();
      else haptics.success();
      setOutcome({ kind: 'ticket', ticket: { ok: true, code, facts, already, payment } });
    } catch (e) {
      haptics.warning();
      const body = e instanceof ApiError ? e.body : null;
      const refused = e instanceof ApiError && !!e.code?.startsWith('TICKET_');
      if (undo || !refused) {
        toast.error(messageFor(e, 'Der Code konnte nicht geprüft werden.'));
        return undo ? undefined : reset();
      }
      setOutcome({
        kind: 'ticket',
        ticket: { ok: false, reason: e.code, message: e.message, facts: body?.signup ? (body as unknown as TicketFacts) : null },
      });
    } finally {
      setTicketWorking(false);
    }
  }

  async function handleCode(data: string) {
    if (processing || outcome) return;
    setProcessing(true);

    const resId = extractReservationId(data);
    const ticket = readTicketCode(data);
    const voucher = readVoucherCode(data);

    try {
      if (ticket) return await checkIn(ticket);
      if (voucher && vouchersShown !== false) {
        setOutcome({ kind: 'voucher', voucher: await api.lookUpVoucher(voucher) });
        return;
      }
      if (voucher && !can(PERMISSION.vouchersRedeem)) {
        setOutcome({ kind: 'problem', text: refusedMessage(PERMISSION.vouchersRedeem) ?? MESSAGES.forbidden });
        return;
      }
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
          text: 'Diesen Code kennt dieses Restaurant nicht.',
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
    } else if (waitsForGuest(r)) {
      setOutcome({ kind: 'problem', text: `${describe(r)}: ${waitingSentence(r)}.` });
    } else if (!maySeat) {
      // The code is fine, but this device may only look.
      setOutcome({
        kind: 'done',
        text: `${describe(r)}, ${formatDateRelative(r.date)}, ${formatTime(r.time)} Uhr. Dieses Gerät darf Gäste nicht an den Tisch setzen.`,
      });
    } else {
      setOutcome({ kind: 'seat', reservation: r });
    }
  }

  async function seat(r: Reservation) {
    setSeating(true);
    try {
      await api.updateReservation(r.id, { status: 'seated', revision: r.revision });
      haptics.success();
      appEvents.emit('reservations-changed');
      setOutcome({ kind: 'done', text: `${describe(r)} ist am Tisch.` });
    } catch (e) {
      haptics.warning();
      const now = changedMeanwhile(e);
      if (!now) return toast.error(messageFor(e, 'Der Gast konnte nicht gesetzt werden.'));
      appEvents.emit('reservations-changed');
      const open = now.status === 'pending' || now.status === 'confirmed';
      if (await askAfterChange(r, now, open ? 'Trotzdem an den Tisch' : null)) return void seat(now);
      handleReservation(now);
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
      subtitle={kindsText}
      testID="checkin-manual-sheet"
      footer={
        <Button onPress={submitManual} fullWidth size="lg" disabled={!manualCode.trim()} testID="checkin-manual-submit">
          Code prüfen
        </Button>
      }
    >
      <Input
        ref={manualInput}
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
        onReplaced={(fresh) =>
          setOutcome((prev) => (prev && prev.kind === 'loyalty' ? { kind: 'loyalty', data: fresh } : prev))
        }
      />
    ) : outcome.kind === 'voucher' ? (
      <VoucherTill voucher={outcome.voucher} onDone={back} onAgain={reset} />
    ) : outcome.kind === 'ticket' ? (
      <TicketCard
        ticket={outcome.ticket}
        working={ticketWorking}
        onUndo={(code) => void checkIn(code, true)}
        onAgain={reset}
        onDone={back}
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

  // A loyalty card and a voucher have the whole screen and scroll. Under the scan window
  // there is room for a question and two buttons, not for a list of rewards:
  // there the rows were squeezed into a narrow column and lay on top of each
  // other. The camera is not needed until "Weiterer Code".
  if (outcome?.kind === 'loyalty' || outcome?.kind === 'voucher') {
    return (
      // The status bar's height is outside the scrolling area, so a scrolled
      // card ends below the clock instead of running through it (S2P2-01).
      <View
        style={[
          styles.noCamera,
          { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: keyboardOverlap },
        ]}
        onLayout={(e) => setRootHeight(e.nativeEvent.layout.height)}
      >
        <ScrollView
          contentContainerStyle={[
            styles.cardScreen,
            {
              paddingTop: spacing.lg,
              paddingBottom: insets.bottom + spacing.lg,
              paddingLeft: spacing.md,
              paddingRight: spacing.md,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          testID="checkin-loyalty-scroll"
        >
          {/* This branch returns before the camera's FontScaleRemount below,
              so it needs its own (S3SN-02). */}
          <FontScaleRemount>{panel}</FontScaleRemount>
        </ScrollView>
      </View>
    );
  }

  if (!permission) {
    return <View style={styles.container} />;
  }

  if (!permission.granted) {
    // Without the camera the screen still works with a typed code.
    return (
      <View style={styles.noCamera}>
        <FontScaleRemount>
        {panel ? (
          <View style={styles.noCameraPanel}>{panel}</View>
        ) : (
          <CameraPermission
            text="Die Kamera wird benötigt, um den QR-Code eines Gastes zu scannen. Sie können den Code auch eintippen."
            onAllow={requestPermission}
            onBack={back}
            extra={manualButton}
          />
        )}
        {manualSheet}
        </FontScaleRemount>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FontScaleRemount>
      {/* The camera picture is dark in both themes: light status bar icons. */}
      <StatusBar style="light" />
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={processing || outcome || manualOpen ? undefined : ({ data }) => handleCode(data)}
      />

      <ScanOverlay title="QR-Code scannen" subtitle={kindsText} onBack={back}>
        {panel ?? (
          <View style={styles.idle}>
            <ScanHint>Halten Sie die Kamera auf den QR-Code.</ScanHint>
            <View style={{ alignSelf: 'center', minWidth: 200 }}>{manualButton}</View>
          </View>
        )}
      </ScanOverlay>
      {manualSheet}
      </FontScaleRemount>
    </View>
  );
}

function LoyaltyCard({
  data,
  onDone,
  onAgain,
  onUpdated,
  onReplaced,
}: {
  data: LoyaltyScanResult;
  onDone: () => void;
  onAgain: () => void;
  onUpdated: (next: {
    stampCount: number;
    pointsBalance: number;
    redeemedCount: number;
  }) => void;
  /** Put a freshly read card in place of this one (after a write). */
  onReplaced?: (data: LoyaltyScanResult) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { can } = useAuth();
  const mayStamp = can(PERMISSION.loyaltyStamp);
  const mayRedeem = can(PERMISSION.loyaltyRedeem);
  const [working, setWorking] = useState<'stamp' | 'redeem' | null>(null);
  const { card, program, guest } = data;
  // The server lists what the card can redeem, with the reason when it
  // cannot. An older server sends no list; then only the main reward is
  // offered and the server decides when the button is pressed.
  const rewards = data.rewards ?? null;

  // After a write the balance decides again what can be redeemed.
  async function refresh() {
    if (!rewards || !onReplaced) return;
    try {
      onReplaced(await api.loyaltyCardByNumber(card.cardNumber));
    } catch {
      // The balance on screen is already the new one.
    }
  }
  const isStamp = program.mode === 'stamp';
  /** The programme's word for what it counts: "Stempel", "Punkte", "Seemeilen". */
  const unitWord = (n: number) => unitLabel(program, n);
  /**
   * What a reward needs and what redeeming does to the balance. The server
   * says it in one line; for an older server the same is put together here.
   * "Das Guthaben bleibt" has to be readable before the tap, not only in
   * the question after it.
   */
  const termsOf = (r: LoyaltyReward) =>
    r.terms?.trim() ||
    (r.cost <= 0
      ? 'Kostet nichts'
      : r.deducts > 0
        ? `Kostet ${r.deducts} ${unitWord(r.deducts)}`
        : `Ab ${formatUnitsDative(program, r.cost)}, das Guthaben bleibt`);
  // What the main reward costs in points is not part of the scan answer.
  const full = useQuery(() => api.loyaltyProgram(), [program.id], {
    enabled: !isStamp && mayRedeem && can('loyalty.read'),
  });
  const cost = isStamp ? program.stampsRequired : (full.data?.rewardPointsCost ?? null);
  const balance = isStamp ? card.stampCount : card.pointsBalance;
  // Without a known cost the server decides when the button is pressed.
  const canRedeem = mayRedeem && (cost == null ? !isStamp : cost > 0 && balance >= cost);
  const usable = card.status === 'active';
  // One visit per credit; the server says what a visit is worth.
  const perVisit = program.visitAmount || program.pointsPerVisit || 1;

  async function stamp() {
    setWorking('stamp');
    try {
      const delta = isStamp ? 1 : perVisit;
      const updated = await api.loyaltyAdjust(card.id, delta, 'earn');
      onUpdated(updated);
      haptics.success();
      toast.success(isStamp ? `1 ${unitWord(1)} eingetragen.` : `${delta} ${unitWord(delta)} gutgeschrieben.`);
      void refresh();
    } catch (e) {
      haptics.warning();
      toast.error(messageFor(e, 'Die Karte konnte nicht gestempelt werden.'));
    } finally {
      setWorking(null);
    }
  }

  async function redeem(rewardId: string | null = null) {
    setWorking('redeem');
    try {
      // The server checks the balance and books the redemption.
      const updated = await api.loyaltyRedeem(card.id, rewardId);
      onUpdated(updated);
      haptics.success();
      toast.success(`Belohnung eingelöst: ${updated.reward?.title || program.rewardTitle || 'Belohnung'}.`);
      void refresh();
    } catch (e) {
      haptics.warning();
      toast.error(messageFor(e, 'Die Belohnung konnte nicht eingelöst werden.'));
    } finally {
      setWorking(null);
    }
  }

  function askRedeem() {
    Alert.alert(
      'Belohnung einlösen?',
      `${program.rewardTitle || 'Belohnung'} für ${guestName(guest)}${
        cost != null ? `, ${cost} ${unitWord(cost)}` : ''
      }`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Einlösen', onPress: () => void redeem(null) },
      ],
    );
  }

  function askRedeemReward(reward: LoyaltyReward) {
    const unit = unitWord(reward.deducts);
    Alert.alert(
      'Belohnung einlösen?',
      `${reward.title} für ${guestName(guest)}${
        reward.deducts > 0 ? `. ${reward.deducts} ${unit} werden abgezogen.` : '. Das Guthaben bleibt.'
      }${reward.couponCode ? ` Gutscheincode: ${reward.couponCode}` : ''}`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Einlösen', onPress: () => void redeem(reward.id) },
      ],
    );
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
        <Text style={[styles.cardMeta, { textAlign: 'center' }]}>
          {unitWord(balance)}
          {program.rewardTitle
            ? `  ·  ${program.rewardTitle}${
                !isStamp && cost ? ` ab ${formatUnitsDative(program, cost)}` : ''
              }`
            : ''}
        </Text>
        {card.redeemedCount > 0 ? (
          <Text style={styles.cardMeta} testID="loyalty-redeemed">
            {card.redeemedCount === 1 ? 'Bisher 1 Belohnung eingelöst' : `Bisher ${card.redeemedCount} Belohnungen eingelöst`}
          </Text>
        ) : null}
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

      {!mayStamp && !mayRedeem ? (
        <Text style={styles.cardMeta} testID="loyalty-readonly">
          Dieses Gerät kann Treuekarten ansehen, aber nichts gutschreiben oder einlösen.
        </Text>
      ) : null}

      <View style={styles.btnRow}>
        {mayStamp ? (
          <Button
            onPress={stamp}
            loading={working === 'stamp'}
            disabled={working !== null || !usable}
            style={{ flex: 1 }}
            testID="loyalty-earn"
          >
            {isStamp ? `1 ${unitWord(1)} eintragen` : `${perVisit} ${unitWord(perVisit)} gutschreiben`}
          </Button>
        ) : null}
        {canRedeem && !rewards ? (
          <Button
            onPress={askRedeem}
            loading={working === 'redeem'}
            disabled={working !== null || !usable}
            variant="secondary"
            style={{ flex: 1 }}
            testID="loyalty-redeem"
          >
            Belohnung einlösen
          </Button>
        ) : null}
      </View>
      {rewards && mayRedeem && rewards.length ? (
        <View style={styles.rewards} testID="loyalty-rewards">
          <Text style={styles.rewardsTitle} accessibilityRole="header">
            Belohnungen
          </Text>
          {rewards.map((r, index) => (
            // One reward per row over the whole width of the card: its name
            // in full, what it takes, and its own button next to it.
            <View
              key={r.id ?? 'main'}
              style={[styles.rewardRow, index > 0 && styles.rewardRowNext]}
              testID={`loyalty-reward-${index}`}
            >
              <View style={styles.rewardText}>
                <Text style={styles.rewardTitle}>{r.title}</Text>
                <Text style={styles.rewardTerms} testID={`loyalty-reward-terms-${index}`}>
                  {termsOf(r)}
                </Text>
                {!r.available ? (
                  <Text style={styles.rewardReason}>{r.reason ?? 'Zurzeit nicht einlösbar.'}</Text>
                ) : null}
              </View>
              {r.available ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => askRedeemReward(r)}
                  disabled={working !== null || !usable}
                  accessibilityLabel={`${r.title} einlösen. ${termsOf(r)}`}
                  style={styles.rewardButton}
                  testID={index === 0 ? 'loyalty-redeem' : `loyalty-redeem-${index}`}
                >
                  Einlösen
                </Button>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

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
    // The loyalty card on its own screen.
    cardScreen: {
      flexGrow: 1,
      justifyContent: 'center',
    },
    rewards: {
      alignSelf: 'stretch',
    },
    rewardsTitle: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.xs,
    },
    rewardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm + 4,
    },
    rewardRowNext: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.outlineVariant,
    },
    rewardText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rewardTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      lineHeight: 22,
      color: colors.onSurface,
    },
    rewardTerms: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
    rewardReason: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
    rewardButton: {
      alignSelf: 'center',
      flexShrink: 0,
    },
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
      maxWidth: 480,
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
