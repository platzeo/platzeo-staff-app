import { Children, isValidElement, ReactNode } from 'react';
import { Pressable, PressableProps, StyleSheet, View, ViewStyle } from 'react-native';
import { spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { usePreferences } from '../../lib/preferences';

/** How far a row reaches out beside the text, so a pressed or selected row has air and its text stays on the line of the page. */
const REACH = spacing.md;

/** A list: rows below each other with a thin line between them. */
export function Rows({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.rows, style]}>
      {Children.toArray(children).map((row, i) => (
        <View key={isValidElement(row) ? row.key : i}>
          {i > 0 ? <View style={styles.line} /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}

interface RowProps extends Omit<PressableProps, 'style' | 'children'> {
  children: ReactNode;
  /** The row shown in the pane next to the list. */
  selected?: boolean;
  /** Lower rows for the density "Kompakt"; only lists with many rows follow it. */
  dense?: boolean;
  style?: ViewStyle;
}

/** One row of `Rows`. Without `onPress` it is not a button. */
export function Row({ children, selected, dense, style, onPress, disabled, ...props }: RowProps) {
  const styles = useStyles(makeStyles);
  const compact = usePreferences().density === 'compact' && dense;
  const look = [styles.row, compact && styles.compact, selected && styles.selected, style];
  if (!onPress) {
    return (
      <View style={look} accessible accessibilityLabel={props.accessibilityLabel} testID={props.testID}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      {...props}
      style={({ pressed }) => [look, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    rows: {
      marginHorizontal: -REACH,
    },
    line: {
      height: 1,
      marginHorizontal: REACH,
      backgroundColor: colors.surfaceContainer,
    },
    // Not transparent: a swipe moves the row off its buttons.
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      minHeight: 60,
      paddingHorizontal: REACH,
      paddingVertical: spacing.sm + 4,
      backgroundColor: colors.surface,
    },
    compact: {
      minHeight: 48,
      paddingVertical: spacing.xs + 2,
    },
    selected: {
      backgroundColor: colors.surfaceContainer,
    },
    pressed: {
      backgroundColor: colors.surfaceContainerLow,
    },
  });
