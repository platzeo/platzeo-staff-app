import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useIsFocused } from 'expo-router';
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
import { ArrowLeft, X } from 'lucide-react-native';
import { ToastHost } from './toast-host';
import { useInPane } from './two-pane';
import { paneSheetOpened } from '../../lib/back';
import { useKeyboardOverlap } from '../../lib/keyboard';
import { COMPACT_HEIGHT, useLayout } from '../../lib/layout';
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
  /**
   * In the right-hand pane of a tablet: this sheet lies on top of another
   * one (a reservation on top of a day's list), so closing it goes back
   * and the button is an arrow instead of a cross.
   */
  stacked?: boolean;
  /**
   * In the right-hand pane: this content is always there (a settings
   * section, the account summary), so it has no close button and Android
   * Back leaves the screen instead of emptying the pane.
   */
  persistent?: boolean;
}

/**
 * A bottom sheet on a phone. Inside the right-hand pane of a two-pane
 * screen (see TwoPane) the same component fills that pane instead: same
 * title, body, footer and test ids, no backdrop and no drag handle.
 */
export function Sheet(props: SheetProps) {
  const inPane = useInPane();
  return inPane ? <PaneSheet {...props} /> : <ModalSheet {...props} />;
}

/** Below this height (dp) a pane scrolls its buttons with the content. */
const SHORT_PANE = 560;

function PaneSheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  scrollable = true,
  testID = 'sheet',
  stacked,
  persistent,
}: SheetProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { sideTabs } = useLayout();
  const focused = useIsFocused();
  const rootRef = useRef<View>(null);
  // Bottom edge of the pane in window coordinates: the keyboard covers
  // whatever lies below its top edge.
  const [bottomY, setBottomY] = useState(0);
  const keyboardOverlap = useKeyboardOverlap(bottomY);
  // A short pane (a small tablet on its side) scrolls its buttons with the
  // content, as a phone on its side does: fixed, three buttons left four
  // lines of a reservation (S2VT-09).
  const [paneHeight, setPaneHeight] = useState(0);
  const footerScrolls = scrollable && !!footer && paneHeight > 0 && paneHeight < SHORT_PANE;

  // Android Back closes what is open in the pane before it leaves the
  // screen, like it closes a sheet on a phone.
  useEffect(() => {
    if (!visible || !focused || persistent) return;
    const closed = paneSheetOpened();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      sub.remove();
      closed();
    };
  }, [visible, focused, persistent, onClose]);

  if (!visible) return null;

  const CloseIcon = stacked ? ArrowLeft : X;

  return (
    <View
      ref={rootRef}
      style={[styles.paneRoot, { paddingBottom: keyboardOverlap > 0 ? keyboardOverlap : 0 }]}
      testID={testID}
      onLayout={() => {
        // The pane fills its container, so its size does not depend on the
        // padding added for the keyboard below.
        // `measure`, not `measureInWindow`: on Android the latter leaves out
        // the status bar, while the keyboard's top edge is counted from the
        // top of the screen. The pane then ended 24 dp under the keyboard
        // and the lower third of its button was covered.
        rootRef.current?.measure((_x, _y, _w, h, _pageX, pageY) => {
          const next = Math.round(pageY + h);
          if (Math.abs(next - bottomY) > 1) setBottomY(next);
          // The pane's own height; the keyboard's padding does not change it.
          if (Math.abs(Math.round(h) - paneHeight) > 1) setPaneHeight(Math.round(h));
        });
      }}
    >
      <View style={[styles.header, styles.paneHeader, stacked && styles.paneHeaderStacked]}>
        {stacked ? (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Zurück"
            testID={`${testID}-close`}
            style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.7 }]}
            hitSlop={10}
          >
            <CloseIcon size={20} color={colors.onSurfaceVariant} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          {title ? (
            <Text style={styles.title} accessibilityRole="header" testID={`${testID}-title`}>
              {title}
            </Text>
          ) : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {stacked || persistent ? null : (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Schließen"
            testID={`${testID}-close`}
            style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.7 }]}
            hitSlop={10}
          >
            <CloseIcon size={20} color={colors.onSurfaceVariant} />
          </Pressable>
        )}
      </View>
      {scrollable ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.bodyPadding,
            // With the rail on the left the pane reaches the bottom edge of
            // the screen, under the system's bar. When nothing fixed stands
            // below the scroll, its end has to clear that bar, or the last
            // button lies under it and cannot be tapped (S2VT-09).
            sideTabs && keyboardOverlap === 0 && (!footer || footerScrolls)
              ? { paddingBottom: spacing.lg + insets.bottom }
              : null,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          testID={`${testID}-scroll`}
        >
          {children}
          {footerScrolls ? <View style={styles.footerInline}>{footer}</View> : null}
        </ScrollView>
      ) : (
        <View style={[styles.bodyPadding, { flex: 1 }]}>{children}</View>
      )}
      {footer && !footerScrolls ? (
        <View
          style={[
            styles.footer,
            {
              // Below the pane is the tab bar (portrait) or the edge of the
              // screen with the system's bar (landscape, rail on the left).
              paddingBottom:
                keyboardOverlap > 0 ? spacing.sm : sideTabs ? Math.max(insets.bottom, spacing.md) : spacing.md,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

function ModalSheet({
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
  // A bottom sheet is a window above everything, and the tab navigator keeps
  // every visited screen mounted. A small tablet that is turned from two
  // panes to one makes a sheet out of whatever was left open in the pane of
  // another tab: a table's sheet lay over Gäste. So a sheet only shows while
  // its own screen is in front; it is there again when one returns to it.
  const focused = useIsFocused();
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
  // A phone on its side has about 400 dp of height. Three buttons fixed at
  // the bottom left one line of content, so there they scroll with it.
  const footerScrolls = scrollable && windowHeight < COMPACT_HEIGHT && !!footer;

  return (
    <Modal
      visible={visible && focused}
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
                  {footerScrolls ? <View style={styles.footerInline}>{footer}</View> : null}
                </Animated.ScrollView>
              </GestureDetector>
            ) : (
              <View style={styles.bodyPadding}>{children}</View>
            )}
            {footer && !footerScrolls ? <View style={styles.footer}>{footer}</View> : null}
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
    footerInline: {
      gap: spacing.sm,
      paddingTop: spacing.sm,
    },
    // The same sheet, filling the right-hand pane of a two-pane screen.
    paneRoot: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.surface,
    },
    paneHeader: {
      paddingTop: spacing.md,
      alignItems: 'center',
    },
    paneHeaderStacked: {
      gap: spacing.sm + 4,
    },
  });
