import { AccessibilityInfo, useColorScheme } from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { readSecure, StorageKeys, writeSecure } from '../lib/storage';
import { setWindowBackground } from '../lib/systemUi';
import {
  DEFAULT_ACCENT,
  isAccentId,
  paletteFor,
  type AccentId,
  type Palette,
  type ResolvedTheme,
  type ThemeMode,
} from './tokens';

interface ThemeContextValue {
  mode: ThemeMode;
  theme: ResolvedTheme;
  colors: Palette;
  setMode: (mode: ThemeMode) => void;
  /** The user's accent choice, saved on this phone. */
  accent: AccentId;
  setAccent: (accent: AccentId) => void;
  /** True when the phone asks for reduced motion; every animation obeys it. */
  reduceMotion: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [accent, setAccentState] = useState<AccentId>(DEFAULT_ACCENT);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([readSecure(StorageKeys.theme), readSecure(StorageKeys.accent)]).then(
      ([storedMode, storedAccent]) => {
        if (!active) return;
        if (isThemeMode(storedMode)) setModeState(storedMode);
        if (isAccentId(storedAccent)) setAccentState(storedAccent);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void writeSecure(StorageKeys.theme, next);
  }, []);

  const setAccent = useCallback((next: AccentId) => {
    setAccentState(next);
    void writeSecure(StorageKeys.accent, next);
  }, []);

  const theme: ResolvedTheme = mode === 'system' ? (scheme === 'dark' ? 'dark' : 'light') : mode;
  const colors = useMemo(() => paletteFor(theme, accent), [theme, accent]);

  // The native window follows the theme too, so a screen that slides away
  // reveals the same colour in both appearances. No-op until expo-system-ui is
  // in the binary; app.json's launch colour covers that case.
  useEffect(() => {
    void setWindowBackground(colors.background);
  }, [colors.background]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      theme,
      colors,
      setMode,
      accent,
      setAccent,
      reduceMotion,
    }),
    [mode, theme, colors, setMode, setAccent, reduceMotion],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return context;
}
