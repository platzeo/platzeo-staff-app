import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { DateField, TimeField } from '../ui/pickers';
import {
  api,
  AvailabilityResponse,
  FoundGuest,
  partyLabel,
  ReservationStatus,
  Shift,
  tableLabel,
  Tag,
} from '../../lib/api';
import { useSpecialDays } from '../../lib/day-facts';
import { entryWarnings, startLimitWarning } from '../../lib/entry-warnings';
import { ApiError, messageFor } from '../../lib/errors';
import { toast } from '../../lib/toast';
import { appEvents } from '../../lib/events';
import { splitGuestText, splitName } from '../../lib/guest-text';
import { haptics } from '../../lib/haptics';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { addDays, formatDateRelative, nowHHMM, timeToMinutes, todayISO } from '../../lib/dates';
import { TagFilter } from './tag-filter';
import { ChoiceRow, PartySizeField, TablePicker } from './form-parts';
import { GuestField } from './guest-field';

interface NewReservationModalProps {
  visible: boolean;
  onClose: () => void;
  initialDate?: string;
  onCreated?: (id: string) => void;
  /** Lies on top of another sheet in the tablet's detail pane. */
  stacked?: boolean;
}

const EMAIL = /^\S+@\S+\.\S+$/;
type NewStatus = Extract<ReservationStatus, 'pending' | 'confirmed'>;
type Problem = { field: 'guest' | 'rest' | 'email'; text: string };

