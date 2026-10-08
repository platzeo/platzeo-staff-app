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
import { palettes, type Palette, type Scheme } from './theme';

export type ThemePreference = 'system' | 'light' | 'dark';

const PREFERENCE_KEY = 'staff_theme_preference';

interface ThemeContextValue {
  /** The palette in use right now. */
  colors: Palette;
  scheme: Scheme;
  /** What the user chose in Einstellungen. */
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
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
  ready: true,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  // What the system asks for. Read once before any override is applied;
  // after that only change events tell us (see applyNative).
  const [systemScheme, setSystemScheme] = useState<Scheme>(readSystemScheme);
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);
  const preferenceRef = useRef<ThemePreference>('system');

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
    SecureStore.getItemAsync(PREFERENCE_KEY)
      .then((stored) => {
        if (cancelled) return;
        if (stored === 'light' || stored === 'dark') {
          preferenceRef.current = stored;
          setPreferenceState(stored);
          applyNative(stored);
        }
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

  const scheme: Scheme = preference === 'system' ? systemScheme : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({ colors: palettes[scheme], scheme, preference, setPreference, ready }),
    [scheme, preference, setPreference, ready],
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
