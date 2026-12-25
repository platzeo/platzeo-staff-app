import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { borderRadius, fonts, fontSize, heatColor, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function monthLabel(year: number, month: number) {
  return `${MONTHS[month - 1]} ${year}`;
}

/** Weeks of a month, Monday first. `null` pads the first and last week. */
export function monthWeeks(year: number, month: number): (number | null)[][] {
  const total = new Date(year, month, 0).getDate();
  // JS: Sunday = 0. Shift so Monday = 0.
  const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: total }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export interface DayInfo {
  /** Small second line in the cell, e.g. the number of reservations. */
  note?: string;
  /** Spoken after the date, e.g. "12 Reservierungen". */
  noteLabel?: string;
  /** 0..1: how strongly the cell is tinted. */
  heat?: number;
  /** A closed day, or one with opening hours of its own: a bar at the bottom of the cell. */
  mark?: 'closed' | 'special';
}

interface MonthGridProps {
  year: number;
  month: number;
  today: string;
  selected?: string | null;
  /** Days before this date cannot be picked. */
  minDate?: string;
  dayInfo?: (iso: string) => DayInfo | undefined;
  onSelect: (iso: string) => void;
  /** Height of a day cell. Cells are as wide as a seventh of the grid. */
  cellHeight?: number;
  testID?: string;
}

/**
 * A month as rows of seven equal cells under the weekday names.
 *
 * Every row is its own flex row with seven `flex: 1` cells, so a day can
 * never wrap into the wrong column. (The old grid wrapped a flat list of
 * 13.56 % cells and broke after six cells on a phone.)
 */
export function MonthGrid({
  year,
  month,
  today,
  selected,
  minDate,
  dayInfo,
  onSelect,
  cellHeight = 44,
  testID = 'day',
}: MonthGridProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const weeks = useMemo(() => monthWeeks(year, month), [year, month]);

  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {WEEKDAYS.map((w) => (
          <Text key={w} style={styles.weekday}>
            {w}
          </Text>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} style={styles.week}>
          {week.map((day, di) => {
            if (day == null) return <View key={`pad-${di}`} style={styles.cellSlot} />;
            const iso = isoDate(year, month, day);
            const info = dayInfo?.(iso);
            const disabled = minDate != null && iso < minDate;
            const isToday = iso === today;
            const isSelected = iso === selected;
            const heat = info?.heat ?? 0;
            const tint = heat > 0 ? heatColor(colors, heat) : null;
            const strong = tint?.strong ?? false;
            const background = isSelected
              ? colors.primary
              : (tint?.background ?? 'transparent');
            const foreground = isSelected
              ? colors.onPrimary
              : strong
                ? colors.onHeatStrong
                : colors.onSurface;
            return (
              <View key={iso} style={styles.cellSlot}>
                <Pressable
                  onPress={() => onSelect(iso)}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected, disabled }}
                  accessibilityLabel={`${WEEKDAYS_LONG[di]}, ${day}. ${MONTHS[month - 1]}${
                    isToday ? ', heute' : ''
                  }${info?.noteLabel ? `, ${info.noteLabel}` : ''}`}
                  testID={`${testID}-${iso}`}
                  style={({ pressed }) => [
                    styles.cell,
                    { height: cellHeight, backgroundColor: background },
                    // Today stands out in both themes, also next to the busiest day
                    // (S2VT-10: a thin outline was faint in dark).
                    isToday && !isSelected && { borderColor: colors.accent, borderWidth: 3 },
                    disabled && { opacity: 0.35 },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNum,
                      { color: foreground },
                      isToday && { fontFamily: fonts.displayBold },
                    ]}
                    allowFontScaling={false}
                  >
                    {day}
                  </Text>
                  {info?.note ? (
                    <Text style={[styles.note, { color: foreground }]} allowFontScaling={false}>
                      {info.note}
                    </Text>
                  ) : null}
                  {info?.mark ? (
                    <View
                      style={[
                        styles.mark,
                        cellHeight < LOW_CELL && styles.markBeside,
                        {
                          backgroundColor: isSelected || strong ? foreground : info.mark === 'closed' ? colors.error : colors.accent,
                        },
                      ]}
                    />
                  ) : null}
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const GAP = 4;
/** Below this height the mark has no room under the number of reservations. */
const LOW_CELL = 52;

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    grid: {
      gap: GAP,
    },
    week: {
      flexDirection: 'row',
      gap: GAP,
    },
    weekday: {
      flex: 1,
      textAlign: 'center',
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      paddingVertical: 4,
    },
    cellSlot: {
      flex: 1,
    },
    cell: {
      borderRadius: borderRadius.sm,
      borderWidth: 1.5,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 1,
    },
    mark: {
      position: 'absolute',
      bottom: 3,
      width: 18,
      height: 3,
      borderRadius: 2,
    },
    markBeside: {
      bottom: undefined,
      right: 4,
      width: 3,
      height: 18,
    },
    dayNum: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.sm,
    },
    note: {
      fontFamily: fonts.sansMedium,
      fontSize: 11,
      opacity: 0.85,
    },
  });
