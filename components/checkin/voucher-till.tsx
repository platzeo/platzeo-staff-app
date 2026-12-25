import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { api, type VoucherAtTill, type VoucherRedeemed } from '../../lib/api';
import { formatInstantTime } from '../../lib/dates';
import { ApiError, messageFor } from '../../lib/errors';
import { haptics } from '../../lib/haptics';
import { formatEuro } from '../../lib/payment-words';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { parseEuro } from '../../lib/voucher-code';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

/** Without an answer nobody may think that it worked, or that it did not. */
const NO_ANSWER =
  'Keine Antwort vom Server. Ob etwas eingelöst wurde, ist nicht sicher. Bitte tippen Sie noch einmal, es wird nur einmal abgezogen.';

/** These say nothing about the press before: it may have come through while its answer got lost. */
const SAYS_NOTHING = [0, 401, 403, 408, 429];
const decided = (e: unknown) => e instanceof ApiError && e.status < 500 && !SAYS_NOTHING.includes(e.status);
const answered = (e: unknown) => e instanceof ApiError && e.status > 0 && e.status < 500;

/** "2029-12-31" → "31.12.2029" */
const day = (iso: string) => iso.split('-').reverse().map(Number).join('.');

/**
 * At the table: what is left on a voucher, the amount of the bill, done. The
 * smaller of the two is taken. A redemption can be taken back until four in
 * the morning, as in the web admin.
 */
