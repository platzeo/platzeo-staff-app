import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { ChoiceRow } from '../reservations/form-parts';
import { SectionTitle } from '../floor-plan/sheet-parts';
import {
  api,
  type Resource,
  type ResourceCategory,
  type ResourceInput,
  type ResourcePriceMode,
  type ResourceUpdate,
} from '../../lib/api';
import { ApiError, messageFor } from '../../lib/errors';
import { appEvents } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

/**
 * A new or an existing activity (SB-04): the fields of the web admin's form
 * (web/app/admin/resources/_components/resource-form.tsx) with the same
 * limits, sent to the same routes, which check them again with the web's
 * schema. The picture and the activity's own opening hours stay in the
 * dashboard: an activity made here takes the restaurant's hours.
 */

/**
 * The number fields. `Pick` fails the type check when one of them is not a
 * key of what the app sends (`ResourceInput`), which `api-contract.ts` holds
 * against the route's schema; a spread of these numbers would not be checked
 * for unknown keys otherwise (S4VST-01).
 */
type NumberKey = keyof Pick<
  ResourceInput,
  | 'quantity'
  | 'maxPartySize'
  | 'minDurationMinutes'
  | 'maxDurationMinutes'
  | 'slotIntervalMinutes'
  | 'bufferMinutes'
  | 'minAdvanceHours'
  | 'maxAdvanceDays'
  | 'cancellationHours'
  | 'taxRate'
>;

/** Label and limits of each number, as in the web admin's form. */
const NUMBERS: { key: NumberKey; label: string; min: number; max: number }[] = [
  { key: 'quantity', label: 'Anzahl (gleichzeitig buchbar)', min: 1, max: 200 },
  { key: 'maxPartySize', label: 'Höchstens Personen', min: 1, max: 200 },
  { key: 'minDurationMinutes', label: 'Kürzeste Dauer (Min.)', min: 15, max: 720 },
  { key: 'maxDurationMinutes', label: 'Längste Dauer (Min.)', min: 15, max: 720 },
  { key: 'slotIntervalMinutes', label: 'Beginn möglich alle (Min.)', min: 15, max: 120 },
  { key: 'bufferMinutes', label: 'Pause zwischen Buchungen (Min.)', min: 0, max: 120 },
  { key: 'minAdvanceHours', label: 'Vorlauf mindestens (Std.)', min: 0, max: 720 },
  { key: 'maxAdvanceDays', label: 'Buchbar im Voraus (Tage)', min: 1, max: 365 },
  { key: 'cancellationHours', label: 'Stornofrist (Std.)', min: 0, max: 720 },
];
const TAX = { key: 'taxRate' as const, label: 'MwSt. (%)', min: 0, max: 50 };

interface FormState {
  name: string;
  categoryId: string | null;
  description: string;
  numbers: Record<NumberKey, string>;
  priceMode: ResourcePriceMode;
  price: string;
  confirmationMode: 'instant' | 'request';
  isActive: boolean;
  isOnlineBookable: boolean;
}

/** The defaults of a new activity: those of the web admin's form. */
const NEW_NUMBERS: Record<NumberKey, number> = {
  quantity: 1,
  maxPartySize: 4,
  minDurationMinutes: 60,
  maxDurationMinutes: 180,
  slotIntervalMinutes: 30,
  bufferMinutes: 0,
  minAdvanceHours: 0,
  maxAdvanceDays: 60,
  cancellationHours: 24,
  taxRate: 19,
};

const euro = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

function formOf(r: Resource | null, categories: ResourceCategory[]): FormState {
  const numbers = {} as Record<NumberKey, string>;
  for (const key of Object.keys(NEW_NUMBERS) as NumberKey[]) {
    numbers[key] = String(r ? r[key] : NEW_NUMBERS[key]);
  }
  return {
    name: r?.name ?? '',
    categoryId: r ? r.categoryId : (categories[0]?.id ?? null),
    description: r?.description ?? '',
    numbers,
    priceMode: r?.priceMode ?? 'free',
    price: euro(r?.priceCents ?? 0),
    confirmationMode: r?.confirmationMode ?? 'instant',
    isActive: r?.isActive ?? true,
    isOnlineBookable: r?.isOnlineBookable ?? true,
  };
}

