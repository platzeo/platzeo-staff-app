/**
 * Light and dark theme.
 *
 * Components never import a palette. They call `useTheme()` for colours and
 * `useStyles(makeStyles)` for a StyleSheet built from the active palette:
 *
 *   const makeStyles = (colors: Palette) => StyleSheet.create({ … });
 *   function Row() {
 *     const { colors } = useTheme();
 *     const styles = useStyles(makeStyles);
 *   }
 *
 * The scheme follows the system unless the user picked "Hell" or "Dunkel" in
 * Einstellungen. The choice is stored on the device and applied to the
 * native side too (`Appearance.setColorScheme`), so system dialogs match.
 */
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Appearance } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { brandTokens } from './brand';
import { loadPreferences, usePreferences } from './preferences';
import { palettes, type Palette, type Scheme } from './theme';

export type ThemePreference = 'system' | 'light' | 'dark';

const PREFERENCE_KEY = 'staff_theme_preference';
// The restaurant's colour, kept so a cold start is in the right colour
// before the server has answered.
const BRAND_KEY = 'staff_brand_color';

interface ThemeContextValue {
  /** The palette in use right now. */
  colors: Palette;
  scheme: Scheme;
  /** What the user chose in Einstellungen. */
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
  /** The restaurant's colour as the server sent it, `#rrggbb` or null. */
  brandColor: string | null;
  /** Called with the restaurant's colour after login, with null after logout. */
  setBrandColor: (hex: string | null) => void;
  /** False until the stored preference has been read. */
  ready: boolean;
}

function readSystemScheme(): Scheme {
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}

const ThemeContext = createContext<ThemeContextValue>({
  colors: palettes.light,
  scheme: 'light',
  preference: 'system',
  setPreference: () => {},
  brandColor: null,
  setBrandColor: () => {},
  ready: true,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  // What the system asks for. Read once before any override is applied;
  // after that only change events tell us (see applyNative).
  const [systemScheme, setSystemScheme] = useState<Scheme>(readSystemScheme);
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);
  const [brandColor, setBrandState] = useState<string | null>(null);
  const preferenceRef = useRef<ThemePreference>('system');
  const { accent } = usePreferences();

  // Pins the native night mode, or hands it back to the system. While a
  // scheme is pinned the change events report the pinned scheme; handing
  // back fires an event with the system's scheme when the two differ, and
  // when they do not differ the last value is still right.
  const applyNative = useCallback((pref: ThemePreference) => {
    try {
      Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
    } catch {
      // Not available (web, tests): the JS palette still switches.
    }
  }, []);

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      if (colorScheme === 'dark' || colorScheme === 'light') setSystemScheme(colorScheme);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      SecureStore.getItemAsync(PREFERENCE_KEY).catch(() => null),
      SecureStore.getItemAsync(BRAND_KEY).catch(() => null),
      loadPreferences(),
    ])
      .then(([stored, brand]) => {
        if (cancelled) return;
        if (stored === 'light' || stored === 'dark') {
          preferenceRef.current = stored;
          setPreferenceState(stored);
          applyNative(stored);
        }
        if (brand) setBrandState(brand);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [applyNative]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      if (preferenceRef.current === next) return;
      preferenceRef.current = next;
      setPreferenceState(next);
      applyNative(next);
      const write =
        next === 'system'
          ? SecureStore.deleteItemAsync(PREFERENCE_KEY)
          : SecureStore.setItemAsync(PREFERENCE_KEY, next);
      write.catch(() => {});
    },
    [applyNative],
  );

  const setBrandColor = useCallback((hex: string | null) => {
    const next = hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : null;
    setBrandState((prev) => {
      if (prev === next) return prev;
      const write = next ? SecureStore.setItemAsync(BRAND_KEY, next) : SecureStore.deleteItemAsync(BRAND_KEY);
      write.catch(() => {});
      return next;
    });
  }, []);

  const scheme: Scheme = preference === 'system' ? systemScheme : preference;

  // One palette object per scheme and colour: `useStyles` keys its cache on
  // the object, so it must not be rebuilt on every render.
  const colors = useMemo<Palette>(() => {
    const base = palettes[scheme];
    const brand = accent === 'restaurant' ? brandTokens(brandColor, scheme) : null;
    return brand ? { ...base, ...brand } : base;
  }, [scheme, brandColor, accent]);

  const value = useMemo<ThemeContextValue>(
    () => ({ colors, scheme, preference, setPreference, brandColor, setBrandColor, ready }),
    [colors, scheme, preference, setPreference, brandColor, setBrandColor, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

// One StyleSheet per factory and palette, shared by every component
// instance, so a list of 200 rows does not build 200 sheets.
const styleCache = new WeakMap<object, Map<Palette, unknown>>();

export function useStyles<T>(factory: (colors: Palette) => T): T {
  const { colors } = useTheme();
  let perPalette = styleCache.get(factory);
  if (!perPalette) {
    perPalette = new Map();
    styleCache.set(factory, perPalette);
  }
  let styles = perPalette.get(colors) as T | undefined;
  if (!styles) {
    styles = factory(colors);
    perPalette.set(colors, styles);
  }
  return styles;
}