export function VoucherTill({ voucher: scanned, onDone, onAgain }: { voucher: VoucherAtTill; onDone: () => void; onAgain: () => void }) {
  const styles = useStyles(makeStyles);
  const [voucher, setVoucher] = useState(scanned);
  const [bill, setBill] = useState('');
  const [done, setDone] = useState<VoucherRedeemed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<'redeem' | number | null>(null);
  /** The same until the server has decided, whatever is typed meanwhile: a second tap is the same redemption. */
  const action = useRef<string | null>(null);

  async function redeem() {
    const cents = parseEuro(bill);
    if (!cents) return setError('Bitte geben Sie den Betrag der Rechnung ein.');
    setWorking('redeem');
    setError(null);
    action.current ??= Crypto.randomUUID();
    try {
      const result = await api.redeemVoucher({
        code: voucher.code,
        bill: cents,
        actionId: action.current,
        acceptExpired: voucher.expired,
      });
      action.current = null;
      haptics.success();
      setDone(result);
    } catch (e) {
      if (decided(e)) action.current = null;
      haptics.warning();
      setError(answered(e) ? messageFor(e) : NO_ANSWER);
    } finally {
      setWorking(null);
    }
  }

  async function undo(entry: number) {
    setWorking(entry);
    setError(null);
    try {
      await api.undoRedemption(entry);
      haptics.success();
      setVoucher(await api.lookUpVoucher(voucher.code));
      setBill('');
      setDone(null);
    } catch (e) {
      haptics.warning();
      setError(
        answered(e)
          ? messageFor(e)
          : 'Keine Antwort vom Server. Bitte prüfen Sie den Gutschein noch einmal, bevor Sie weitermachen.',
      );
    } finally {
      setWorking(null);
    }
  }

  const problem = error ? (
    <Text style={styles.error} accessibilityRole="alert" testID="voucher-error">
      {error}
    </Text>
  ) : null;

  const footer = (
    <View style={styles.buttons}>
      <Button variant="ghost" style={{ flex: 1 }} onPress={onAgain} disabled={working !== null} testID="checkin-again">
        Weiterer Code
      </Button>
      <Button variant="ghost" style={{ flex: 1 }} onPress={onDone} disabled={working !== null} testID="checkin-finish">
        Fertig
      </Button>
    </View>
  );

  if (done) {
    return (
      <View style={styles.screen} testID="voucher-redeemed">
        <View>
          <Text style={styles.success}>{`${formatEuro(done.redeemed)} eingelöst`}</Text>
          {done.open > 0 ? <Text style={styles.open}>{`Noch ${formatEuro(done.open)} zu bezahlen`}</Text> : null}
          <Text style={styles.text}>
            {done.balance > 0 ? `Rest auf dem Gutschein: ${formatEuro(done.balance)}` : 'Der Gutschein ist aufgebraucht.'}
          </Text>
        </View>
        {problem}
        {/* The large button is not the one that takes the money back. */}
        <Button size="lg" fullWidth onPress={onDone} disabled={working !== null} testID="checkin-finish">
          Fertig
        </Button>
        <View style={styles.buttons}>
          <Button
            variant="ghost"
            style={{ flex: 1 }}
            onPress={() => void undo(done.entry)}
            loading={working === done.entry}
            disabled={working !== null}
            testID="voucher-undo"
          >
            Zurücknehmen
          </Button>
          <Button variant="ghost" style={{ flex: 1 }} onPress={onAgain} disabled={working !== null} testID="checkin-again">
            Weiterer Code
          </Button>
        </View>
      </View>
    );
  }

  const usable = voucher.balance > 0 && !voucher.frozen;
  return (
    <View style={styles.screen} testID="voucher">
      <View>
        <Text style={styles.balance} testID="voucher-balance">
          {formatEuro(voucher.balance)}
        </Text>
        <Text style={styles.text}>
          {`Gutschein ${voucher.code}${voucher.balance < voucher.value ? `, von ${formatEuro(voucher.value)}` : ''}`}
        </Text>
        {voucher.expired ? (
          <Text style={styles.warning}>{`War bis ${day(voucher.validUntil)} gültig. Sie können ihn trotzdem annehmen.`}</Text>
        ) : null}
        {voucher.withdrawn ? (
          <Text style={styles.warning}>
            Der Käufer hat den Kauf widerrufen. Bitte klären Sie das, bevor Sie einlösen.
          </Text>
        ) : null}
        {voucher.frozen ? (
          <Text style={styles.warning}>Der Kauf wird gerade bei der Bank geprüft. Bis dahin lässt sich nichts einlösen.</Text>
        ) : null}
        {voucher.balance === 0 ? <Text style={styles.warning}>Auf diesem Gutschein ist nichts mehr.</Text> : null}
      </View>
      {usable ? (
        <Input
          label="Rechnung in Euro"
          placeholder="63,50"
          value={bill}
          onChangeText={(text) => {
            setBill(text);
            setError(null);
          }}
          keyboardType="decimal-pad"
          returnKeyType="done"
          autoFocus
          editable={working === null}
          style={styles.bill}
          testID="voucher-bill"
        />
      ) : null}
      {problem}
      {usable ? (
        <Button
          size="lg"
          fullWidth
          onPress={() => void redeem()}
          loading={working === 'redeem'}
          disabled={working !== null}
          testID="voucher-redeem"
        >
          {voucher.expired ? 'Trotzdem einlösen' : 'Einlösen'}
        </Button>
      ) : null}
      {voucher.today.map((t) => (
        <View key={t.entry} style={styles.entry}>
          <Text style={[styles.text, { flex: 1 }]}>{`${formatInstantTime(t.at)} Uhr: ${formatEuro(t.amount)} eingelöst`}</Text>
          <Button
            variant="secondary"
            onPress={() => void undo(t.entry)}
            loading={working === t.entry}
            disabled={working !== null}
            accessibilityLabel={`${formatEuro(t.amount)} zurücknehmen`}
            testID={`voucher-undo-${t.entry}`}
          >
            Zurücknehmen
          </Button>
        </View>
      ))}
      {footer}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    screen: {
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      gap: spacing.lg,
    },
    balance: {
      fontFamily: fonts.displayBold,
      fontSize: 40,
      color: colors.onSurface,
      letterSpacing: -0.5,
    },
    success: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      color: colors.statusConfirmed,
    },
    open: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.lg,
      color: colors.onSurface,
      marginTop: spacing.xs,
    },
    text: {
      fontFamily: fonts.sans,
      fontSize: fontSize.md,
      lineHeight: 24,
      color: colors.onSurface,
    },
    warning: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.error,
      marginTop: spacing.xs,
    },
    error: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.error,
    },
    bill: {
      fontSize: 24,
      minHeight: 56,
    },
    entry: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    buttons: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  });
