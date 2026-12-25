import { StyleSheet, Text } from 'react-native';
import { specialDayOn, specialDayText, useSpecialDays } from '../../lib/day-facts';
import { fonts, fontSize, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

/** One line above a day's reservations when the day is special; nothing on every other day. */
export function DayFact({ date }: { date: string }) {
  const styles = useStyles(makeStyles);
  const day = specialDayOn(useSpecialDays(date, date), date);
  if (!day) return null;
  return (
    <Text style={[styles.text, !day.hours && styles.closed]} testID="day-fact">
      {specialDayText(day)}
    </Text>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    text: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.accent,
    },
    closed: {
      color: colors.error,
    },
  });
