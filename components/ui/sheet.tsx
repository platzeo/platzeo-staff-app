import { ReactNode, useEffect, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { X } from 'lucide-react-native';
import { ToastHost } from './toast-host';
import { useKeyboardOverlap } from '../../lib/keyboard';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 800;
// On tablets and phones in landscape the sheet is a centred column.
const MAX_WIDTH = 640;

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children?: ReactNode;
  footer?: ReactNode;
  scrollable?: boolean;
  testID?: string;
}

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  scrollable = true,
  testID = 'sheet',
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { height: windowHeight } = useWindowDimensions();
  const [rootHeight, setRootHeight] = useState(0);
  const keyboardOverlap = useKeyboardOverlap(rootHeight);
  const translateY = useSharedValue(0);
  const scrollOffset = useSharedValue(0);
  const screenH = useSharedValue(windowHeight);

  useEffect(() => {
    screenH.value = windowHeight;
  }, [windowHeight, screenH]);

  useEffect(() => {
    if (visible) translateY.value = 0;
  }, [visible, translateY]);

  const onRootLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (Math.abs(h - rootHeight) > 1) setRootHeight(h);
  };

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollOffset.value = e.contentOffset.y;
    },
  });

  const nativeScrollGesture = Gesture.Native();

  const panGesture = Gesture.Pan()
    .activeOffsetY([-1000, 10])
    .failOffsetY(-10)
    .onBegin(() => {
      'worklet';
    })
    .onUpdate((e) => {
      'worklet';
      // Only drag the sheet if the inner scroll is already at the top,
      // OR if we've already started translating (lock-in).
      if (translateY.value > 0 || scrollOffset.value <= 0) {
        translateY.value = Math.max(0, e.translationY);
      }
    })
    .onEnd((e) => {
      'worklet';
      const shouldDismiss =
        translateY.value > DISMISS_DISTANCE ||
        (e.velocityY > DISMISS_VELOCITY && translateY.value > 20);
      if (shouldDismiss) {
        translateY.value = withTiming(
          screenH.value,
          { duration: 200 },
          (finished) => {
            if (finished) runOnJS(onClose)();
          },
        );
      } else {
        translateY.value = withSpring(0, { damping: 20, stiffness: 220 });
      }
    })
    .simultaneousWithExternalGesture(nativeScrollGesture);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, translateY.value / (screenH.value * 0.6));
    return { opacity: 1 - progress };
  });

  const headerBlock =
    title || subtitle ? (
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          {title ? (
            <Text style={styles.title} accessibilityRole="header" testID={`${testID}-title`}>
              {title}
            </Text>
          ) : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Schließen"
          testID={`${testID}-close`}
          style={({ pressed }) => [
            styles.closeBtn,
            pressed && { opacity: 0.7 },
          ]}
          hitSlop={10}
        >
          <X size={20} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>
    ) : null;

  // Room the sheet may take: the window minus the status bar and whatever
  // the keyboard covers.
  const available = (rootHeight || windowHeight) - keyboardOverlap - insets.top - spacing.sm;
  const keyboardOpen = keyboardOverlap > 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={styles.root} onLayout={onRootLayout}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityLabel="Schließen"
            importantForAccessibility="no"
          />
        </Animated.View>
        <GestureDetector gesture={panGesture}>
          <Animated.View
            testID={testID}
            style={[
              styles.sheet,
              {
                maxHeight: Math.max(200, available),
                minHeight: Math.min(available, windowHeight * 0.35),
                marginBottom: keyboardOverlap,
                paddingBottom: keyboardOpen ? spacing.sm : Math.max(insets.bottom, spacing.md),
                paddingLeft: insets.left,
                paddingRight: insets.right,
              },
              sheetStyle,
            ]}
          >
            <View style={styles.handleArea}>
              <View style={styles.grabber} />
            </View>
            {headerBlock}
            {scrollable ? (
              <GestureDetector gesture={nativeScrollGesture}>
                <Animated.ScrollView
                  onScroll={scrollHandler}
                  scrollEventThrottle={16}
                  contentContainerStyle={styles.bodyPadding}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  automaticallyAdjustKeyboardInsets
                >
                  {children}
                </Animated.ScrollView>
              </GestureDetector>
            ) : (
              <View style={styles.bodyPadding}>{children}</View>
            )}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </GestureDetector>
        <ToastHost />
      </GestureHandlerRootView>
    </Modal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.scrim,
    },
    sheet: {
      width: '100%',
      maxWidth: MAX_WIDTH,
      alignSelf: 'center',
      backgroundColor: colors.surface,
      borderTopLeftRadius: borderRadius.xl,
      borderTopRightRadius: borderRadius.xl,
    },
    handleArea: {
      alignItems: 'center',
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
    },
    grabber: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.outlineVariant,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
      gap: spacing.md,
    },
    title: {
      fontFamily: fonts.displayBold,
      fontSize: fontSize.xl,
      color: colors.onSurface,
      letterSpacing: -0.3,
    },
    subtitle: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    closeBtn: {
      width: 36,
      height: 36,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bodyPadding: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    footer: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      backgroundColor: colors.surface,
      gap: spacing.sm,
    },
  });
