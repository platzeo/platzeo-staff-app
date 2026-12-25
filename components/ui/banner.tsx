import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LucideIcon } from 'lucide-react-native';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

/** A line above every screen about the whole app: no connection, an archived restaurant, a session that ends. */
export function Banner({
  icon: Icon,
  tone = 'pending',
  title,
  hint,
  hintTestID,
  action,
  topInset = true,
  testID,
}: {
  icon: LucideIcon;
  tone?: 'pending' | 'error';
  title: string;
  hint?: string;
  hintTestID?: string;
  action?: ReactNode;
  /** False below another banner, which has the status bar already. */
  topInset?: boolean;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.banner, { paddingTop: (topInset ? insets.top : 0) + spacing.sm }]}
      accessibilityRole="alert"
      testID={testID}
    >
      <Icon size={20} color={tone === 'error' ? colors.error : colors.statusPending} />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {hint ? (
          <Text style={styles.hint} testID={hintTestID}>
            {hint}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
      backgroundColor: colors.surfaceContainer,
    },
    texts: {
      flex: 1,
      gap: 1,
    },
    title: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurface,
    },
    hint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 17,
      color: colors.onSurface,
    },
  });
