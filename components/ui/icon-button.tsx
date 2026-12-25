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
  /** `floating`: over a picture or the floor plan. */
  tone?: 'plain' | 'primary' | 'floating';
  disabled?: boolean;
  selected?: boolean;
  style?: ViewStyle;
}

/** Pulls a plain icon button out by its padding, so the icon stands on the line of the text. */
export const ICON_EDGE = -12;

/** A 44 dp button that shows only an icon. */
export function IconButton({
  icon: Icon,
  label,
  testID,
  onPress,
  tone = 'plain',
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
        tone === 'primary' && styles.primary,
        tone === 'floating' && styles.floating,
        selected && styles.selected,
        disabled && { opacity: 0.4 },
        style,
        pressed && { opacity: 0.6 },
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
    primary: {
      backgroundColor: colors.primary,
    },
    floating: {
      backgroundColor: colors.surface,
    },
    selected: {
      backgroundColor: colors.accentContainer,
    },
  });
