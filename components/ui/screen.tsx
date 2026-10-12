import { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '../../lib/layout';
import { spacing } from '../../lib/theme';
import { useTheme } from '../../lib/theme-context';
import { FontScaleRemount } from './font-scale-remount';

/** Left and right padding of screen content: gutter plus display cutouts. */
export function useContentInsets() {
  const insets = useSafeAreaInsets();
  const { gutter, sideTabs, paneSide } = useLayout();
  // Only the pane that touches a screen edge has to keep clear of a cutout.
  return {
    paddingLeft: gutter + (sideTabs || paneSide === 'right' ? 0 : insets.left),
    paddingRight: gutter + (paneSide === 'left' ? 0 : insets.right),
  };
}

/** Full-height screen body on the surface colour. */
export function Screen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]}>
      <FontScaleRemount>{children}</FontScaleRemount>
    </View>
  );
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
  const insets = useSafeAreaInsets();
  const { sideTabs } = useLayout();
  // With the rail there is no tab bar below the list, so the list itself
  // keeps its last rows clear of the system's bar at the bottom.
  const bottom = sideTabs ? { paddingBottom: spacing.xxl + insets.bottom } : null;
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, sides, bottom, contentStyle]}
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
