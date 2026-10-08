import { useWindowDimensions } from 'react-native';

/**
 * Window size classes, recomputed on every rotation.
 *
 * Screens ask this hook instead of reading the width themselves, so "what
 * counts as wide" is decided once:
 *
 * - `wide`: at least 700 dp across. Tablets, and phones on their side.
 *   Content is laid out in two columns.
 * - `compactHeight`: less than 500 dp high. A phone on its side. Chrome is
 *   shrunk: the tab bar moves to the left edge, headers lose their padding.
 */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width >= 700;
  const compactHeight = height < 500;
  return {
    width,
    height,
    fontScale,
    landscape: width > height,
    wide,
    compactHeight,
    /** Tab bar on the left edge instead of the bottom. */
    sideTabs: compactHeight && width > height,
    /** Horizontal padding of screen content. */
    gutter: width < 380 ? 16 : 24,
  };
}

/**
 * How many equal columns fit into `available` dp when each needs at least
 * `minWidth`, and how wide each one is. Used for card grids, which must be
 * given explicit widths: percentage flex-basis is not resolved again after a
 * rotation, so cards kept the width of the previous orientation.
 */
export function gridColumns(available: number, minWidth: number, gap: number, maxColumns = 6) {
  if (available <= 0) return { columns: 1, itemWidth: 0 };
  const columns = Math.max(1, Math.min(maxColumns, Math.floor((available + gap) / (minWidth + gap))));
  const itemWidth = Math.floor((available - gap * (columns - 1)) / columns);
  return { columns, itemWidth };
}
