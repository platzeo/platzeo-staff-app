import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

/**
 * Width of the navigation rail on the left edge. Wide enough for the
 * longest label, "Reservierungen", under its icon.
 */
export const RAIL_WIDTH = 112;

/**
 * From this content width on, list and detail are shown side by side.
 *
 * Measured on the emulators: a Pixel Tablet is 1280 x 800 dp, so it has
 * 800 dp in portrait and 1168 dp next to the rail in landscape; both are
 * two-pane. A small tablet of 600 x 960 dp is single-pane in portrait (two
 * columns of 300 dp are narrower than the narrowest phone and cut names
 * and status words off) and two-pane in landscape (848 dp next to the
 * rail). A phone on its side (914 x 411 dp) is wide enough but too low,
 * and keeps its single-pane flow.
 */
export const TWO_PANE_MIN_WIDTH = 720;
/** A window lower than this is a phone on its side. */
export const COMPACT_HEIGHT = 500;
/** A landscape window at least this wide gets the rail (tablets). */
export const RAIL_MIN_WIDTH = 840;

/**
 * Width of the pane a component sits in, when the screen is split. Null
 * outside a pane: the component then has the whole content width.
 */
export const PaneWidthContext = createContext<{ width: number; side: 'left' | 'right' } | null>(null);

/**
 * Window size classes, recomputed on every rotation.
 *
 * Screens ask this hook instead of reading the width themselves, so "what
 * counts as wide" is decided once:
 *
 * - `wide`: at least 700 dp for this component. Content is laid out in two
 *   columns.
 * - `compactHeight`: less than 500 dp high. A phone on its side. Chrome is
 *   shrunk: headers lose their padding.
 * - `sideTabs`: navigation is a rail on the left edge instead of a bar at
 *   the bottom. A phone on its side (no height to spare) and a tablet in
 *   landscape (width to spare).
 * - `twoPane`: list and detail side by side (see TWO_PANE_MIN_WIDTH).
 */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const pane = useContext(PaneWidthContext);
  const landscape = width > height;
  const compactHeight = height < COMPACT_HEIGHT;
  const sideTabs = landscape && (compactHeight || width >= RAIL_MIN_WIDTH);
  const contentWidth = width - (sideTabs ? RAIL_WIDTH : 0);
  const twoPane = !compactHeight && contentWidth >= TWO_PANE_MIN_WIDTH;
  // What a component inside a pane has to lay itself out in.
  const available = pane ? pane.width : contentWidth;
  return {
    width,
    height,
    fontScale,
    landscape,
    /** Room for two columns of content where this component sits. */
    wide: available >= 700,
    compactHeight,
    sideTabs,
    twoPane,
    /** Width of the screen area next to the rail. */
    contentWidth,
    /** Width this component can use: its pane, or the content width. */
    available,
    /** Which pane this component sits in, if the screen is split. */
    paneSide: pane?.side ?? null,
    /** Horizontal padding of screen content. */
    gutter: available < 380 ? 16 : 24,
  };
}

/** Widths of the two panes for a content area `contentWidth` dp wide. */
export function paneWidths(contentWidth: number, split: 'list' | 'main') {
  const clamp = (v: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, v)));
  if (split === 'list') {
    // A list on the left, as wide as a phone; the detail gets the rest.
    const left = clamp(contentWidth * 0.4, 320, 420);
    return { left, right: contentWidth - left };
  }
  // The main content keeps the larger share; the detail is a column.
  const right = clamp(contentWidth * 0.38, 320, 440);
  return { left: contentWidth - right, right };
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
