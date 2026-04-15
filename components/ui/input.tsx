import { forwardRef } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { colors, fonts, fontSize } from '../../lib/theme';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  containerStyle?: ViewStyle;
}

// Minimalist underline input — mirrors web .input-underline
export const Input = forwardRef<TextInput, InputProps>(
  ({ label, error, containerStyle, style, onFocus, onBlur, ...props }, ref) => {
    return (
      <View style={[styles.wrap, containerStyle]}>
        {label && (
          <Text style={styles.label}>{label}</Text>
        )}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.outline}
          style={[
            styles.input,
            error ? styles.inputError : null,
            style,
          ]}
          onFocus={(e) => {
            onFocus?.(e);
          }}
          onBlur={(e) => {
            onBlur?.(e);
          }}
          {...props}
        />
        {error && <Text style={styles.errorText}>{error}</Text>}
      </View>
    );
  }
);
Input.displayName = 'Input';

const styles = StyleSheet.create({
  wrap: {
    gap: 4,
  },
  label: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.6, // 0.05em @ 12px ≈ 0.6px
  },
  input: {
    paddingVertical: 8,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.outline,
    backgroundColor: 'transparent',
  },
  inputError: {
    borderBottomColor: colors.error,
    backgroundColor: 'rgba(255,218,214,0.2)',
    paddingHorizontal: 8,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.error,
    marginTop: 2,
  },
});
