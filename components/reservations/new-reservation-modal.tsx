import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  api,
  AvailabilityTable,
  AvailabilityCombination,
  ReservationStatus,
  Tag,
  tableLabel,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';
import { TagFilter } from './tag-filter';

interface NewReservationModalProps {
  visible: boolean;
  onClose: () => void;
  initialDate?: string;
  onCreated?: (id: string) => void;
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function validateEmail(e: string) {
  return /^\S+@\S+\.\S+$/.test(e);
}

type Source = 'phone' | 'online' | 'walkin';

export function NewReservationModal({
  visible,
  onClose,
  initialDate,
  onCreated,
}: NewReservationModalProps) {
  const [date, setDate] = useState(initialDate ?? todayISO());
  const [time, setTime] = useState('19:00');
  const [partySize, setPartySize] = useState(2);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [occasion, setOccasion] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<ReservationStatus>('confirmed');
  const [source, setSource] = useState<Source>('phone');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedComboIds, setSelectedComboIds] = useState<string[] | null>(null);
  const [requiredTagIds, setRequiredTagIds] = useState<string[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tables, setTables] = useState<AvailabilityTable[]>([]);
  const [combos, setCombos] = useState<AvailabilityCombination[]>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!visible) {
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhone('');
      setOccasion('');
      setNotes('');
      setSelectedTableId(null);
      setSelectedComboIds(null);
      setRequiredTagIds([]);
      setError(null);
      setFieldErrors({});
    } else {
      setDate(initialDate ?? todayISO());
    }
  }, [visible, initialDate]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    api
      .tags()
      .then((res) => {
        if (!cancelled) setTags(res);
      })
      .catch(() => {
        if (!cancelled) setTags([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const loadAvailability = useCallback(async () => {
    setLoadingTables(true);
    try {
      const res = await api.tableAvailability(date, time, partySize);
      setTables(res.tables);
      setCombos(res.combinations);
    } catch (e: any) {
      setError(e.message || 'Tische konnten nicht geladen werden');
    } finally {
      setLoadingTables(false);
    }
  }, [date, time, partySize]);

  useEffect(() => {
    if (visible) loadAvailability();
  }, [visible, loadAvailability]);

  function validate() {
    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = 'Pflichtfeld';
    if (!lastName.trim()) errs.lastName = 'Pflichtfeld';
    if (!email.trim()) errs.email = 'Pflichtfeld';
    else if (!validateEmail(email)) errs.email = 'Ungültige E-Mail';
    if (!/^\d{2}:\d{2}$/.test(time)) errs.time = 'Format HH:MM';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.date = 'Format YYYY-MM-DD';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit() {
    if (!validate()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createReservation({
        date,
        time,
        partySize,
        guestFirstName: firstName.trim(),
        guestLastName: lastName.trim(),
        guestEmail: email.trim(),
        guestPhone: phone.trim() || undefined,
        occasion: occasion.trim() || undefined,
        notes: notes.trim() || undefined,
        status,
        source,
        tableId: selectedComboIds ? undefined : selectedTableId ?? undefined,
        combinedTableIds: selectedComboIds ?? undefined,
        requiredTagIds: requiredTagIds.length > 0 ? requiredTagIds : undefined,
      });
      onCreated?.(created.id);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Anlegen fehlgeschlagen');
    } finally {
      setSubmitting(false);
    }
  }

  const hasAllTags = (ids: string[] | undefined) =>
    requiredTagIds.length === 0 ||
    requiredTagIds.every((id) => (ids || []).includes(id));

  const displayTables = useMemo(() => {
    return [...tables].sort((a, b) => {
      if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
      const ta = hasAllTags(a.tags) ? 0 : 1;
      const tb = hasAllTags(b.tags) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
      return a.minCapacity - b.minCapacity;
    });
  }, [tables, requiredTagIds]);

  const displayCombos = useMemo(() => {
    return [...combos].sort((a, b) => {
      if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
      const ta = hasAllTags(a.tags) ? 0 : 1;
      const tb = hasAllTags(b.tags) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
      return a.combinedMinCapacity - b.combinedMinCapacity;
    });
  }, [combos, requiredTagIds]);

  const hasTagRequirement = requiredTagIds.length > 0;
  const noTagMatch =
    hasTagRequirement &&
    !loadingTables &&
    displayTables.every(
      (t) => t.isBooked || !t.fitsPartySize || !hasAllTags(t.tags),
    ) &&
    displayCombos.every(
      (c) => c.isBooked || !c.fitsPartySize || !hasAllTags(c.tags),
    ) &&
    (displayTables.some((t) => !t.isBooked && t.fitsPartySize) ||
      displayCombos.some((c) => !c.isBooked && c.fitsPartySize));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Neue Reservierung"
      footer={
        <Button
          onPress={submit}
          loading={submitting}
          disabled={submitting}
          fullWidth
          size="lg"
        >
          Reservierung anlegen
        </Button>
      }
    >
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.row}>
        <Input
          label="Datum"
          value={date}
          onChangeText={setDate}
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
          error={fieldErrors.date}
          containerStyle={{ flex: 1 }}
        />
        <Input
          label="Uhrzeit"
          value={time}
          onChangeText={setTime}
          placeholder="HH:MM"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          error={fieldErrors.time}
          containerStyle={{ flex: 1 }}
        />
      </View>

      <View>
        <Text style={styles.sectionLabel}>PERSONEN</Text>
        <View style={styles.pillRow}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
            <Pressable
              key={n}
              onPress={() => setPartySize(n)}
              style={({ pressed }) => [
                styles.pill,
                partySize === n && styles.pillActive,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  partySize === n && styles.pillTextActive,
                ]}
              >
                {n}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.row}>
        <Input
          label="Vorname"
          value={firstName}
          onChangeText={setFirstName}
          error={fieldErrors.firstName}
          containerStyle={{ flex: 1 }}
        />
        <Input
          label="Nachname"
          value={lastName}
          onChangeText={setLastName}
          error={fieldErrors.lastName}
          containerStyle={{ flex: 1 }}
        />
      </View>

      <Input
        label="E-Mail"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        error={fieldErrors.email}
      />
      <Input
        label="Telefon"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
      />
      <Input label="Anlass" value={occasion} onChangeText={setOccasion} />
      <Input
        label="Notizen"
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
      />

      <View>
        <Text style={styles.sectionLabel}>QUELLE</Text>
        <View style={styles.pillRow}>
          {(['phone', 'online', 'walkin'] as Source[]).map((s) => (
            <Pressable
              key={s}
              onPress={() => setSource(s)}
              style={({ pressed }) => [
                styles.pillWide,
                source === s && styles.pillActive,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  source === s && styles.pillTextActive,
                ]}
              >
                {s === 'phone' ? 'Telefon' : s === 'online' ? 'Online' : 'Walk-in'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View>
        <Text style={styles.sectionLabel}>STATUS</Text>
        <View style={styles.pillRow}>
          {(['pending', 'confirmed', 'seated'] as ReservationStatus[]).map(
            (s) => (
              <Pressable
                key={s}
                onPress={() => setStatus(s)}
                style={({ pressed }) => [
                  styles.pillWide,
                  status === s && styles.pillActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    status === s && styles.pillTextActive,
                  ]}
                >
                  {s === 'pending'
                    ? 'Offen'
                    : s === 'confirmed'
                      ? 'Bestätigt'
                      : 'Sitzt'}
                </Text>
              </Pressable>
            ),
          )}
        </View>
      </View>

      {tags.length > 0 ? (
        <TagFilter
          tags={tags}
          selectedTagIds={requiredTagIds}
          onChange={setRequiredTagIds}
        />
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <View style={styles.tableHeader}>
          <Text style={styles.sectionLabel}>TISCH (OPTIONAL)</Text>
          {loadingTables ? <Text style={styles.muted}>Wird geladen…</Text> : null}
        </View>

        {noTagMatch ? (
          <View style={styles.tagWarning}>
            <Text style={styles.tagWarningText}>
              Kein passender Tisch mit diesen Tags – nächste Alternativen unten.
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            setSelectedTableId(null);
            setSelectedComboIds(null);
          }}
          style={({ pressed }) => [
            styles.tableRow,
            !selectedTableId && !selectedComboIds && styles.tableRowActive,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.tableName}>Automatisch zuweisen</Text>
            <Text style={styles.muted}>Server wählt passenden Tisch</Text>
          </View>
        </Pressable>

        {displayTables.map((t) => {
          const disabled = t.isBooked;
          const active = selectedTableId === t.id && !selectedComboIds;
          const tagMiss = hasTagRequirement && !hasAllTags(t.tags);
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                if (disabled) return;
                setSelectedTableId(t.id);
                setSelectedComboIds(null);
              }}
              style={({ pressed }) => [
                styles.tableRow,
                active && styles.tableRowActive,
                disabled && { opacity: 0.45 },
                tagMiss && !disabled && { opacity: 0.7 },
                pressed && !disabled && { opacity: 0.85 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.tableName}>
                  {tableLabel(t.name)}
                  {t.area ? `  ·  ${t.area}` : ''}
                </Text>
                <Text style={styles.muted}>
                  {t.minCapacity}–{t.maxCapacity} Pers.
                  {t.isBooked
                    ? `  ·  Belegt ${t.bookedTime ?? ''}`
                    : tagMiss
                      ? `  ·  Ohne gewählte Tags`
                      : ''}
                </Text>
              </View>
            </Pressable>
          );
        })}

        {displayCombos.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { marginTop: spacing.sm }]}>
              KOMBINATIONEN
            </Text>
            {displayCombos.map((c) => {
              const key = c.tableIds.join('+');
              const active = selectedComboIds?.join('+') === key;
              const disabled = c.isBooked || !c.fitsPartySize;
              const tagMiss = hasTagRequirement && !hasAllTags(c.tags);
              return (
                <Pressable
                  key={key}
                  onPress={() => {
                    if (disabled) return;
                    setSelectedComboIds(c.tableIds);
                    setSelectedTableId(null);
                  }}
                  style={({ pressed }) => [
                    styles.tableRow,
                    active && styles.tableRowActive,
                    disabled && { opacity: 0.45 },
                    tagMiss && !disabled && { opacity: 0.7 },
                    pressed && !disabled && { opacity: 0.85 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tableName}>
                      {c.names.map((n) => tableLabel(n)).join(' + ')}
                    </Text>
                    <Text style={styles.muted}>
                      {c.combinedMinCapacity}–{c.combinedMaxCapacity} Pers.
                      {tagMiss ? `  ·  Ohne gewählte Tags` : ''}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  pill: {
    minWidth: 40,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillWide: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: colors.primary,
  },
  pillText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  pillTextActive: {
    color: colors.onPrimary,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: spacing.sm,
  },
  tableRowActive: {
    borderColor: colors.primary,
  },
  tableName: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  muted: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: colors.errorContainer,
    padding: spacing.sm + 4,
    borderRadius: borderRadius.sm,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onErrorContainer,
  },
  tagWarning: {
    backgroundColor: colors.tertiaryContainer,
    padding: spacing.sm + 2,
    borderRadius: borderRadius.sm,
  },
  tagWarningText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurface,
  },
});