/** Seven in the evening, or the next quarter of an hour when that has passed. */
function defaultTime(date: string): string {
  const now = timeToMinutes(nowHHMM());
  if (date !== todayISO() || now <= 19 * 60) return '19:00';
  const next = Math.min(23 * 60 + 45, Math.ceil(now / 15) * 15);
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

/**
 * The form for a booking on the phone: how many, when, who. Everything else
 * sits behind "Mehr".
 */
export function NewReservationModal({
  visible,
  onClose,
  initialDate,
  onCreated,
  stacked,
}: NewReservationModalProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [date, setDate] = useState(initialDate ?? todayISO());
  const [time, setTime] = useState('19:00');
  const [partySize, setPartySize] = useState(2);
  /** What stands in the field "Gast". */
  const [guest, setGuest] = useState('');
  /** The part that is missing there: the number to a name, the name to a number. */
  const [rest, setRest] = useState('');
  const [asksRest, setAsksRest] = useState(false);
  const [picked, setPicked] = useState<FoundGuest | null>(null);
  /**
   * While somebody types into "Gast", the keyboard leaves room for that field
   * and its matches only: the rest of the form steps aside until it is gone.
   */
  const [searching, setSearching] = useState(false);
  const [more, setMore] = useState(false);
  const [email, setEmail] = useState('');
  const [occasion, setOccasion] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<NewStatus>('confirmed');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedComboIds, setSelectedComboIds] = useState<string[] | null>(null);
  const [requiredTagIds, setRequiredTagIds] = useState<string[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [slot, setSlot] = useState<AvailabilityResponse | null>(null);
  const [loadingTables, setLoadingTables] = useState(false);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // Whether the guest gets the confirmation mail. Only asked when there is
  // an address to send it to.
  const [notifyGuest, setNotifyGuest] = useState(true);
  // Opening hours, for the warnings. Null until loaded or when the device
  // may not read them: then nothing is said about opening hours.
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const restRef = useRef<TextInput>(null);

  const today = todayISO();
  const tables = useMemo(() => slot?.tables ?? [], [slot]);
  const combos = useMemo(() => slot?.combinations ?? [], [slot]);

  useEffect(() => {
    if (!visible) return;
    // A day in the past is allowed (an entry made after the fact); the
    // warnings say so before it is saved.
    const start = initialDate ?? todayISO();
    setDate(start);
    setTime(defaultTime(start));
    setPartySize(2);
    setGuest('');
    setRest('');
    setAsksRest(false);
    setPicked(null);
    setSearching(false);
    setMore(false);
    setEmail('');
    setOccasion('');
    setNotes('');
    setStatus('confirmed');
    setSelectedTableId(null);
    setSelectedComboIds(null);
    setRequiredTagIds([]);
    setProblem(null);
    setTablesError(null);
    setNotifyGuest(true);
  }, [visible, initialDate]);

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
    // Tags only narrow the choice; the form works without them.
    api
      .tags()
      .catch(() => [] as Tag[])
      .then((rows) => {
        if (!cancelled) setTags(rows);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  // A closed day, a time outside the opening hours, a time that has passed:
  // the server takes these from staff, so they are shown and confirmed.
  const specialDays = useSpecialDays(addDays(date, -1), date, visible);
  const startIsFull = loadingTables ? null : startLimitWarning(slot?.startLimit, partySize);
  const warnings = useMemo(
    () => [...entryWarnings({ date, time, shifts, specialDays }), ...(startIsFull ? [startIsFull] : [])],
    [date, time, shifts, specialDays, startIsFull],
  );

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoadingTables(true);
    setTablesError(null);
    api
      .tableAvailability(date, time, partySize)
      .then((res) => {
        if (!cancelled) setSlot(res);
      })
      .catch((e) => {
        if (cancelled) return;
        setSlot(null);
        setTablesError(messageFor(e, 'Die Tische konnten nicht geladen werden.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingTables(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, date, time, partySize]);

  // A table that is taken at the newly chosen time cannot stay selected.
  useEffect(() => {
    if (loadingTables) return;
    if (selectedTableId && !tables.some((t) => t.id === selectedTableId && !t.isBooked)) {
      setSelectedTableId(null);
    }
    if (selectedComboIds) {
      const key = selectedComboIds.join('+');
      if (!combos.some((c) => c.tableIds.join('+') === key && !c.isBooked && c.fitsPartySize)) {
        setSelectedComboIds(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, combos, loadingTables]);

  // No table is free at this time: say so before the caller is told "yes".
  const fitting = tables.filter((t) => t.fitsPartySize && t.status !== 'maintenance');
  const noneFree =
    !loadingTables && tables.length > 0 && !selectedTableId && !selectedComboIds && fitting.every((t) => t.isBooked);
  const freeCombo = noneFree ? combos.find((c) => c.fitsPartySize && !c.isBooked) : undefined;

  // ── The guest ─────────────────────────────────────────────────────
  const typed = splitGuestText(guest);
  const missing = picked || !guest.trim() ? null : !typed.phone ? 'phone' : !typed.name ? 'name' : null;
  const showsRest = asksRest && missing !== null;
  const mailAddress = picked ? picked.email : email.trim();
  const sendsMail = mailAddress !== '';

  /** Says what is missing; true when the form can be sent. */
  function check(): boolean {
    const refuse = (field: Problem['field'], text: string) => {
      setProblem({ field, text });
      haptics.warning();
      return false;
    };
    if (picked) return true;
    if (!guest.trim()) return refuse('guest', 'Bitte geben Sie den Gast an.');
    if (email.trim() && !EMAIL.test(email.trim())) {
      setMore(true);
      return refuse('email', 'Diese E-Mail-Adresse ist nicht gültig.');
    }
    if (missing && !(missing === 'phone' && email.trim())) {
      if (!showsRest) {
        setAsksRest(true);
        setTimeout(() => restRef.current?.focus(), 100);
        return false;
      }
      if (missing === 'name' && !rest.trim()) return refuse('rest', 'Bitte geben Sie den Namen an.');
      if (missing === 'phone' && rest.replace(/\D/g, '').length < 5) {
        return refuse('rest', 'Bitte geben Sie die Telefonnummer an.');
      }
    } else if (!missing && !email.trim() && typed.phone.replace(/\D/g, '').length < 5) {
      return refuse('guest', 'Die Telefonnummer ist zu kurz.');
    }
    return true;
  }

  function submit() {
    if (!check()) return;
    if (!warnings.length) {
      void create();
      return;
    }
    Alert.alert('Trotzdem anlegen?', warnings.join('\n\n'), [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Anlegen', onPress: () => void create() },
    ]);
  }

  async function create() {
    setSubmitting(true);
    const name = splitName(missing === 'name' ? rest : typed.name);
    try {
      const created = await api.createReservation({
        date,
        time,
        partySize,
        ...(picked
          ? { guestId: picked.id }
          : {
              guestFirstName: name.firstName,
              guestLastName: name.lastName,
              guestEmail: email.trim() || undefined,
              guestPhone: (missing === 'phone' ? rest : typed.phone).trim() || undefined,
            }),
        notifyGuest: sendsMail ? notifyGuest : undefined,
        occasion: occasion.trim() || undefined,
        notes: notes.trim() || undefined,
        status,
        source: 'phone',
        tableId: selectedComboIds ? undefined : selectedTableId ?? undefined,
        combinedTableIds: selectedComboIds ?? undefined,
        requiredTagIds: requiredTagIds.length > 0 ? requiredTagIds : undefined,
      });
      haptics.success();
      appEvents.emit('reservations-changed');
      // The server chose the table: the caller may ask, and none is news.
      const table = tables.find((t) => t.id === created.tableId);
      toast.success(
        [
          `Reservierung angelegt, ${table ? tableLabel(table.name) : created.tableId ? 'mit Tisch' : 'ohne Tisch'}.`,
          sendsMail && notifyGuest ? 'Der Gast erhält eine E-Mail.' : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      onCreated?.(created.id);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const field = e.fields.guestEmail && !e.fields.guestPhone ? 'email' : 'guest';
        if (Object.keys(e.fields).some((key) => key.startsWith('guest'))) {
          if (field === 'email') setMore(true);
          setProblem({ field, text: Object.values(e.fields)[0] });
        }
      }
      haptics.warning();
      toast.error(messageFor(e, 'Die Reservierung konnte nicht angelegt werden.'));
    } finally {
      setSubmitting(false);
    }
  }

  const hasAllTags = useCallback(
    (ids: string[] | undefined) =>
      requiredTagIds.length === 0 ||
      requiredTagIds.every((id) => (ids || []).includes(id)),
    [requiredTagIds],
  );

  const displayTables = useMemo(() => {
    return [...tables].sort((a, b) => {
      if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
      const ta = hasAllTags(a.tags) ? 0 : 1;
      const tb = hasAllTags(b.tags) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
      return a.minCapacity - b.minCapacity;
    });
  }, [tables, hasAllTags]);

  const displayCombos = useMemo(() => {
    return [...combos].sort((a, b) => {
      if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
      const ta = hasAllTags(a.tags) ? 0 : 1;
      const tb = hasAllTags(b.tags) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
      return a.combinedMinCapacity - b.combinedMinCapacity;
    });
  }, [combos, hasAllTags]);

  const hasTagRequirement = requiredTagIds.length > 0;
  const noTagMatch =
    hasTagRequirement &&
    !loadingTables &&
    displayTables.every((t) => t.isBooked || !t.fitsPartySize || !hasAllTags(t.tags)) &&
    displayCombos.every((c) => c.isBooked || !c.fitsPartySize || !hasAllTags(c.tags)) &&
    (displayTables.some((t) => !t.isBooked && t.fitsPartySize) ||
      displayCombos.some((c) => !c.isBooked && c.fitsPartySize));

  const errorAt = (field: Problem['field']) => (problem?.field === field ? problem.text : undefined);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      testID="new-reservation-sheet"
      stacked={stacked}
      title="Neue Reservierung"
      subtitle={searching ? `${formatDateRelative(date)}, ${time} Uhr, ${partyLabel(partySize)}` : undefined}
      footer={
        searching ? undefined : <Button
          onPress={submit}
          loading={submitting}
          disabled={submitting}
          fullWidth
          size="lg"
          testID="new-reservation-submit"
        >
          Reservierung anlegen
        </Button>
      }
    >
      {searching ? null : (
        <>
          <PartySizeField value={partySize} onChange={setPartySize} />
          <DateField label="Datum" value={date} onChange={setDate} today={today} testID="new-reservation-date" />
          <TimeField label="Uhrzeit" value={time} onChange={setTime} testID="new-reservation-time" />
        </>
      )}

      {warnings.length && !searching ? (
        <View style={styles.notice} accessibilityRole="alert" testID="entry-warnings">
          {warnings.map((w) => (
            <Text key={w} style={styles.noticeText}>
              {w}
            </Text>
          ))}
          <Text style={styles.noticeText}>Sie können die Reservierung trotzdem anlegen.</Text>
        </View>
      ) : null}

      {noneFree && !searching ? (
        <View style={styles.none} testID="none-free">
          <Text style={styles.noneText}>
            {fitting.length
              ? `Um ${time} Uhr ist kein passender Tisch frei.`
              : `Für ${partyLabel(partySize)} gibt es keinen einzelnen Tisch.`}
          </Text>
          {freeCombo ? (
            <Button
              variant="secondary"
              testID="take-combination"
              onPress={() => {
                setSelectedComboIds(freeCombo.tableIds);
                setSelectedTableId(null);
              }}
            >
              {`${freeCombo.names.map(tableLabel).join(' + ')} nehmen`}
            </Button>
          ) : null}
          {fitting.length && slot?.nextAvailableTime ? (
            <Button variant="secondary" testID="take-next-time" onPress={() => setTime(slot.nextAvailableTime!)}>
              {`Um ${slot.nextAvailableTime} Uhr`}
            </Button>
          ) : null}
        </View>
      ) : null}

      <GuestField
        text={guest}
        onText={(text) => {
          setGuest(text);
          setProblem(null);
        }}
        picked={picked}
        onPick={(g) => {
          setPicked(g);
          setAsksRest(false);
          setProblem(null);
          if (!g) setGuest('');
        }}
        onSearching={setSearching}
        error={errorAt('guest')}
      />
      {searching ? null : showsRest ? (
        <Input
          ref={restRef}
          label={missing === 'phone' ? 'Telefon' : 'Name'}
          value={rest}
          onChangeText={(text) => {
            setRest(text);
            setProblem(null);
          }}
          keyboardType={missing === 'phone' ? 'phone-pad' : 'default'}
          autoComplete="off"
          error={errorAt('rest')}
          testID="field-guest-rest"
        />
      ) : null}

      {searching ? null : more ? (
        <>
          {picked ? null : (
            <Input
              label="E-Mail"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setProblem(null);
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              error={errorAt('email')}
              testID="field-email"
            />
          )}
          <Input label="Anlass" value={occasion} onChangeText={setOccasion} testID="field-occasion" />
          <Input label="Notiz" value={notes} onChangeText={setNotes} multiline style={styles.notes} testID="field-notes" />

          <ChoiceRow<NewStatus>
            label="Status"
            testID="status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'confirmed', label: 'Bestätigt' },
              { value: 'pending', label: 'Offen' },
            ]}
          />

          {sendsMail ? (
            <ChoiceRow<'yes' | 'no'>
              label="Bestätigung an den Gast"
              testID="notify-guest"
              value={notifyGuest ? 'yes' : 'no'}
              onChange={(v) => setNotifyGuest(v === 'yes')}
              options={[
                { value: 'yes', label: 'Per E-Mail senden' },
                { value: 'no', label: 'Nicht senden' },
              ]}
            />
          ) : null}

          <TagFilter tags={tags} selectedTagIds={requiredTagIds} onChange={setRequiredTagIds} />

          {noTagMatch ? (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>Kein freier Tisch hat die gewählten Merkmale.</Text>
            </View>
          ) : null}

          <TablePicker
            allowAuto
            optional
            tables={displayTables}
            combos={displayCombos}
            loading={loadingTables}
            error={tablesError}
            selectedTableId={selectedTableId}
            selectedComboIds={selectedComboIds}
            onSelectTable={(id) => {
              setSelectedTableId(id);
              setSelectedComboIds(null);
            }}
            onSelectCombo={(ids) => {
              setSelectedComboIds(ids);
              setSelectedTableId(null);
            }}
            hasAllTags={hasAllTags}
            tagsRequired={hasTagRequirement}
          />
        </>
      ) : (
        <Pressable
          onPress={() => setMore(true)}
          accessibilityRole="button"
          accessibilityLabel="Mehr: E-Mail, Tisch, Anlass, Notiz"
          testID="form-more"
          style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.moreText}>Mehr</Text>
          <ChevronDown size={18} color={colors.accent} />
        </Pressable>
      )}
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
    noticeText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
    },
    none: {
      gap: spacing.sm,
      alignItems: 'flex-start',
    },
    noneText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    more: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: spacing.xs,
    },
    moreText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.accent,
    },
  });
