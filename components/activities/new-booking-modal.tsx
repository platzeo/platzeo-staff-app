import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { DateField, TimeField } from '../ui/pickers';
import { ChoiceRow, PartySizeField } from '../reservations/form-parts';
import { api, CreateResourceBookingInput, Resource, ResourceBooking } from '../../lib/api';
import { nowHHMM, todayISO } from '../../lib/dates';
import { ApiError, messageFor } from '../../lib/errors';
import { appEvents } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { fonts, fontSize, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

interface NewBookingModalProps {
  visible: boolean;
  /** The activities that can be booked. */
  resources: Resource[];
  onClose: () => void;
  onCreated?: (booking: ResourceBooking) => void;
}

/** The current time, moved up to the next quarter of an hour. */
function nextQuarter(): string {
  const [h, m] = nowHHMM().split(':').map(Number);
  const total = Math.min(23 * 60 + 45, Math.ceil((h * 60 + m) / 15) * 15);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** The lengths an activity can be booked for, at most six of them. */
function durations(r: Resource | undefined): number[] {
  if (!r) return [60];
  const step = Math.max(15, r.slotIntervalMinutes || 30);
  const out: number[] = [];
  for (let d = r.minDurationMinutes; d <= r.maxDurationMinutes && out.length < 6; d += step) out.push(d);
  return out.length ? out : [r.minDurationMinutes || 60];
}

function durationLabel(min: number): string {
  if (min < 60) return `${min} Min.`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

const SERVER_FIELD: Record<string, string> = {
  firstName: 'firstName',
  lastName: 'lastName',
  email: 'email',
  phone: 'phone',
};

/**
 * Staff enter an activity booking: for a guest at the counter who wants the
 * billiard table now, or for a caller. The booking is confirmed at once.
 * When no unit is free in that time the server refuses, and staff can enter
 * the booking anyway.
 */
export function NewBookingModal({ visible, resources, onClose, onCreated }: NewBookingModalProps) {
  const styles = useStyles(makeStyles);
  const bookable = useMemo(() => resources.filter((r) => r.isActive), [resources]);
  const [resourceId, setResourceId] = useState<string>('');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState(nextQuarter());
  const [duration, setDuration] = useState(60);
  const [partySize, setPartySize] = useState(2);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [notifyGuest, setNotifyGuest] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const resource = bookable.find((r) => r.id === resourceId) ?? bookable[0];
  const lengths = useMemo(() => durations(resource), [resource]);
  const today = todayISO();

  useEffect(() => {
    if (!visible) return;
    setResourceId(bookable[0]?.id ?? '');
    setDate(todayISO());
    setTime(nextQuarter());
    setPartySize(2);
    setFirstName('');
    setLastName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setNotifyGuest(true);
    setErrors({});
    // Only when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Another activity has other lengths and another size limit.
  useEffect(() => {
    if (!lengths.includes(duration)) setDuration(lengths[0]);
    if (resource && partySize > resource.maxPartySize) setPartySize(resource.maxPartySize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource?.id]);

  function validate() {
    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = 'Bitte geben Sie den Vornamen ein.';
    if (!lastName.trim()) errs.lastName = 'Bitte geben Sie den Nachnamen ein.';
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = 'Diese E-Mail-Adresse ist nicht gültig.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function create(force: boolean) {
    if (!resource) return;
    const input: CreateResourceBookingInput = {
      resourceId: resource.id,
      // Restaurant time; the server reads "YYYY-MM-DDTHH:MM" that way.
      startsAt: `${date}T${time}`,
      durationMinutes: duration,
      partySize,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      notes: notes.trim() || undefined,
      notifyGuest: email.trim() ? notifyGuest : undefined,
      force: force || undefined,
    };
    setSubmitting(true);
    try {
      const created = await api.createResourceBooking(input);
      haptics.success();
      appEvents.emit('bookings-changed');
      const hints = (created.warnings ?? []).map((w) => w.message).join(' ');
      toast.success(
        `Buchung eingetragen.${created.guestNotified ? ' Der Gast erhält eine Bestätigung per E-Mail.' : ''}${
          hints ? ` Hinweis: ${hints}` : ''
        }`,
      );
      onCreated?.(created);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'RESOURCE_FULL' && !force) {
        // Staff may know that the earlier guests have left.
        Alert.alert('Trotzdem eintragen?', `${e.message} Sie können die Buchung trotzdem eintragen.`, [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Eintragen', onPress: () => void create(true) },
        ]);
        return;
      }
      if (e instanceof ApiError && e.fields) {
        const errs: Record<string, string> = {};
        for (const [key, message] of Object.entries(e.fields)) {
          if (SERVER_FIELD[key]) errs[SERVER_FIELD[key]] = message;
        }
        setErrors(errs);
      }
      haptics.warning();
      toast.error(messageFor(e, 'Die Buchung konnte nicht eingetragen werden.'));
    } finally {
      setSubmitting(false);
    }
  }

  function submit() {
    if (!validate()) {
      toast.error('Bitte prüfen Sie die markierten Felder.');
      return;
    }
    void create(false);
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      testID="new-booking-sheet"
      title="Buchung aufnehmen"
      subtitle="Für einen Gast vor Ort oder am Telefon. Die Buchung ist sofort bestätigt."
      footer={
        <Button
          onPress={submit}
          loading={submitting}
          disabled={submitting || !resource}
          fullWidth
          size="lg"
          testID="new-booking-submit"
        >
          Buchung eintragen
        </Button>
      }
    >
      {bookable.length ? (
        <ChoiceRow<string>
          label="Aktivität"
          testID="booking-resource"
          value={resource?.id ?? ''}
          onChange={setResourceId}
          options={bookable.map((r) => ({ value: r.id, label: r.name }))}
        />
      ) : (
        <Text style={styles.note}>Es ist keine Aktivität aktiv. Aktivitäten richten Sie in Platzeo im Browser ein.</Text>
      )}

      <DateField label="Datum" value={date} onChange={setDate} today={today} minDate={today} testID="new-booking-date" />
      <TimeField label="Beginn" value={time} onChange={setTime} testID="new-booking-time" />

      <ChoiceRow<number>
        label="Dauer"
        testID="booking-duration"
        value={duration}
        onChange={setDuration}
        options={lengths.map((d) => ({ value: d, label: durationLabel(d) }))}
      />

      <PartySizeField value={partySize} onChange={setPartySize} />
      {resource ? (
        <Text style={styles.note}>
          {resource.name}: höchstens {resource.maxPartySize} Personen
          {resource.quantity > 1 ? `, ${resource.quantity} Stück vorhanden` : ''}.
        </Text>
      ) : null}

      <Input
        label="Vorname"
        value={firstName}
        onChangeText={setFirstName}
        error={errors.firstName}
        autoCapitalize="words"
        testID="booking-first-name"
      />
      <Input
        label="Nachname"
        value={lastName}
        onChangeText={setLastName}
        error={errors.lastName}
        autoCapitalize="words"
        testID="booking-last-name"
      />
      <Input
        label="Telefon (optional)"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        error={errors.phone}
        testID="booking-phone"
      />
      <Input
        label="E-Mail (optional)"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={errors.email}
        testID="booking-email"
      />
      {email.trim() ? (
        <ChoiceRow<'yes' | 'no'>
          label="Bestätigung an den Gast"
          testID="booking-notify"
          value={notifyGuest ? 'yes' : 'no'}
          onChange={(v) => setNotifyGuest(v === 'yes')}
          options={[
            { value: 'yes', label: 'Per E-Mail senden' },
            { value: 'no', label: 'Nicht senden' },
          ]}
        />
      ) : null}
      <Input label="Notizen (optional)" value={notes} onChangeText={setNotes} testID="booking-notes" />
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    note: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
  });
