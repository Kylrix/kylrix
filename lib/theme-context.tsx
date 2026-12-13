'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  currentThemeTokens,
  normalizeThemeMode,
  resolveThemeMode,
  setResolvedTheme,
  tokensFor,
  type ResolvedTheme,
  type ThemeMode,
  type ThemeTokens,
} from './theme/tokens';

export type { ResolvedTheme, ThemeMode, ThemeTokens };

const STORAGE_KEY = 'kylrix_theme_pref';
const LEGACY_STORAGE_KEY = 'kylrix-theme-mode';

export interface ThemeContextType {
  /** The user's preference, including `system`. */
  theme: ThemeMode;
  /** The concrete mode currently painted. */
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemeMode) => Promise<void>;
  isDark: boolean;
  colors: {
    primary: string;
    secondary: string;
    foreground: string;
    background: string;
  };
  tokens: ThemeTokens;
  isLoading: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function readStoredMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return normalizeThemeMode(stored);
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) return normalizeThemeMode(legacy);
  } catch {}
  return 'system';
}

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

function applyDocumentTheme(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  setResolvedTheme(theme);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Deterministic first render on server and client; the mount effect below
  // promotes the stored/OS preference and repaints through `applyDocumentTheme`.
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [systemPrefersDark, setSystemPrefersDark] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  const resolvedTheme = resolveThemeMode(theme, systemPrefersDark);

  // First paint + migration of the legacy key used by the retired theme context.
  useEffect(() => {
    try {
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        if (!localStorage.getItem(STORAGE_KEY)) {
          localStorage.setItem(STORAGE_KEY, normalizeThemeMode(legacy));
        }
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    } catch {}
    const storedMode = readStoredMode();
    const prefersDark = readSystemPrefersDark();
    setThemeState(storedMode);
    setSystemPrefersDark(prefersDark);
    applyDocumentTheme(resolveThemeMode(storedMode, prefersDark));
    setIsLoading(false);
  }, []);

  // Follow the OS live while `system` is selected.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    applyDocumentTheme(resolvedTheme);
  }, [resolvedTheme]);

  const setTheme = useCallback(async (nextTheme: ThemeMode) => {
    const normalized = normalizeThemeMode(nextTheme);
    setThemeState(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch (error: unknown) {
      console.error('Failed to persist theme preference:', error);
    }
  }, []);

  const value = useMemo<ThemeContextType>(() => {
    const tokens = tokensFor(resolvedTheme);
    return {
      theme,
      resolvedTheme,
      setTheme,
      isDark: resolvedTheme === 'dark',
      colors: {
        primary: tokens.primary,
        secondary: tokens.surface,
        foreground: tokens.text,
        background: tokens.background,
      },
      tokens,
      isLoading,
    };
  }, [theme, resolvedTheme, setTheme, isLoading]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}

export function useColors(): ThemeTokens {
  const context = useContext(ThemeContext);
  return context?.tokens ?? currentThemeTokens();
}
