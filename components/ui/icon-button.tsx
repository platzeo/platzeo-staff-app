import { Pressable, StyleSheet, ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { borderRadius, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface IconButtonProps {
  icon: LucideIcon;
  /** Spoken name; icon buttons have no visible text. Required. */
  label: string;
  testID: string;
  onPress: () => void;
  tone?: 'neutral' | 'primary' | 'plain';
  disabled?: boolean;
  selected?: boolean;
  style?: ViewStyle;
}

/** A 44 dp round button that shows only an icon. */
export function IconButton({
  icon: Icon,
  label,
  testID,
  onPress,
  tone = 'neutral',
  disabled,
  selected,
  style,
}: IconButtonProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const iconColor =
    tone === 'primary' ? colors.onPrimary : selected ? colors.accent : colors.onSurface;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => [
        styles.base,
        tone === 'neutral' && styles.neutral,
        tone === 'primary' && styles.primary,
        selected && styles.selected,
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      <Icon size={20} color={iconColor} />
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    base: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    neutral: {
      backgroundColor: colors.surfaceContainerLow,
    },
    primary: {
      backgroundColor: colors.primary,
    },
    selected: {
      backgroundColor: colors.accentContainer,
    },
  });
