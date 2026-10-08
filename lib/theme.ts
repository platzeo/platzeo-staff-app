// Design System: The Culinary Editorial - mirrors web/app/globals.css.
//
// Two palettes with the same token names. Components do not import a
// palette; they read the active one through `useTheme()` / `useStyles()` in
// lib/theme-context.tsx. Spacing, type and radii are the same in both
// schemes and can be imported directly.

export type Scheme = 'light' | 'dark';

export interface Palette {
  /** Filled brand surfaces: primary buttons, the hero card, selected cells. */
  primary: string;
  primaryContainer: string;
  /** Text and icons on `primary`. */
  onPrimary: string;
  onPrimaryMuted: string;
  /** A faint lighter patch on `primary` (icon wells, progress track). */
  onPrimaryFaint: string;
  /**
   * Brand colour for text, icons and outlines on a surface. In the light
   * scheme it is the same green as `primary`; in the dark scheme `primary`
   * stays dark enough for white text and `accent` is the light green that
   * is readable on dark surfaces.
   */
  accent: string;
  /** Tint behind a selected row. */
  accentContainer: string;

  surface: string;
  surfaceDim: string;
  /** Headers and the tab bar. */
  surfaceBright: string;
  /** Cards and list rows: the layer the data sits on. */
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;

  onSurface: string;
  onSurfaceVariant: string;

  inverseSurface: string;
  inverseOnSurface: string;

  outline: string;
  outlineVariant: string;

  tertiary: string;
  tertiaryContainer: string;
  onTertiary: string;

  error: string;
  errorContainer: string;
  onError: string;
  onErrorContainer: string;

  warningContainer: string;
  onWarningContainer: string;

  successContainer: string;
  onSuccessContainer: string;

  /** Status colours, readable as text and as a 4 px ribbon on a card. */
  statusConfirmed: string;
  statusPending: string;
  statusSeated: string;
  statusCancelled: string;
  statusNoShow: string;
  statusCompleted: string;

  /** Dimmed backdrop behind sheets. */
  scrim: string;
  shadow: string;

  /** "r, g, b" of the calendar heat colour; alpha carries the intensity. */
  heatRgb: string;
  /** Text on a strongly tinted calendar day. */
  onHeatStrong: string;

  /** Floor plan. */
  planCanvas: string;
  planWall: string;
  planSeat: string;
  /** Fill of a table, mixed with its status colour. */
  planTable: string;
}

export const lightColors: Palette = {
  primary: '#14422b',
  primaryContainer: '#2d5a41',
  onPrimary: '#ffffff',
  onPrimaryMuted: 'rgba(255,255,255,0.78)',
  onPrimaryFaint: 'rgba(255,255,255,0.16)',
  accent: '#14422b',
  accentContainer: 'rgba(20,66,43,0.08)',

  surface: '#f7f9fb',
  surfaceDim: '#e0e6ea',
  surfaceBright: '#ffffff',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f0f4f7',
  surfaceContainer: '#e8ecef',
  surfaceContainerHigh: '#dde3e8',
  surfaceContainerHighest: '#d1d8de',

  onSurface: '#191c1e',
  onSurfaceVariant: '#3f484f',

  inverseSurface: '#1e2528',
  inverseOnSurface: '#e8ecef',

  outline: '#667076',
  outlineVariant: '#bec8cf',

  tertiary: '#4a6572',
  tertiaryContainer: '#cde5f0',
  onTertiary: '#ffffff',

  error: '#ba1a1a',
  errorContainer: '#ffdad6',
  onError: '#ffffff',
  onErrorContainer: '#410002',

  warningContainer: '#ffecc2',
  onWarningContainer: '#3d2c00',

  successContainer: '#d3ecdc',
  onSuccessContainer: '#0b2c1b',

  statusConfirmed: '#14422b',
  statusPending: '#7c5800',
  statusSeated: '#1a5c96',
  statusCancelled: '#667076',
  statusNoShow: '#ba1a1a',
  statusCompleted: '#3f484f',

  scrim: 'rgba(0,0,0,0.45)',
  shadow: '#191c1e',

  heatRgb: '20, 66, 43',
  onHeatStrong: '#ffffff',

  planCanvas: '#e6ebee',
  planWall: '#3f484f',
  planSeat: '#aab5bc',
  planTable: '#ffffff',
};

