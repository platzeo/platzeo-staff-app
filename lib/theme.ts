// Design System: The Culinary Editorial - mirrors web/app/globals.css
export const colors = {
  primary: '#14422b',
  primaryContainer: '#2d5a41',
  primaryHover: '#0f3321',
  onPrimary: '#ffffff',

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
  inverseContainer: '#2c3135',
  inverseOnSurface: '#e8ecef',
  inverseOnSurfaceMuted: '#8c9196',

  outline: '#6f797f',
  outlineVariant: '#bec8cf',

  tertiary: '#4a6572',
  tertiaryContainer: '#cde5f0',
  onTertiary: '#ffffff',

  error: '#ba1a1a',
  errorContainer: '#ffdad6',
  onError: '#ffffff',
  onErrorContainer: '#410002',

  statusConfirmed: '#14422b',
  statusPending: '#7c5800',
  statusSeated: '#1a5c96',
  statusCancelled: '#6f797f',
  statusNoShow: '#ba1a1a',
  statusCompleted: '#3f484f',
} as const;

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
  tiny: 10,    // text-[10px] - metadata used in sidebar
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

// Ambient shadow (web --shadow-ambient)
export const shadow = {
  ambient: {
    shadowColor: '#191c1e',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.06,
    shadowRadius: 32,
    elevation: 6,
  },
} as const;
