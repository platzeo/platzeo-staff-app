import { Pressable, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react-native';
import { toast, useToast } from '../../lib/toast';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

/**
 * Draws the current toast at the top of the window it is mounted in. Tap to
 * dismiss. Mount one per window: the root layout has one, every Sheet has
 * one of its own.
 */
export function ToastHost() {
  const message = useToast();
  const insets = useSafeAreaInsets();
  // Below a banner the inset is 0, and a sheet lies above the banner: the
  // message would cover the clock.
  const top = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0);
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);

  if (!message) return null;

  const tone =
    message.tone === 'error'
      ? { bg: colors.errorContainer, fg: colors.onErrorContainer, Icon: AlertCircle }
      : message.tone === 'success'
        ? { bg: colors.successContainer, fg: colors.onSuccessContainer, Icon: CheckCircle2 }
        : { bg: colors.inverseSurface, fg: colors.inverseOnSurface, Icon: Info };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: top + spacing.sm }]}>
      <Pressable
        onPress={toast.dismiss}
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        testID={`toast-${message.tone}`}
        style={[styles.toast, { backgroundColor: tone.bg, shadowColor: colors.shadow }]}
      >
        <tone.Icon size={18} color={tone.fg} />
        <Text style={[styles.text, { color: tone.fg }]}>{message.text}</Text>
        {message.action ? (
          <Pressable
            onPress={() => {
              const run = message.action?.onPress;
              toast.dismiss();
              run?.();
            }}
            accessibilityRole="button"
            accessibilityLabel={message.action.label}
            testID="toast-action"
            hitSlop={10}
            style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
          >
            <Text style={[styles.actionText, { color: tone.fg }]}>{message.action.label}</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      alignItems: 'center',
      paddingHorizontal: spacing.md,
      zIndex: 1000,
      elevation: 1000,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      maxWidth: 520,
      width: '100%',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 4,
      borderRadius: borderRadius.md,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.12,
      shadowRadius: 20,
      elevation: 6,
    },
    text: {
      flex: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      lineHeight: 20,
    },
    action: {
      minHeight: 32,
      justifyContent: 'center',
      paddingLeft: spacing.sm,
    },
    actionText: {
      fontFamily: fonts.sansBold,
      fontSize: fontSize.sm,
      textDecorationLine: 'underline',
    },
  });
