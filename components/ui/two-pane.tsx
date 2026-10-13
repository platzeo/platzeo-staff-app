import { createContext, ReactNode, useContext, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { PaneWidthContext, paneWidths, useLayout, useViewWidth } from '../../lib/layout';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

/**
 * True for everything rendered inside the right-hand pane. A `Sheet` in
 * there draws itself into the pane instead of opening as a bottom sheet.
 */
const InPaneContext = createContext(false);

export function useInPane(): boolean {
  return useContext(InPaneContext);
}

interface TwoPaneProps {
  /** The list, or the main content of the screen. */
  children: ReactNode;
  /**
   * The sheets that show what was picked. On a phone they open as bottom
   * sheets; on a tablet they fill the right-hand pane. Several may be open:
   * the last one in the tree is on top.
   */
  detail: ReactNode;
  /** What the right-hand pane says while nothing is picked. */
  placeholder: { icon?: LucideIcon; title: string; hint?: string };
  /**
   * `list`: a list as wide as a phone on the left, the detail gets the rest.
   * `main`: the main content keeps the larger share, the detail is a column.
   */
  split?: 'list' | 'main';
}

/**
 * List and detail side by side where the window allows it (`twoPane` in
 * lib/layout.ts), otherwise the list alone with the detail as a sheet.
 *
 * The tree has the same shape in both modes, so turning a small tablet
 * between a single-pane portrait and a two-pane landscape keeps the state
 * of whatever is open.
 */
export function TwoPane({ children, detail, placeholder, split = 'list' }: TwoPaneProps) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { twoPane, contentWidth } = useLayout();
  // The row is measured: what is really left next to the rail and inside
  // display cutouts decides the pane widths, not an assumption about them.
  // It is read before the frame is drawn: measured afterwards, the panes of
  // the first frames after a turn kept the split of the old orientation
  // (S3CT-01).
  const { ref: rowRef, width: measured, onLayout } = useViewWidth();
  const widths = paneWidths(measured || contentWidth, split);
  const left = useMemo(() => ({ width: widths.left, side: 'left' as const }), [widths.left]);
  const right = useMemo(() => ({ width: widths.right, side: 'right' as const }), [widths.right]);
  const Icon = placeholder.icon;

  return (
    <View ref={rowRef} style={styles.row} onLayout={onLayout}>
      <View style={twoPane ? { width: widths.left } : styles.single} testID="list-pane">
        <PaneWidthContext.Provider value={twoPane ? left : null}>{children}</PaneWidthContext.Provider>
      </View>
      <View
        style={twoPane ? [styles.pane, { width: widths.right }] : styles.collapsed}
        testID={twoPane ? 'detail-pane' : undefined}
      >
        {twoPane ? (
          <View style={styles.placeholder} testID="pane-placeholder">
            {Icon ? <Icon size={32} color={colors.outline} /> : null}
            <Text style={styles.placeholderTitle}>{placeholder.title}</Text>
            {placeholder.hint ? <Text style={styles.placeholderHint}>{placeholder.hint}</Text> : null}
          </View>
        ) : null}
        <PaneWidthContext.Provider value={twoPane ? right : null}>
          <InPaneContext.Provider value={twoPane}>{detail}</InPaneContext.Provider>
        </PaneWidthContext.Provider>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: {
      flex: 1,
      flexDirection: 'row',
    },
    single: {
      flex: 1,
    },
    // Single-pane: the sheets are windows of their own and need no room.
    collapsed: {
      width: 0,
    },
    pane: {
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: colors.outlineVariant,
      backgroundColor: colors.surface,
    },
    placeholder: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      padding: spacing.xl,
    },
    placeholderTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
      textAlign: 'center',
    },
    placeholderHint: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      maxWidth: 320,
    },
  });
