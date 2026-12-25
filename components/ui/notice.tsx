import { StyleSheet, Text, View } from 'react-native';
import { TriangleAlert } from 'lucide-react-native';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

/**
 * What somebody has to read before they go on. With a `title` something went
 * another way than they wanted: large and in the colour of an error.
 */
export function Notice({ title, lines, testID }: { title?: string; lines: readonly string[]; testID?: string }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.notice} accessibilityRole="alert" accessibilityLiveRegion="assertive" testID={testID}>
      <TriangleAlert size={title ? 24 : 18} color={title ? colors.error : colors.statusPending} style={styles.icon} />
      <View style={styles.texts}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        {lines.map((line) => (
          <Text key={line} style={styles.text}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm + 4,
    },
    icon: {
      marginTop: 1,
    },
    texts: {
      flex: 1,
      gap: spacing.xs,
    },
    title: {
      fontFamily: fonts.displayBold,
      fontSize: fontSize.lg,
      lineHeight: 25,
      color: colors.error,
    },
    text: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurface,
    },
  });
