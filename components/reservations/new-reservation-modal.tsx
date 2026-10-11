import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { DateField, TimeField } from '../ui/pickers';
import {
  api,
  AvailabilityTable,
  AvailabilityCombination,
  guestName,
  KnownGuest,
  ReservationStatus,
  Shift,
  Tag,
} from '../../lib/api';
import { entryWarnings } from '../../lib/entry-warnings';
import { ApiError, messageFor } from '../../lib/errors';
import { toast } from '../../lib/toast';
import { appEvents } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { useLayout } from '../../lib/layout';
import { useAuth } from '../../lib/auth-context';
import { PERMISSION } from '../../lib/permissions';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { todayISO } from '../../lib/dates';
import { TagFilter } from './tag-filter';
import { ChoiceRow, PartySizeField, TablePicker } from './form-parts';

interface NewReservationModalProps {
  visible: boolean;
  onClose: () => void;
  initialDate?: string;
  onCreated?: (id: string) => void;
  /** Lies on top of another sheet in the tablet's detail pane. */
  stacked?: boolean;
}

function validateEmail(e: string) {
  return /^\S+@\S+\.\S+$/.test(e);
}

const CONTACT_REQUIRED = 'Bitte geben Sie eine E-Mail-Adresse oder eine Telefonnummer an.';

type Source = 'phone' | 'online' | 'walkin';
type NewStatus = Extract<ReservationStatus, 'pending' | 'confirmed' | 'seated'>;

// Field names of the API, mapped to the fields of this form.
const SERVER_FIELD: Record<string, string> = {
  guestFirstName: 'firstName',
  guestLastName: 'lastName',
  guestEmail: 'email',
  guestPhone: 'phone',
  date: 'date',
  time: 'time',
};

