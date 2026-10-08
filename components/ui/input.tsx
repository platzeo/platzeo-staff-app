import { forwardRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { fonts, fontSize, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  containerStyle?: ViewStyle;
}

// Minimalist underline input - mirrors web .input-underline
export const Input = forwardRef<TextInput, InputProps>(
  ({ label, error, containerStyle, style, onFocus, onBlur, ...props }, ref) => {
    const { colors } = useTheme();
    const styles = useStyles(makeStyles);
    const [focused, setFocused] = useState(false);
    return (
      <View style={[styles.wrap, containerStyle]}>
        {label && <Text style={styles.label}>{label}</Text>}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.outline}
          selectionColor={colors.accent}
          accessibilityLabel={label}
          style={[
            styles.input,
            focused ? styles.inputFocused : null,
            error ? styles.inputError : null,
            style,
          ]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {error && <Text style={styles.errorText}>{error}</Text>}
      </View>
    );
  },
);
Input.displayName = 'Input';

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: {
      gap: 4,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    input: {
      minHeight: 44,
      paddingVertical: 8,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outline,
      backgroundColor: 'transparent',
    },
    inputFocused: {
      borderBottomWidth: 1.5,
      borderBottomColor: colors.accent,
    },
    inputError: {
      borderBottomWidth: 1.5,
      borderBottomColor: colors.error,
    },
    errorText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.error,
      marginTop: 2,
    },
  });
