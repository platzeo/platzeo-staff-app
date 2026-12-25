import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { DateField, TimeField } from '../ui/pickers';
import {
  api,
  AvailabilityCombination,
  AvailabilityTable,
  guestName,
  realEmail,
  Reservation,
  type UpdatedReservation,
  Shift,
  UpdateReservationInput,
} from '../../lib/api';
import { addDays, formatTime, todayISO } from '../../lib/dates';
import { useSpecialDays } from '../../lib/day-facts';
import { entryWarnings } from '../../lib/entry-warnings';
import { messageFor } from '../../lib/errors';
import { appEvents } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { changedMeanwhile, differences } from '../../lib/reservation-changes';
import { toast } from '../../lib/toast';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { ChoiceRow, PartySizeField, TablePicker } from './form-parts';

interface EditReservationModalProps {
  /** The reservation to change; null while nothing is being edited. */
  reservation: Reservation | null;
  visible: boolean;
  onClose: () => void;
  onSaved?: (updated: UpdatedReservation) => void;
  /** Lies on top of another sheet in the tablet's detail pane. */
  stacked?: boolean;
}

function currentTableIds(r: Reservation | null): string[] {
  if (!r) return [];
  const ids = new Set<string>();
  if (r.table?.id) ids.add(r.table.id);
  if (r.tableId) ids.add(r.tableId);
  for (const id of r.combinedTableIds ?? []) ids.add(id);
  return [...ids];
}

/**
 * Change date, time, party size, table and notes of a reservation
 * (`reservations.update`). Only what was changed is sent. A new date or
 * time is mailed to the guest unless staff switch that off, for example
 * because the guest is on the phone.
 */
