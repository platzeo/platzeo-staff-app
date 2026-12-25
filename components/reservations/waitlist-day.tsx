import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, X } from 'lucide-react-native';
import { api, type WaitlistEntry } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { messageFor } from '../../lib/errors';
import { appEvents, useAppEvent } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { untilLabel } from '../../lib/payment-words';
import { PERMISSION } from '../../lib/permissions';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { toast } from '../../lib/toast';
import { useQuery } from '../../lib/use-query';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { ChoiceRow } from './form-parts';

const fullName = (e: WaitlistEntry) => `${e.firstName} ${e.lastName}`.trim();

/**
 * Who waits for a table on a day, and the table to offer. Entries nobody can
 * do anything for (no table free) are folded away behind the title.
 */
export function WaitlistDay({ date }: { date: string }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { can } = useAuth();
  const query = useQuery(() => api.waitlist(date), [date], {
    refreshMs: 60_000,
    live: ['reservation'],
    enabled: can(PERMISSION.reservationsRead),
  });
  // Every change of the day can free a table for somebody.
  useAppEvent('reservations-changed', query.reload);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  /** Another free time than the one that fits best, by entry. */
  const [picked, setPicked] = useState<Record<string, string>>({});

  const entries = query.data?.entries ?? [];
  if (!entries.length) return null;
  const folded = (e: WaitlistEntry) => !e.fitsAt && !e.offer;
  const shown = showAll ? entries : entries.filter((e) => !folded(e));
  const canUnfold = entries.some(folded);

  async function run(entry: WaitlistEntry, action: () => Promise<unknown>, done: string) {
    setBusy(entry.id);
    try {
      await action();
      haptics.success();
      toast.success(done);
    } catch (e) {
      haptics.warning();
      toast.error(messageFor(e, 'Das hat nicht funktioniert. Bitte versuchen Sie es erneut.'));
    } finally {
      setBusy(null);
      appEvents.emit('reservations-changed');
    }
  }

  function remove(entry: WaitlistEntry) {
    Alert.alert('Von der Warteliste nehmen?', `${fullName(entry)} wird per E-Mail informiert.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: () => void run(entry, () => api.removeFromWaitlist(entry.id), `${fullName(entry)} steht nicht mehr auf der Warteliste.`),
      },
    ]);
  }

  const title = <Text style={styles.title}>{`Warteliste (${entries.length})`}</Text>;

  return (
    <View style={styles.section} testID="waitlist">
      {canUnfold ? (
        <Pressable
          onPress={() => setShowAll((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showAll }}
          accessibilityLabel={`Warteliste, ${entries.length}`}
          testID="waitlist-toggle"
          style={({ pressed }) => [styles.toggle, pressed && { opacity: 0.6 }]}
        >
          {title}
          <View style={showAll ? styles.turned : undefined}>
            <ChevronDown size={18} color={colors.onSurfaceVariant} />
          </View>
        </Pressable>
      ) : (
        <View style={styles.toggle}>{title}</View>
      )}

      {shown.map((entry) => {
        const working = busy === entry.id;
        const name = fullName(entry);
        const chosen = picked[entry.id];
        const time = chosen && entry.freeTimes.includes(chosen) ? chosen : entry.fitsAt;
        const window = entry.timeFrom === entry.timeTo ? entry.timeFrom : `${entry.timeFrom} bis ${entry.timeTo}`;
        return (
          <View key={entry.id} style={styles.entry} testID={`waitlist-${entry.id}`}>
            <View style={styles.head}>
              <View style={styles.main}>
                <Text style={styles.name}>{`${name}, ${entry.partySize} Pers.`}</Text>
                <Text style={styles.meta}>
                  {`${window} Uhr`}
                  {entry.missedOffer && entry.status === 'waiting' ? ', letztes Angebot nicht angenommen' : ''}
                </Text>
                {entry.phone ? (
                  <Text
                    style={styles.phone}
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(`tel:${entry.phone!.replace(/[^0-9+]/g, '')}`).catch(() => {})}
                  >
                    {entry.phone}
                  </Text>
                ) : null}
              </View>
              {can(PERMISSION.reservationsUpdate) ? (
                <IconButton
                  icon={X}
                  tone="plain"
                  label={`${name} von der Warteliste nehmen`}
                  testID={`waitlist-remove-${entry.id}`}
                  disabled={working}
                  onPress={() => remove(entry)}
                />
              ) : null}
            </View>

            {entry.offer ? (
              <View style={styles.actions}>
                <Text style={styles.state} testID={`waitlist-offered-${entry.id}`}>
                  {`${entry.offer.time} Uhr angeboten, wartet auf den Gast bis ${untilLabel(entry.offer.until)}`}
                </Text>
                {can(PERMISSION.reservationsCancel) ? (
                  <Button
                    variant="secondary"
                    loading={working}
                    testID={`waitlist-withdraw-${entry.id}`}
                    onPress={() =>
                      void run(entry, () => api.endWaitlistOffer(entry.id), 'Angebot zurückgezogen. Der Gast wurde per E-Mail informiert.')
                    }
                  >
                    Angebot zurückziehen
                  </Button>
                ) : null}
              </View>
            ) : time ? (
              can(PERMISSION.reservationsCreate) ? (
                <View style={styles.actions}>
                  {entry.freeTimes.length > 1 ? (
                    <ChoiceRow
                      label="Freie Zeiten"
                      testID={`waitlist-time-${entry.id}`}
                      value={time}
                      onChange={(t) => setPicked((p) => ({ ...p, [entry.id]: t }))}
                      options={entry.freeTimes.map((t) => ({ value: t, label: t }))}
                    />
                  ) : null}
                  <Button
                    size="lg"
                    loading={working}
                    testID={`waitlist-offer-${entry.id}`}
                    onPress={() =>
                      void run(entry, () => api.offerWaitlistTable(entry.id, time), `Tisch um ${time} Uhr angeboten. ${name} hat eine E-Mail erhalten.`)
                    }
                  >
                    {`Tisch um ${time} anbieten`}
                  </Button>
                </View>
              ) : (
                <Text style={styles.state}>{`Tisch frei um ${time}`}</Text>
              )
            ) : (
              <Text style={styles.state}>Kein Tisch frei</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    section: {
      gap: spacing.xs,
      marginBottom: spacing.md,
    },
    toggle: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    turned: {
      transform: [{ rotate: '180deg' }],
    },
    title: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    entry: {
      gap: spacing.sm,
      paddingBottom: spacing.md,
      marginBottom: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    main: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    meta: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    phone: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.accent,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    actions: {
      gap: spacing.sm,
    },
    state: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
  });
