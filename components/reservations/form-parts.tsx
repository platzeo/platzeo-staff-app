import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Input } from '../ui/input';
import { Skeleton } from '../ui/states';
import {
  AvailabilityCombination,
  AvailabilityTable,
  tableLabel,
} from '../../lib/api';
import { formatTime } from '../../lib/dates';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

// Parts shared by "Walk-in aufnehmen" and "Neue Reservierung".

// ── Field label ────────────────────────────────────────────────────

export function FieldLabel({ children, aside }: { children: string; aside?: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.labelRow}>
      <Text style={styles.label}>{children}</Text>
      {aside ? <Text style={styles.aside}>{aside}</Text> : null}
    </View>
  );
}

// ── One-of-several choice ──────────────────────────────────────────

interface ChoiceRowProps<T extends string | number> {
  label: string;
  options: readonly { value: T; label: string; spoken?: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Prefix for test ids: `<testID>-<value>`. */
  testID: string;
  /** Square cells for numbers instead of cells as wide as their text. */
  compact?: boolean;
}

/** A labelled row of options of which exactly one is chosen. */
export function ChoiceRow<T extends string | number>({
  label,
  options,
  value,
  onChange,
  testID,
  compact,
}: ChoiceRowProps<T>) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.block} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.choices}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active }}
              accessibilityLabel={o.spoken ?? o.label}
              testID={`${testID}-${o.value}`}
              style={({ pressed }) => [
                styles.choice,
                compact && styles.choiceCompact,
                active && styles.choiceActive,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const PARTY_SIZES = Array.from({ length: 12 }, (_, i) => i + 1);

/** Staff can enter parties far above the online limit (a wedding, a bus). */
const MAX_PARTY = 200;
const MORE = 0;

export function PartySizeField({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [typing, setTyping] = useState(false);
  const large = typing || !PARTY_SIZES.includes(value);
  return (
    <View style={{ gap: spacing.sm }}>
      <ChoiceRow
        label="Personen"
        compact
        testID="party"
        value={large ? MORE : value}
        onChange={(n) => {
          setTyping(n === MORE);
          if (n !== MORE) onChange(n);
        }}
        options={[
          ...PARTY_SIZES.map((n) => ({
            value: n,
            label: String(n),
            spoken: n === 1 ? '1 Person' : `${n} Personen`,
          })),
          { value: MORE, label: '13+', spoken: 'Mehr als 12 Personen' },
        ]}
      />
      {large ? (
        <Input
          label="Wie viele Personen?"
          defaultValue={value > 12 ? String(value) : ''}
          autoFocus={typing}
          keyboardType="number-pad"
          maxLength={3}
          onChangeText={(text) => {
            const n = Number(text);
            if (Number.isInteger(n) && n >= 1 && n <= MAX_PARTY) onChange(n);
          }}
          testID="party-typed"
        />
      ) : null}
    </View>
  );
}

// ── Table picker ───────────────────────────────────────────────────

interface TablePickerProps {
  tables: AvailabilityTable[];
  combos: AvailabilityCombination[];
  loading: boolean;
  /** Sentence shown when the tables could not be loaded. */
  error?: string | null;
  selectedTableId: string | null;
  selectedComboIds: string[] | null;
  onSelectTable: (id: string | null) => void;
  onSelectCombo: (ids: string[]) => void;
  /** Tags the guest asked for; rows without them are marked. */
  hasAllTags: (ids: string[] | undefined) => boolean;
  tagsRequired: boolean;
  /** Offer "let the server choose" as the first row. */
  allowAuto?: boolean;
  optional?: boolean;
}

export function TablePicker({
  tables,
  combos,
  loading,
  error,
  selectedTableId,
  selectedComboIds,
  onSelectTable,
  onSelectCombo,
  hasAllTags,
  tagsRequired,
  allowAuto,
  optional,
}: TablePickerProps) {
  const styles = useStyles(makeStyles);
  const comboKey = selectedComboIds?.join('+') ?? null;

  return (
    <View style={styles.block}>
      <FieldLabel aside={optional ? 'optional' : undefined}>Tisch</FieldLabel>

      {allowAuto ? (
        <TableRow
          title="Automatisch zuweisen"
          detail="Der Server wählt einen passenden Tisch."
          active={!selectedTableId && !selectedComboIds}
          onPress={() => onSelectTable(null)}
          testID="table-auto"
        />
      ) : null}

      {loading && !tables.length ? (
        <View style={{ gap: spacing.sm }} accessible accessibilityLabel="Wird geladen" testID="loading">
          <Skeleton height={52} radius={borderRadius.md} />
          <Skeleton height={52} radius={borderRadius.md} />
          <Skeleton height={52} radius={borderRadius.md} />
        </View>
      ) : null}

      {error && !loading && !tables.length ? <Text style={styles.problem}>{error}</Text> : null}

      {tables.map((t) => {
        const tagMiss = tagsRequired && !hasAllTags(t.tags);
        const notes: string[] = [`${t.minCapacity}–${t.maxCapacity} Pers.`];
        if (t.isBooked) notes.push(`Belegt${t.bookedTime ? ` ab ${formatTime(t.bookedTime)}` : ''}`);
        else if (t.hasWarning && t.warningTime) notes.push(`Nächste Reservierung ${formatTime(t.warningTime)}`);
        if (!t.isBooked && !t.fitsPartySize) notes.push('Passt nicht zur Personenzahl');
        if (tagMiss && !t.isBooked) notes.push('Ohne gewählte Merkmale');
        return (
          <TableRow
            key={t.id}
            title={`${tableLabel(t.name)}${t.area ? `  ·  ${t.area}` : ''}`}
            detail={notes.join('  ·  ')}
            active={selectedTableId === t.id && !selectedComboIds}
            disabled={t.isBooked}
            faded={tagMiss || !t.fitsPartySize}
            onPress={() => onSelectTable(t.id)}
            testID={`table-${t.name}`}
          />
        );
      })}

      {combos.length > 0 ? (
        <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
          <FieldLabel>Kombinierte Tische</FieldLabel>
          {combos.map((c) => {
            const key = c.tableIds.join('+');
            const tagMiss = tagsRequired && !hasAllTags(c.tags);
            const disabled = c.isBooked || !c.fitsPartySize;
            const notes: string[] = [`${c.combinedMinCapacity}–${c.combinedMaxCapacity} Pers.`];
            if (c.isBooked) notes.push('Belegt');
            else if (!c.fitsPartySize) notes.push('Passt nicht zur Personenzahl');
            if (tagMiss && !disabled) notes.push('Ohne gewählte Merkmale');
            return (
              <TableRow
                key={key}
                title={c.names.map((n) => tableLabel(n)).join(' + ')}
                detail={notes.join('  ·  ')}
                active={comboKey === key}
                disabled={disabled}
                faded={tagMiss}
                onPress={() => onSelectCombo(c.tableIds)}
                testID={`table-combo-${c.names.join('+')}`}
              />
            );
          })}
        </View>
      ) : null}

      {!loading && !error && !tables.length ? (
        <Text style={styles.problem}>Für diese Zeit sind keine Tische eingerichtet.</Text>
      ) : null}
    </View>
  );
}

function TableRow({
  title,
  detail,
  active,
  disabled,
  faded,
  onPress,
  testID,
}: {
  title: string;
  detail: string;
  active: boolean;
  disabled?: boolean;
  faded?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, checked: active, disabled: !!disabled }}
      accessibilityLabel={`${title}, ${detail}`}
      testID={testID}
      style={({ pressed }) => [
        styles.tableRow,
        active && styles.tableRowActive,
        disabled && { opacity: 0.45 },
        !disabled && faded && !active && { opacity: 0.7 },
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.tableName}>{title}</Text>
        <Text style={styles.tableDetail}>{detail}</Text>
      </View>
      {active ? <Check size={20} color={colors.accent} /> : null}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    block: {
      gap: spacing.sm,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.sm,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    aside: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.outline,
    },
    choices: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    choice: {
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerLowest,
    },
    choiceCompact: {
      paddingHorizontal: 0,
      width: 44,
    },
    choiceActive: {
      backgroundColor: colors.primary,
    },
    choiceText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    choiceTextActive: {
      color: colors.onPrimary,
    },
    tableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 56,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    tableRowActive: {
      borderColor: colors.accent,
      backgroundColor: colors.accentContainer,
    },
    tableName: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    tableDetail: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    problem: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
  });
