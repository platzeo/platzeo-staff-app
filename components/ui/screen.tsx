import { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '../../lib/layout';
import { spacing } from '../../lib/theme';
import { useTheme } from '../../lib/theme-context';

/** Left and right padding of screen content: gutter plus display cutouts. */
export function useContentInsets() {
  const insets = useSafeAreaInsets();
  const { gutter, sideTabs } = useLayout();
  return {
    paddingLeft: gutter + (sideTabs ? 0 : insets.left),
    paddingRight: gutter + insets.right,
  };
}

/** Full-height screen body on the surface colour. */
export function Screen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.root, { backgroundColor: colors.surface }]}>{children}</View>;
}

interface ScreenScrollProps {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  testID?: string;
}

/** The scrolling part of a screen, with pull-to-refresh in theme colours. */
export function ScreenScroll({ children, refreshing, onRefresh, contentStyle, testID }: ScreenScrollProps) {
  const { colors } = useTheme();
  const sides = useContentInsets();
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, sides, contentStyle]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      testID={testID}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surfaceContainerLowest}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
});
