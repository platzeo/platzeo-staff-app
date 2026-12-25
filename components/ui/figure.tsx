import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, fontSize, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

/** A number of the day under its label, on Start and in the handover. */
export function Figure({
  label,
  value,
  sub,
  width,
  accessibilityLabel,
  testID,
}: {
  /** Text, or a line with an icon. */
  label: ReactNode;
  /** A number, or its placeholder while it loads. */
  value: ReactNode;
  sub?: string;
  width: number;
  accessibilityLabel: string;
  testID: string;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.figure, { width }]} accessible accessibilityLabel={accessibilityLabel} testID={testID}>
      {typeof label === 'string' ? (
        <Text style={styles.label} numberOfLines={2}>
          {label}
        </Text>
      ) : (
        label
      )}
      {typeof value === 'object' ? value : <Text style={styles.value}>{value}</Text>}
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    figure: {
      gap: 2,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    value: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      lineHeight: 34,
      letterSpacing: -0.5,
      color: colors.onSurface,
    },
    sub: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.outline,
    },
  });
