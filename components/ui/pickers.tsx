import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock } from 'lucide-react-native';
import { MonthGrid, monthLabel } from './month-grid';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { formatDateLong } from '../../lib/dates';

/**
 * Date and time pickers that open in place, under their field. They stay
 * inside the sheet that holds the form, so there is no second dialog and the
 * system's 12/24-hour and locale settings do not leak in.
 */

interface FieldShellProps {
  label: string;
  value: string;
  icon: 'date' | 'time';
  open: boolean;
  onToggle: () => void;
  error?: string;
  testID: string;
  children: React.ReactNode;
}

function FieldShell({ label, value, icon, open, onToggle, error, testID, children }: FieldShellProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const Icon = icon === 'date' ? CalendarDays : Clock;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open }}
        testID={testID}
        style={({ pressed }) => [
          styles.field,
          open && styles.fieldOpen,
          error ? styles.fieldError : null,
          pressed && { opacity: 0.7 },
        ]}
      >
        <Icon size={16} color={colors.onSurfaceVariant} />
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
        <Chevron size={16} color={colors.onSurfaceVariant} />
      </Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {open ? <View style={styles.panel}>{children}</View> : null}
    </View>
  );
}

// ── Date ───────────────────────────────────────────────────────────

interface DateFieldProps {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (iso: string) => void;
  today: string;
  minDate?: string;
  error?: string;
  testID?: string;
}

export function DateField({ label, value, onChange, today, minDate, error, testID = 'date-field' }: DateFieldProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(value.slice(0, 4)));
  const [month, setMonth] = useState(() => Number(value.slice(5, 7)));

  // Show the month of the value whenever the picker opens.
  useEffect(() => {
    if (!open) return;
    setYear(Number(value.slice(0, 4)));
    setMonth(Number(value.slice(5, 7)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function shift(delta: number) {
    let m = month + delta;
    let y = year;
    if (m > 12) {
      m = 1;
      y += 1;
    } else if (m < 1) {
      m = 12;
      y -= 1;
    }
    setMonth(m);
    setYear(y);
  }

  const canGoBack = !minDate || `${year}-${String(month).padStart(2, '0')}` > minDate.slice(0, 7);

  return (
    <FieldShell
      label={label}
      value={value === today ? `Heute, ${formatDateLong(value)}` : formatDateLong(value)}
      icon="date"
      open={open}
      onToggle={() => setOpen((o) => !o)}
      error={error}
      testID={testID}
    >
      <View style={styles.monthRow}>
        <Pressable
          onPress={() => shift(-1)}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="Vorheriger Monat"
          testID={`${testID}-prev`}
          hitSlop={8}
          style={({ pressed }) => [styles.navBtn, !canGoBack && { opacity: 0.3 }, pressed && { opacity: 0.6 }]}
        >
          <ChevronLeft size={20} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.monthLabel}>{monthLabel(year, month)}</Text>
        <Pressable
          onPress={() => shift(1)}
          accessibilityRole="button"
          accessibilityLabel="Nächster Monat"
          testID={`${testID}-next`}
          hitSlop={8}
          style={({ pressed }) => [styles.navBtn, pressed && { opacity: 0.6 }]}
        >
          <ChevronRight size={20} color={colors.onSurface} />
        </Pressable>
      </View>
      <MonthGrid
        year={year}
        month={month}
        today={today}
        selected={value}
        minDate={minDate}
        cellHeight={40}
        testID={`${testID}-day`}
        onSelect={(iso) => {
          onChange(iso);
          setOpen(false);
        }}
      />
    </FieldShell>
  );
}

// ── Time ───────────────────────────────────────────────────────────

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = [0, 15, 30, 45];
const HOUR_CELL = 44;

interface TimeFieldProps {
  label: string;
  /** HH:MM */
  value: string;
  onChange: (time: string) => void;
  error?: string;
  testID?: string;
}

export function TimeField({ label, value, onChange, error, testID = 'time-field' }: TimeFieldProps) {
  const styles = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const hoursRef = useRef<ScrollView>(null);

  const [hour, minute] = useMemo(() => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value);
    return m ? [Number(m[1]) % 24, Number(m[2])] : [19, 0];
  }, [value]);

  const pad = (n: number) => String(n).padStart(2, '0');

  // Bring the chosen hour into view when the row appears.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      hoursRef.current?.scrollTo({ x: Math.max(0, (hour - 2) * (HOUR_CELL + 4)), animated: false });
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A time that is not on a quarter hour (a walk-in at 18:07) stays as it
  // is until a minute is picked.
  const minuteOptions = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort((a, b) => a - b);

  return (
    <FieldShell
      label={label}
      value={`${pad(hour)}:${pad(minute)} Uhr`}
      icon="time"
      open={open}
      onToggle={() => setOpen((o) => !o)}
      error={error}
      testID={testID}
    >
      <Text style={styles.partLabel}>Stunde</Text>
      <ScrollView
        ref={hoursRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.optionRow}
      >
        {HOURS.map((h) => {
          const active = h === hour;
          return (
            <Pressable
              key={h}
              onPress={() => onChange(`${pad(h)}:${pad(minute)}`)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${h} Uhr`}
              testID={`${testID}-hour-${pad(h)}`}
              style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.optionText, active && styles.optionTextActive]} allowFontScaling={false}>
                {pad(h)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={styles.partLabel}>Minute</Text>
      <View style={styles.optionRow}>
        {minuteOptions.map((m) => {
          const active = m === minute;
          return (
            <Pressable
              key={m}
              onPress={() => onChange(`${pad(hour)}:${pad(m)}`)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${m} Minuten`}
              testID={`${testID}-minute-${pad(m)}`}
              style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.optionText, active && styles.optionTextActive]} allowFontScaling={false}>
                {pad(m)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </FieldShell>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: {
      gap: 4,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outline,
    },
    fieldOpen: {
      borderBottomWidth: 1.5,
      borderBottomColor: colors.accent,
    },
    fieldError: {
      borderBottomColor: colors.error,
    },
    value: {
      flex: 1,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    errorText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.error,
    },
    panel: {
      marginTop: spacing.sm,
      padding: spacing.sm + 4,
      gap: spacing.sm,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerLow,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    monthLabel: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    navBtn: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    partLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    optionRow: {
      flexDirection: 'row',
      gap: 4,
    },
    option: {
      width: HOUR_CELL,
      height: 40,
      borderRadius: borderRadius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerLowest,
    },
    optionActive: {
      backgroundColor: colors.primary,
    },
    optionText: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    optionTextActive: {
      color: colors.onPrimary,
    },
  });
