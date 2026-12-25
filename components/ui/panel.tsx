import { ReactNode } from 'react';
import { AccessibilityRole, StyleSheet, View, ViewStyle } from 'react-native';
import { borderRadius, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

/** A question or an answer in the middle: over the camera picture a plain sheet, on a screen without it just the text. */
export function Panel({
  children,
  style,
  accessibilityRole,
  testID,
}: {
  children: ReactNode;
  style?: ViewStyle;
  accessibilityRole?: AccessibilityRole;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={[styles.panel, style]}
      accessibilityRole={accessibilityRole}
      accessibilityLiveRegion="assertive"
      testID={testID}
    >
      {children}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    panel: {
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surface,
    },
  });
