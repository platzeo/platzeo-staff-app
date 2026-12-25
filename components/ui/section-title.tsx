import { ReactNode } from 'react';
import { StyleSheet, Text, TextStyle } from 'react-native';
import { fonts, fontSize, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

/** The heading of a section on a screen or in a sheet. */
export function SectionTitle({ children, style }: { children: ReactNode; style?: TextStyle }) {
  const styles = useStyles(makeStyles);
  return (
    <Text style={[styles.title, style]} accessibilityRole="header">
      {children}
    </Text>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    title: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
  });
