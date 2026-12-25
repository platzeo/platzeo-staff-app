import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

/** A state: a dot in its colour and the word, as on the web. */
export function StatusLabel({
  color,
  text,
  aside,
  small,
  style,
  testID,
}: {
  color: string;
  text: string;
  /** Said after the state, like where a reservation comes from. */
  aside?: string;
  /** In a list. */
  small?: boolean;
  style?: ViewStyle;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.line, style]} testID={testID}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.text, small && styles.small]} numberOfLines={small ? 1 : undefined}>
        {text}
        {aside ? <Text style={styles.aside}>{`, ${aside}`}</Text> : null}
      </Text>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs + 2,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    text: {
      flexShrink: 1,
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    small: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
    },
    aside: {
      fontFamily: fonts.sans,
      color: colors.onSurfaceVariant,
    },
  });