export function EditReservationModal({ reservation, visible, onClose, onSaved, stacked }: EditReservationModalProps) {
  const styles = useStyles(makeStyles);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('19:00');
  const [partySize, setPartySize] = useState(2);
  const [occasion, setOccasion] = useState('');
  const [notes, setNotes] = useState('');
  const [tableId, setTableId] = useState<string | null>(null);
  const [comboIds, setComboIds] = useState<string[] | null>(null);
  const [notifyGuest, setNotifyGuest] = useState(true);
  const [tables, setTables] = useState<AvailabilityTable[]>([]);
  const [combos, setCombos] = useState<AvailabilityCombination[]>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const [saving, setSaving] = useState(false);
  /**
   * The reservation the form was filled from. It is loaded again behind the
   * open form; what counts as changed here is measured against this.
   */
  const [base, setBase] = useState<Reservation | null>(null);
  /** What a colleague changed while the form was open. */
  const [meanwhile, setMeanwhile] = useState<string[] | null>(null);

  const id = reservation?.id ?? null;
  const today = todayISO();

  // Start from the reservation as it is.
  useEffect(() => {
    if (!visible || !reservation) return;
    const own = currentTableIds(reservation);
    setBase(reservation);
    setMeanwhile(null);
    setDate(reservation.date);
    setTime(formatTime(reservation.time));
    setPartySize(reservation.partySize);
    setOccasion(reservation.occasion ?? '');
    setNotes(reservation.notes ?? '');
    setTableId(own.length === 1 ? own[0] : null);
    setComboIds(own.length > 1 ? own : null);
    setNotifyGuest(true);
    setTablesError(null);
    // Only when another reservation is opened for editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, id]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    api
      .shifts()
      .then((rows) => {
        if (!cancelled) setShifts(rows);
      })
      .catch(() => {
        if (!cancelled) setShifts(null);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  // Free tables for the chosen slot, not counting this reservation itself.
  useEffect(() => {
    if (!visible || !id) return;
    let cancelled = false;
    setLoadingTables(true);
    setTablesError(null);
    api
      .tableAvailability(date, time, partySize, id)
      .then((res) => {
        if (cancelled) return;
        setTables(res.tables);
        setCombos(res.combinations);
      })
      .catch((e) => {
        if (cancelled) return;
        setTables([]);
        setCombos([]);
        setTablesError(messageFor(e, 'Die Tische konnten nicht geladen werden.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingTables(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, id, date, time, partySize]);

  const original = useMemo(
    () => ({
      date: base?.date ?? '',
      time: formatTime(base?.time),
      partySize: base?.partySize ?? 0,
      occasion: base?.occasion ?? '',
      notes: base?.notes ?? '',
      tables: currentTableIds(base).sort().join('+'),
    }),
    [base],
  );

  const chosenTables = (comboIds ?? (tableId ? [tableId] : [])).slice().sort().join('+');
  const whenChanged = date !== original.date || time !== original.time;
  const changed =
    whenChanged ||
    partySize !== original.partySize ||
    occasion.trim() !== original.occasion.trim() ||
    notes.trim() !== original.notes.trim() ||
    chosenTables !== original.tables;

  // The guest is told about a new date or time, if there is an address.
  const canMail =
    whenChanged &&
    (reservation?.guest?.hasEmail ?? !!realEmail(reservation?.guest?.email)) &&
    reservation?.source !== 'walkin';
  const specialDays = useSpecialDays(addDays(date, -1), date, visible);
  const warnings = useMemo(
    () => (whenChanged ? entryWarnings({ date, time, shifts, specialDays }) : []),
    [whenChanged, date, time, shifts, specialDays],
  );

  const displayTables = useMemo(
    () =>
      [...tables].sort((a, b) => {
        if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
        if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
        return a.minCapacity - b.minCapacity;
      }),
    [tables],
  );
  const displayCombos = useMemo(
    () =>
      [...combos].sort((a, b) => {
        if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
        if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
        return a.combinedMinCapacity - b.combinedMinCapacity;
      }),
    [combos],
  );

  async function save() {
    if (!reservation) return;
    const input: UpdateReservationInput = {};
    if (date !== original.date) input.date = date;
    if (time !== original.time) input.time = time;
    if (partySize !== original.partySize) input.partySize = partySize;
    if (occasion.trim() !== original.occasion.trim()) input.occasion = occasion.trim() || null;
    if (notes.trim() !== original.notes.trim()) input.notes = notes.trim() || null;
    if (chosenTables !== original.tables) {
      if (comboIds) {
        input.tableId = comboIds[0];
        input.combinedTableIds = comboIds;
      } else {
        input.tableId = tableId;
      }
    }
    if (canMail && !notifyGuest) input.notifyGuest = false;
    input.revision = base?.revision;

    setSaving(true);
    try {
      const updated = await api.updateReservation(reservation.id, input);
      haptics.success();
      appEvents.emit('reservations-changed');
      toast.success(
        updated.offerEnded
          ? 'Das Angebot ist beendet, weil sich der Termin geändert hat. Der Gast steht wieder auf der Warteliste.'
          : `Reservierung geändert.${updated.guestNotified ? ' Der Gast wurde per E-Mail informiert.' : ''}`,
      );
      onSaved?.(updated);
      onClose();
    } catch (e) {
      haptics.warning();
      const now = changedMeanwhile(e);
      if (now && base) {
        // What was typed stays, everything else follows the new state.
        // Saving once more is then a decision about what is on the screen.
        const own = currentTableIds(now);
        if (input.date === undefined) setDate(now.date);
        if (input.time === undefined) setTime(formatTime(now.time));
        if (input.partySize === undefined) setPartySize(now.partySize);
        if (input.occasion === undefined) setOccasion(now.occasion ?? '');
        if (input.notes === undefined) setNotes(now.notes ?? '');
        if (input.tableId === undefined) {
          setTableId(own.length === 1 ? own[0] : null);
          setComboIds(own.length > 1 ? own : null);
        }
        setMeanwhile(differences(base, now, tables));
        setBase(now);
        appEvents.emit('reservations-changed');
      } else {
        toast.error(messageFor(e, 'Die Änderung konnte nicht gespeichert werden.'));
      }
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (!warnings.length) {
      void save();
      return;
    }
    Alert.alert('Trotzdem speichern?', warnings.join('\n\n'), [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Speichern', onPress: () => void save() },
    ]);
  }

  return (
    <Sheet
      visible={visible && !!reservation}
      onClose={onClose}
      testID="edit-reservation-sheet"
      stacked={stacked}
      title="Reservierung bearbeiten"
      subtitle={reservation ? guestName(reservation.guest) : undefined}
      footer={
        <View style={{ gap: spacing.sm }}>
          {/* Next to the button: it says why nothing was saved, wherever the form is scrolled to. */}
          {meanwhile ? (
            <View style={styles.notice} accessibilityRole="alert" testID="changed-meanwhile">
              <Text style={[styles.noticeText, styles.noticeTitle]}>Nicht gespeichert: inzwischen geändert</Text>
              {meanwhile.map((line) => (
                <Text key={line} style={styles.noticeText}>
                  {line}
                </Text>
              ))}
              <Text style={styles.noticeText}>Ihre Eingaben sind noch da.</Text>
            </View>
          ) : null}
          <Button
            onPress={submit}
            loading={saving}
            disabled={saving || !changed}
            fullWidth
            size="lg"
            testID="edit-reservation-submit"
          >
            {meanwhile ? 'Trotzdem speichern' : 'Änderungen speichern'}
          </Button>
        </View>
      }
    >
      <DateField label="Datum" value={date} onChange={setDate} today={today} testID="edit-reservation-date" />
      <TimeField label="Uhrzeit" value={time} onChange={setTime} testID="edit-reservation-time" />

      {warnings.length ? (
        <View style={styles.notice} accessibilityRole="alert" testID="entry-warnings">
          {warnings.map((w) => (
            <Text key={w} style={styles.noticeText}>
              {w}
            </Text>
          ))}
          <Text style={styles.noticeText}>Sie können die Änderung trotzdem speichern.</Text>
        </View>
      ) : null}

      <PartySizeField value={partySize} onChange={setPartySize} />

      {canMail ? (
        <ChoiceRow<'yes' | 'no'>
          label="Neue Zeit an den Gast"
          testID="notify-guest"
          value={notifyGuest ? 'yes' : 'no'}
          onChange={(v) => setNotifyGuest(v === 'yes')}
          options={[
            { value: 'yes', label: 'Per E-Mail senden' },
            { value: 'no', label: 'Nicht senden' },
          ]}
        />
      ) : null}

      <TablePicker
        optional
        tables={displayTables}
        combos={displayCombos}
        loading={loadingTables}
        error={tablesError}
        selectedTableId={tableId}
        selectedComboIds={comboIds}
        onSelectTable={(next) => {
          setTableId(next);
          setComboIds(null);
        }}
        onSelectCombo={(ids) => {
          setComboIds(ids);
          setTableId(null);
        }}
        hasAllTags={() => true}
        tagsRequired={false}
      />

      <Input label="Anlass (optional)" value={occasion} onChangeText={setOccasion} testID="edit-occasion" />
      <Input
        label="Notizen (optional)"
        value={notes}
        onChangeText={setNotes}
        multiline
        style={styles.notes}
        testID="edit-notes"
      />
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    notes: {
      minHeight: 72,
      textAlignVertical: 'top',
    },
    notice: {
      backgroundColor: colors.warningContainer,
      borderRadius: borderRadius.sm,
      padding: spacing.sm + 4,
      gap: spacing.xs,
    },
    noticeTitle: {
      fontFamily: fonts.sansSemibold,
    },
    noticeText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
    },
  });