/** A whole number typed in a field, or null. */
function wholeNumber(text: string): number | null {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** "12,50" or "12.5" → 1250 cents, or null. */
function cents(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** The values to send, or the problems of the fields. */
export function readResourceForm(
  form: FormState,
): { ok: true; values: ResourceInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = form.name.trim();
  if (!name) errors.name = 'Name ist erforderlich';
  else if (name.length > 120) errors.name = 'Der Name darf höchstens 120 Zeichen lang sein';
  if (form.description.length > 2000) errors.description = 'Die Beschreibung darf höchstens 2000 Zeichen lang sein';
  const numbers = {} as Record<NumberKey, number>;
  for (const f of [...NUMBERS, TAX]) {
    const n = wholeNumber(form.numbers[f.key]);
    if (n === null || n < f.min || n > f.max) errors[f.key] = `Bitte eine ganze Zahl von ${f.min} bis ${f.max}.`;
    else numbers[f.key] = n;
  }
  if (
    errors.minDurationMinutes === undefined &&
    errors.maxDurationMinutes === undefined &&
    numbers.maxDurationMinutes < numbers.minDurationMinutes
  ) {
    errors.maxDurationMinutes = 'Die längste Dauer darf nicht kürzer sein als die kürzeste';
  }
  let priceCents = 0;
  if (form.priceMode !== 'free') {
    const c = cents(form.price);
    if (c === null || c > 1_000_000) errors.priceCents = 'Bitte einen Betrag von 0 bis 10.000 € eingeben.';
    else priceCents = c;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      name,
      categoryId: form.categoryId,
      description: form.description,
      ...numbers,
      priceMode: form.priceMode,
      priceCents,
      confirmationMode: form.confirmationMode,
      isActive: form.isActive,
      isOnlineBookable: form.isOnlineBookable,
    },
  };
}

/** Only what differs from the activity as it is: a missing key stays as it is. */
function changesOf(values: ResourceInput, r: Resource): ResourceUpdate {
  const out: ResourceUpdate = {};
  for (const key of Object.keys(values) as (keyof ResourceInput)[]) {
    const value = values[key];
    if ((r as Record<string, unknown>)[key] !== value && !(key === 'description' && (r.description ?? '') === value)) {
      (out as Record<keyof ResourceInput, unknown>)[key] = value;
    }
  }
  return out;
}

interface ResourceFormProps {
  visible: boolean;
  /** null: a new activity. */
  resource: Resource | null;
  categories: ResourceCategory[];
  onClose: () => void;
  onSaved: (saved: Resource, created: boolean) => void;
}

export function ResourceForm({ visible, resource, categories, onClose, onSaved }: ResourceFormProps) {
  const styles = useStyles(makeStyles);
  const [form, setForm] = useState<FormState>(() => formOf(resource, categories));
  const [initial, setInitial] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const start = formOf(resource, categories);
    setForm(start);
    setInitial(JSON.stringify(start));
    setErrors({});
    // Only when the form opens or another activity is chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, resource?.id]);

  const dirty = useMemo(() => JSON.stringify(form) !== initial, [form, initial]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e));
  };
  const setNumber = (key: NumberKey, text: string) => {
    setForm((f) => ({ ...f, numbers: { ...f.numbers, [key]: text } }));
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e));
  };

  function close() {
    if (!dirty || saving) {
      onClose();
      return;
    }
    Alert.alert('Änderungen verwerfen?', 'Was Sie eingegeben haben, wird nicht gespeichert.', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: onClose },
    ]);
  }

  async function save() {
    const read = readResourceForm(form);
    if (!read.ok) {
      setErrors(read.errors);
      haptics.warning();
      toast.error('Bitte prüfen Sie die markierten Felder.');
      return;
    }
    setSaving(true);
    try {
      const saved = resource
        ? await api.updateResource(resource.id, changesOf(read.values, resource))
        : await api.createResource(read.values);
      haptics.success();
      appEvents.emit('bookings-changed');
      toast.success(resource ? 'Aktivität gespeichert.' : 'Aktivität angelegt.');
      onSaved({ ...(resource ?? {}), ...saved } as Resource, !resource);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      haptics.warning();
      toast.error(messageFor(e, 'Die Aktivität konnte nicht gespeichert werden.'));
    } finally {
      setSaving(false);
    }
  }

  const numberField = (f: { key: NumberKey; label: string; min: number; max: number }) => (
    <Input
      key={f.key}
      label={f.label}
      value={form.numbers[f.key]}
      onChangeText={(t) => setNumber(f.key, t)}
      keyboardType="number-pad"
      error={errors[f.key] || undefined}
      containerStyle={styles.half}
      testID={`resource-${f.key}`}
    />
  );

  return (
    <Sheet
      visible={visible}
      onClose={close}
      testID="resource-form-sheet"
      title={resource ? 'Aktivität bearbeiten' : 'Neue Aktivität'}
      subtitle={resource?.name}
      footer={
        <Button
          onPress={() => void save()}
          loading={saving}
          disabled={saving || (!!resource && !dirty)}
          fullWidth
          size="lg"
          testID="resource-form-save"
        >
          {resource ? 'Speichern' : 'Aktivität anlegen'}
        </Button>
      }
    >
      <Input
        label="Name"
        value={form.name}
        onChangeText={(t) => set('name', t)}
        maxLength={120}
        error={errors.name || undefined}
        testID="resource-name"
      />
      <ChoiceRow<string>
        label="Kategorie"
        testID="resource-category"
        value={form.categoryId ?? ''}
        onChange={(v) => set('categoryId', v || null)}
        options={[
          { value: '', label: 'Ohne Kategorie' },
          ...categories.map((c) => ({ value: c.id, label: c.isActive ? c.name : `${c.name} (inaktiv)` })),
        ]}
      />
      {errors.categoryId ? <Text style={styles.error}>{errors.categoryId}</Text> : null}
      <Input
        label="Beschreibung"
        value={form.description}
        onChangeText={(t) => set('description', t)}
        maxLength={2000}
        multiline
        error={errors.description || undefined}
        testID="resource-description"
      />

      <SectionTitle>Buchungsregeln</SectionTitle>
      <ChoiceRow<'instant' | 'request'>
        label="Bestätigung"
        testID="resource-confirmation"
        value={form.confirmationMode}
        onChange={(v) => set('confirmationMode', v)}
        options={[
          { value: 'instant', label: 'Sofort bestätigt' },
          { value: 'request', label: 'Auf Anfrage' },
        ]}
      />
      <View style={styles.grid}>{NUMBERS.map(numberField)}</View>

      <SectionTitle>Preis</SectionTitle>
      <ChoiceRow<ResourcePriceMode>
        label="Berechnung"
        testID="resource-price-mode"
        value={form.priceMode}
        onChange={(v) => set('priceMode', v)}
        options={[
          { value: 'free', label: 'Kostenlos' },
          { value: 'per_hour', label: 'Pro Stunde' },
          { value: 'per_booking', label: 'Pro Buchung' },
          { value: 'per_person', label: 'Pro Person' },
        ]}
      />
      <View style={styles.grid}>
        {form.priceMode !== 'free' ? (
          <Input
            label="Preis (€)"
            value={form.price}
            onChangeText={(t) => set('price', t)}
            keyboardType="decimal-pad"
            error={errors.priceCents || undefined}
            containerStyle={styles.half}
            testID="resource-price"
          />
        ) : null}
        {numberField(TAX)}
      </View>
      <Text style={styles.hint}>Der Preis wird dem Gast angezeigt. Bezahlt wird vor Ort.</Text>

      <SectionTitle>Sichtbarkeit</SectionTitle>
      <ChoiceRow<'yes' | 'no'>
        label="Aktiv"
        testID="resource-active"
        value={form.isActive ? 'yes' : 'no'}
        onChange={(v) => set('isActive', v === 'yes')}
        options={[
          { value: 'yes', label: 'Aktiv' },
          { value: 'no', label: 'Nicht aktiv' },
        ]}
      />
      <Text style={styles.hint}>Eine inaktive Aktivität kann niemand buchen. Bestehende Buchungen bleiben.</Text>
      <ChoiceRow<'yes' | 'no'>
        label="Online buchbar"
        testID="resource-online"
        value={form.isOnlineBookable ? 'yes' : 'no'}
        onChange={(v) => set('isOnlineBookable', v === 'yes')}
        options={[
          { value: 'yes', label: 'Auf der Buchungsseite' },
          { value: 'no', label: 'Nur im Haus' },
        ]}
      />
      <Text style={styles.hint}>
        {resource && !resource.useRestaurantHours
          ? 'Die Aktivität hat eigene Öffnungszeiten. Sie und das Bild ändern Sie in Platzeo im Browser.'
          : 'Die Aktivität ist zu den Öffnungszeiten des Restaurants buchbar. Eigene Zeiten und ein Bild legen Sie in Platzeo im Browser fest.'}
      </Text>
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      // A label on two lines keeps its field on the line of the others.
      alignItems: 'flex-end',
      columnGap: spacing.md,
      rowGap: spacing.md,
    },
    half: {
      flexGrow: 1,
      flexBasis: 140,
    },
    hint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
    error: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.error,
    },
  });
