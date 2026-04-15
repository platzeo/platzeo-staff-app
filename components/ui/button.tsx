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
import { borderRadius, colors, fonts, fontSize } from '../../lib/theme';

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
}

const SIZE = {
  sm: { height: 32, px: 12, fs: fontSize.sm, gap: 6 },
  md: { height: 40, px: 20, fs: fontSize.sm, gap: 8 },
  lg: { height: 48, px: 28, fs: fontSize.md, gap: 10 },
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
}: ButtonProps) {
  const s = SIZE[size];
  const txtColor = textColor(variant);

  const textStyle: TextStyle = {
    fontFamily: fonts.sansMedium,
    fontSize: s.fs,
    color: txtColor,
  };

  const content = (
    <View style={[styles.inner, { gap: s.gap }]}>
      {loading ? (
        <ActivityIndicator color={txtColor} size="small" />
      ) : (
        <>
          {leftIcon}
          {typeof children === 'string' ? <Text style={textStyle}>{children}</Text> : children}
          {rightIcon}
        </>
      )}
    </View>
  );

  const base: ViewStyle = {
    height: s.height,
    paddingHorizontal: s.px,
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
      style={({ pressed }) => [
        base,
        backgroundFor(variant),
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

function backgroundFor(variant: Variant): ViewStyle {
  switch (variant) {
    case 'secondary':
      return { backgroundColor: colors.surfaceContainerHigh };
    case 'destructive':
      return { backgroundColor: colors.errorContainer };
    case 'primary':
      return { backgroundColor: colors.primary };
    default:
      return { backgroundColor: 'transparent' };
  }
}

function textColor(variant: Variant): string {
  switch (variant) {
    case 'secondary':
      return colors.onSurface;
    case 'tertiary':
      return colors.primary;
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
