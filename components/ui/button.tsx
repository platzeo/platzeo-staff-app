import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { borderRadius, fonts, fontSize, type Palette } from '../../lib/theme';
import { useTheme } from '../../lib/theme-context';

type Variant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'destructive';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps {
  onPress?: () => void;
  children?: ReactNode;
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
  style?: ViewStyle;
  testID?: string;
  /** Spoken name. Defaults to the button text. */
  accessibilityLabel?: string;
}

// Minimum heights: a larger system font makes the button taller instead of
// cutting the label off.
const SIZE = {
  sm: { height: 36, px: 12, fs: fontSize.sm, gap: 6 },
  md: { height: 44, px: 20, fs: fontSize.sm, gap: 8 },
  lg: { height: 50, px: 28, fs: fontSize.md, gap: 10 },
} as const;

export function Button({
  onPress,
  children,
  variant = 'primary',
  size = 'md',
  disabled,
  loading,
  leftIcon,
  rightIcon,
  fullWidth,
  style,
  testID,
  accessibilityLabel,
}: ButtonProps) {
  const { colors } = useTheme();
  const s = SIZE[size];
  const txtColor = textColor(colors, variant);

  const textStyle: TextStyle = {
    fontFamily: fonts.sansMedium,
    fontSize: s.fs,
    color: txtColor,
    textAlign: 'center',
    flexShrink: 1,
  };

  const content = (
    <View style={[styles.inner, { gap: s.gap }]}>
      {loading ? (
        <ActivityIndicator color={txtColor} size="small" />
      ) : (
        <>
          {leftIcon}
          {typeof children === 'string' ? (
            <Text style={textStyle} maxFontSizeMultiplier={1.4}>
              {children}
            </Text>
          ) : (
            children
          )}
          {rightIcon}
        </>
      )}
    </View>
  );

  const base: ViewStyle = {
    minHeight: s.height,
    paddingHorizontal: s.px,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: fullWidth ? 'stretch' : 'flex-start',
    overflow: 'hidden',
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (typeof children === 'string' ? children : undefined)}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      testID={testID}
      style={({ pressed }) => [
        base,
        { backgroundColor: backgroundFor(colors, variant) },
        { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {variant === 'primary' && (
        <LinearGradient
          colors={[colors.primary, colors.primaryContainer]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {content}
    </Pressable>
  );
}

function backgroundFor(colors: Palette, variant: Variant): string {
  switch (variant) {
    case 'secondary':
      return colors.surfaceContainerHigh;
    case 'destructive':
      return colors.errorContainer;
    case 'primary':
      return colors.primary;
    default:
      return 'transparent';
  }
}

function textColor(colors: Palette, variant: Variant): string {
  switch (variant) {
    case 'secondary':
      return colors.onSurface;
    case 'tertiary':
      return colors.accent;
    case 'ghost':
      return colors.onSurfaceVariant;
    case 'destructive':
      return colors.onErrorContainer;
    default:
      return colors.onPrimary;
  }
}

const styles = StyleSheet.create({
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