export const darkColors: Palette = {
  primary: '#1e5a3c',
  primaryContainer: '#2a6f4b',
  onPrimary: '#ffffff',
  onPrimaryMuted: 'rgba(255,255,255,0.80)',
  onPrimaryFaint: 'rgba(255,255,255,0.16)',
  accent: '#8fd6ad',
  accentContainer: 'rgba(143,214,173,0.14)',

  surface: '#0f1416',
  surfaceDim: '#0a0e0f',
  surfaceBright: '#161c1f',
  surfaceContainerLowest: '#1a2124',
  surfaceContainerLow: '#20282c',
  surfaceContainer: '#262f33',
  surfaceContainerHigh: '#2e383d',
  surfaceContainerHighest: '#38434a',

  onSurface: '#e4e9ec',
  onSurfaceVariant: '#b7c2c8',

  inverseSurface: '#e4e9ec',
  inverseOnSurface: '#1e2528',

  outline: '#8d989e',
  outlineVariant: '#3b464c',

  tertiary: '#a9cbdb',
  tertiaryContainer: '#2b4955',
  onTertiary: '#0f2731',

  error: '#ffb4ab',
  errorContainer: '#5a1a16',
  onError: '#690005',
  onErrorContainer: '#ffdad6',

  warningContainer: '#4a3600',
  onWarningContainer: '#ffe2a0',

  successContainer: '#1d4a33',
  onSuccessContainer: '#c8efd8',

  statusConfirmed: '#8fd6ad',
  statusPending: '#f2c466',
  statusSeated: '#93c8f8',
  statusCancelled: '#8d989e',
  statusNoShow: '#ffb4ab',
  statusCompleted: '#b7c2c8',

  scrim: 'rgba(0,0,0,0.62)',
  shadow: '#000000',

  heatRgb: '143, 214, 173',
  onHeatStrong: '#0c1f15',

  planCanvas: '#141a1d',
  planWall: '#b7c2c8',
  planSeat: '#4a565d',
  planTable: '#1a2124',
};

/**
 * The camera screens draw on top of the live camera picture, which is the
 * same in both schemes, so these do not switch with the theme.
 */
export const cameraColors = {
  backdrop: '#000000',
  mask: 'rgba(0,0,0,0.6)',
  text: '#ffffff',
  textMuted: 'rgba(255,255,255,0.75)',
  frame: '#ffffff',
} as const;

export const palettes: Record<Scheme, Palette> = {
  light: lightColors,
  dark: darkColors,
};

/** `#rrggbb` plus an alpha from 0 to 1, as `rgba(…)`. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

/**
 * Background of a calendar day with `heat` from 0 (nothing) to 1 (the
 * busiest day of the month), and whether it needs the strong text colour.
 *
 * The tint jumps over the middle strengths on purpose: on a half-strength
 * green neither dark nor light text reaches a contrast of 4.5:1.
 */
export function heatColor(colors: Palette, heat: number): { background: string; strong: boolean } {
  const h = Math.max(0, Math.min(1, heat));
  const strong = h >= HEAT_STRONG_FROM;
  const alpha = strong ? HEAT_STRONG_MIN_ALPHA + (h - HEAT_STRONG_FROM) * 0.45 : 0.12 + h * 0.5;
  return { background: `rgba(${colors.heatRgb}, ${alpha.toFixed(2)})`, strong };
}

export const HEAT_STRONG_FROM = 0.6;
/** Strongest tint that still carries normal text: 0.12 + 0.6 * 0.5. */
export const HEAT_SOFT_MAX_ALPHA = 0.42;
export const HEAT_STRONG_MIN_ALPHA = 0.72;

export type ReservationStatusKey =
  | 'confirmed'
  | 'pending'
  | 'seated'
  | 'cancelled'
  | 'no_show'
  | 'completed';

/** Colour of a reservation status in the given palette. */
export function reservationStatusColor(colors: Palette, status: string): string {
  switch (status) {
    case 'confirmed':
      return colors.statusConfirmed;
    case 'pending':
      return colors.statusPending;
    case 'seated':
      return colors.statusSeated;
    case 'cancelled':
      return colors.statusCancelled;
    case 'no_show':
      return colors.statusNoShow;
    default:
      return colors.statusCompleted;
  }
}

/** Colour of a table status in the given palette. */
export function tableStatusColor(colors: Palette, status: string): string {
  switch (status) {
    case 'free':
      return colors.statusConfirmed;
    case 'reserved':
      return colors.statusPending;
    case 'occupied':
      return colors.statusSeated;
    default:
      return colors.statusNoShow;
  }
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

// Mirrors Tailwind's default scale used across the web app
export const fontSize = {
  xs: 12,   // text-xs
  sm: 14,   // text-sm
  md: 16,   // text-base
  lg: 18,   // text-lg
  xl: 20,   // text-xl
  xxl: 24,  // text-2xl
  display: 36, // text-4xl - empty / welcome states
  tiny: 11,    // smallest text in the app: tab labels, footnotes
} as const;

export const borderRadius = {
  sm: 6,   // rounded-md (web default for buttons)
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;

// Font families (loaded in app/_layout.tsx via expo-font)
export const fonts = {
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemibold: 'Inter_600SemiBold',
  sansBold: 'Inter_700Bold',
  display: 'Manrope_400Regular',
  displayMedium: 'Manrope_500Medium',
  displaySemibold: 'Manrope_600SemiBold',
  displayBold: 'Manrope_700Bold',
} as const;

/** Ambient shadow (web --shadow-ambient) in the palette's shadow colour. */
export function ambientShadow(colors: Palette) {
  return {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.06,
    shadowRadius: 32,
    elevation: 6,
  } as const;
}