export function NewReservationModal({
  visible,
  onClose,
  initialDate,
  onCreated,
  stacked,
}: NewReservationModalProps) {
  const styles = useStyles(makeStyles);
  const { available } = useLayout();
  const [date, setDate] = useState(initialDate ?? todayISO());
  const [time, setTime] = useState('19:00');
  const [partySize, setPartySize] = useState(2);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [occasion, setOccasion] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<NewStatus>('confirmed');
  const [source, setSource] = useState<Source>('phone');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedComboIds, setSelectedComboIds] = useState<string[] | null>(null);
  const [requiredTagIds, setRequiredTagIds] = useState<string[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tables, setTables] = useState<AvailabilityTable[]>([]);
  const [combos, setCombos] = useState<AvailabilityCombination[]>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // Whether the guest gets the confirmation mail. Only asked when there is
  // an address to send it to.
  const [notifyGuest, setNotifyGuest] = useState(true);
  // Opening hours, for the warnings. Null until loaded or when the device
  // may not read them: then nothing is said about opening hours.
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  // The guest the typed address belongs to, like the web form (R2-06).
  const [knownGuest, setKnownGuest] = useState<KnownGuest | null>(null);
  const { can } = useAuth();
  const canLookUp = can(PERMISSION.guestsRead);
  const lookUpRun = useRef(0);

  const lastNameRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const occasionRef = useRef<TextInput>(null);
  const notesRef = useRef<TextInput>(null);

  const today = todayISO();

  useEffect(() => {
    if (!visible) return;
    // A day in the past is allowed (an entry made after the fact); the
    // warnings say so before it is saved.
    setDate(initialDate ?? todayISO());
    setKnownGuest(null);
    setTime('19:00');
    setPartySize(2);
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setOccasion('');
    setNotes('');
    setStatus('confirmed');
    setSource('phone');
    setSelectedTableId(null);
    setSelectedComboIds(null);
    setRequiredTagIds([]);
    setFieldErrors({});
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
    return () => {
      cancelled = true;
    };
  }, [visible]);

  // A closed day, a time outside the opening hours, a time that has passed:
  // the server takes these from staff, so they are shown and confirmed.
  const warnings = useMemo(() => entryWarnings({ date, time, shifts }), [date, time, shifts]);
  const hasEmail = email.trim() !== '';
  // The confirmation goes out for a reservation that is still to come.
  const sendsMail = hasEmail && status !== 'seated' && source !== 'walkin';

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    api
      .tags()
      .then((res) => {
        if (!cancelled) setTags(res);
      })
      .catch(() => {
        // Tags only narrow the choice; the form works without them.
        if (!cancelled) setTags([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoadingTables(true);
    setTablesError(null);
    api
      .tableAvailability(date, time, partySize)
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

  async function lookUpGuest() {
    const run = ++lookUpRun.current;
    const typed = email.trim();
    if (!canLookUp || !validateEmail(typed)) {
      setKnownGuest(null);
      return;
    }
    const found = await api.guestByEmail(typed).catch(() => null);
    if (run === lookUpRun.current) setKnownGuest(found);
  }

  const knownName = knownGuest ? guestName(knownGuest, '') : '';
  const sameName = (a: string, b: string | null) => a.trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const nameDiffers =
    !!knownGuest &&
    (firstName.trim() !== '' || lastName.trim() !== '') &&
    !(sameName(firstName, knownGuest.firstName) && sameName(lastName, knownGuest.lastName));
  const visits = knownGuest?.reservationCount ?? 0;
  const visitsText = `${visits} ${visits === 1 ? 'Reservierung' : 'Reservierungen'}`;
  const noShows = knownGuest?.noShowCount ?? 0;

  function validate() {
    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = 'Bitte geben Sie den Vornamen ein.';
    if (!lastName.trim()) errs.lastName = 'Bitte geben Sie den Nachnamen ein.';
    // A caller needs a name and one way to reach them.
    const digits = phone.replace(/\D/g, '').length;
    if (email.trim() && !validateEmail(email.trim())) {
      errs.email = 'Diese E-Mail-Adresse ist nicht gültig.';
    } else if (!email.trim() && digits < 5) {
      errs.email = CONTACT_REQUIRED;
      errs.phone = CONTACT_REQUIRED;
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function submit() {
    if (!validate()) {
      toast.error('Bitte prüfen Sie die markierten Felder.');
      return;
    }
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
    try {
      const created = await api.createReservation({
        date,
        time,
        partySize,
        guestFirstName: firstName.trim(),
        guestLastName: lastName.trim(),
        guestEmail: email.trim() || undefined,
        guestPhone: phone.trim() || undefined,
        notifyGuest: sendsMail ? notifyGuest : undefined,
        occasion: occasion.trim() || undefined,
        notes: notes.trim() || undefined,
        status,
        source,
        tableId: selectedComboIds ? undefined : selectedTableId ?? undefined,
        combinedTableIds: selectedComboIds ?? undefined,
        requiredTagIds: requiredTagIds.length > 0 ? requiredTagIds : undefined,
      });
      haptics.success();
      appEvents.emit('reservations-changed');
      toast.success(
        `Reservierung angelegt.${
          sendsMail && notifyGuest ? ' Der Gast erhält eine Bestätigung per E-Mail.' : ''
        }`,
      );
      onCreated?.(created.id);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const errs: Record<string, string> = {};
        for (const key of Object.keys(e.fields)) {
          const field = SERVER_FIELD[key];
          if (field) errs[field] = 'Bitte prüfen Sie diese Angabe.';
        }
        setFieldErrors(errs);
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

  // Two fields side by side need room; on a narrow phone they stack.
  const sideBySide = available >= 380;
  const pair = sideBySide ? styles.pair : styles.stack;
  const pairItem = sideBySide ? styles.pairItem : undefined;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      testID="new-reservation-sheet"
      stacked={stacked}
      title="Neue Reservierung"
      footer={
        <Button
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
      <DateField
        label="Datum"
        value={date}
        onChange={setDate}
        today={today}
        error={fieldErrors.date}
        testID="new-reservation-date"
      />
      <TimeField
        label="Uhrzeit"
        value={time}
        onChange={setTime}
        error={fieldErrors.time}
        testID="new-reservation-time"
      />

      {warnings.length ? (
        <View style={styles.notice} accessibilityRole="alert" testID="entry-warnings">
          {warnings.map((w) => (
            <Text key={w} style={styles.noticeText}>
              {w}
            </Text>
          ))}
          <Text style={styles.noticeText}>Sie können die Reservierung trotzdem anlegen.</Text>
        </View>
      ) : null}

      <PartySizeField value={partySize} onChange={setPartySize} />

      <View style={pair}>
        <Input
          label="Vorname"
          value={firstName}
          onChangeText={setFirstName}
          error={fieldErrors.firstName}
          containerStyle={pairItem}
          autoComplete="off"
          returnKeyType="next"
          onSubmitEditing={() => lastNameRef.current?.focus()}
          submitBehavior="submit"
          testID="field-first-name"
        />
        <Input
          ref={lastNameRef}
          label="Nachname"
          value={lastName}
          onChangeText={setLastName}
          error={fieldErrors.lastName}
          containerStyle={pairItem}
          autoComplete="off"
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
          submitBehavior="submit"
          testID="field-last-name"
        />
      </View>

      <Input
        ref={emailRef}
        label="E-Mail (oder Telefon)"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (knownGuest) setKnownGuest(null);
        }}
        onBlur={() => void lookUpGuest()}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        error={fieldErrors.email}
        returnKeyType="next"
        onSubmitEditing={() => phoneRef.current?.focus()}
        submitBehavior="submit"
        testID="field-email"
      />
      {knownGuest ? (
        <View style={styles.known} testID="known-guest">
          {nameDiffers ? (
            <>
              <Text style={styles.knownText}>
                Diese E-Mail-Adresse gehört zu {knownName || 'einem Gast'} ({visitsText}). Die Reservierung wird
                diesem Gast zugeordnet, sein Name bleibt.
              </Text>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => {
                  setFirstName(knownGuest.firstName ?? '');
                  setLastName(knownGuest.lastName ?? '');
                }}
                testID="known-guest-take-name"
              >
                Namen des Gastes übernehmen
              </Button>
            </>
          ) : (
            <Text style={styles.knownText}>
              Bekannter Gast: {visitsText} bisher
              {noShows > 0 ? `, ${noShows} ${noShows === 1 ? 'No-Show' : 'No-Shows'}` : ''}.
            </Text>
          )}
        </View>
      ) : null}
      <Input
        ref={phoneRef}
        label="Telefon (oder E-Mail)"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="off"
        error={fieldErrors.phone}
        returnKeyType="next"
        onSubmitEditing={() => occasionRef.current?.focus()}
        submitBehavior="submit"
        testID="field-phone"
      />
      <Input
        ref={occasionRef}
        label="Anlass (optional)"
        value={occasion}
        onChangeText={setOccasion}
        returnKeyType="next"
        onSubmitEditing={() => notesRef.current?.focus()}
        submitBehavior="submit"
        testID="field-occasion"
      />
      <Input
        ref={notesRef}
        label="Notizen (optional)"
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
        style={styles.notes}
        testID="field-notes"
      />

      <ChoiceRow<Source>
        label="Eingegangen über"
        testID="source"
        value={source}
        onChange={setSource}
        options={[
          { value: 'phone', label: 'Telefon' },
          { value: 'online', label: 'Online' },
          { value: 'walkin', label: 'Vor Ort' },
        ]}
      />

      <ChoiceRow<NewStatus>
        label="Status"
        testID="status"
        value={status}
        onChange={setStatus}
        options={[
          { value: 'pending', label: 'Offen' },
          { value: 'confirmed', label: 'Bestätigt' },
          { value: 'seated', label: 'Am Tisch' },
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
          <Text style={styles.noticeText}>
            Kein freier Tisch hat die gewählten Merkmale. Die nächsten Alternativen stehen unten.
          </Text>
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
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    pair: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    stack: {
      gap: spacing.md,
    },
    pairItem: {
      flex: 1,
    },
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
    known: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.sm,
      padding: spacing.sm + 4,
      gap: spacing.xs,
      alignItems: 'flex-start',
    },
    knownText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    noticeText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
    },
  });
