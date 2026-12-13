/**
 * Single source of truth for interface theming.
 *
 * Two layers cooperate:
 *  1. CSS variables (defined in `app/globals.css`) drive every Tailwind class
 *     and inline `sx` color. Dark values are byte-identical to the values the
 *     app shipped before light mode, so dark mode cannot drift.
 *  2. This module holds concrete token values for JS consumers (icons, charts,
 *     computed styles) plus a tiny external store so hooks can re-render when
 *     the resolved mode flips.
 *
 * Inline `sx` colors are translated to `var(--ob-*)` references at render time,
 * which means a theme switch repaints instantly without re-rendering the tree.
 */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export type ThemeTokens = {
  mode: ResolvedTheme;
  canvas: string;
  background: string;
  paper: string;
  surface: string;
  surfaceRaised: string;
  surfaceAlt: string;
  chip: string;
  input: string;
  hover: string;
  border: string;
  borderSoft: string;
  borderMid: string;
  borderStrong: string;
  text: string;
  textStrong: string;
  textContrast: string;
  textMuted: string;
  textSubtle: string;
  primary: string;
  primaryDark: string;
  onPrimary: string;
  accent: string;
  danger: string;
  success: string;
  overlay: string;
  inverseBg: string;
  inverseFg: string;
};

export const DARK_TOKENS: ThemeTokens = {
  mode: 'dark',
  canvas: '#000000',
  background: '#161412',
  paper: '#161514',
  surface: '#161412',
  surfaceRaised: '#0A0908',
  surfaceAlt: '#1C1A18',
  chip: '#1E1B19',
  input: '#0B0A09',
  hover: '#141312',
  border: 'rgba(255,255,255,0.08)',
  borderSoft: 'rgba(255,255,255,0.05)',
  borderMid: '#23211F',
  borderStrong: 'rgba(255,255,255,0.2)',
  text: '#F5F2ED',
  textStrong: '#FFFFFF',
  textContrast: '#F8FAFC',
  textMuted: '#9B9691',
  textSubtle: 'rgba(245,242,237,0.55)',
  primary: '#6366F1',
  primaryDark: '#4F46E5',
  onPrimary: '#FFFFFF',
  accent: '#F59E0B',
  danger: '#EF4444',
  success: '#10B981',
  overlay: 'rgba(0,0,0,0.7)',
  inverseBg: '#FFFFFF',
  inverseFg: '#000000',
};

export const LIGHT_TOKENS: ThemeTokens = {
  mode: 'light',
  canvas: '#FFFFFF',
  background: '#FFFFFF',
  paper: '#F6F3EF',
  surface: '#F6F3EF',
  surfaceRaised: '#FFFFFF',
  surfaceAlt: '#EDE9E3',
  chip: '#EDE9E3',
  input: '#FFFFFF',
  hover: '#EFEBE5',
  border: 'rgba(20,17,14,0.14)',
  borderSoft: 'rgba(20,17,14,0.08)',
  borderMid: '#D3CDC4',
  borderStrong: '#C4BDB2',
  text: '#161412',
  textStrong: '#141210',
  textContrast: '#141210',
  textMuted: '#6B655E',
  textSubtle: 'rgba(22,20,18,0.46)',
  primary: '#6366F1',
  primaryDark: '#4F46E5',
  onPrimary: '#FFFFFF',
  accent: '#F59E0B',
  danger: '#DC2626',
  success: '#059669',
  overlay: 'rgba(15,12,10,0.35)',
  inverseBg: '#161412',
  inverseFg: '#FFFFFF',
};

export function tokensFor(theme: ResolvedTheme): ThemeTokens {
  return theme === 'light' ? LIGHT_TOKENS : DARK_TOKENS;
}

export function normalizeThemeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

export function resolveThemeMode(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  return systemPrefersDark ? 'dark' : 'light';
}

/* ------------------------------------------------------------------ */
/* Resolved-mode store                                                 */
/* ------------------------------------------------------------------ */

let resolvedTheme: ResolvedTheme = 'dark';
const themeListeners = new Set<() => void>();

export function getResolvedTheme(): ResolvedTheme {
  return resolvedTheme;
}

export function setResolvedTheme(next: ResolvedTheme): void {
  if (next === resolvedTheme) return;
  resolvedTheme = next;
  themeListeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

export function subscribeResolvedTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

export function currentThemeTokens(): ThemeTokens {
  return tokensFor(resolvedTheme);
}

/* ------------------------------------------------------------------ */
/* Inline `sx` color translation                                       */
/* ------------------------------------------------------------------ */

const SURFACE_VARS: Record<string, string> = {
  '#161412': 'var(--ob-surface)',
  '#161514': 'var(--ob-paper)',
  '#0a0908': 'var(--ob-surface-raised)',
  '#0b0a09': 'var(--ob-input)',
  '#0a0a0a': 'var(--ob-surface-raised)',
  '#080808': 'var(--ob-canvas)',
  '#050505': 'var(--ob-canvas)',
  '#141312': 'var(--ob-hover)',
  '#141211': 'var(--ob-surface)',
  '#141210': 'var(--ob-surface)',
  '#131110': 'var(--ob-hover)',
  '#121110': 'var(--ob-surface-raised)',
  '#100f0e': 'var(--ob-surface-raised)',
  '#0e0d0c': 'var(--ob-surface-raised)',
  '#1c1a18': 'var(--ob-surface-alt)',
  '#1e1b19': 'var(--ob-chip)',
  '#201d1a': 'var(--ob-surface-alt)',
  '#1b1917': 'var(--ob-surface-alt)',
  '#211e1b': 'var(--ob-surface-alt)',
  '#1c1917': 'var(--ob-panel)',
  '#1f1d1b': 'var(--ob-chip)',
  '#252321': 'var(--ob-hover)',
  '#181614': 'var(--ob-surface-alt)',
  '#181511': 'var(--ob-surface-alt)',
  '#151311': 'var(--ob-surface)',
  '#1a1829': 'var(--ob-surface-alt)',
  '#242220': 'var(--ob-surface-alt)',
  '#000000': 'var(--ob-canvas)',
  '#000': 'var(--ob-canvas)',
  black: 'var(--ob-canvas)',
};

const TEXT_VARS: Record<string, string> = {
  '#ffffff': 'var(--ob-text-strong)',
  '#fff': 'var(--ob-text-strong)',
  '#f5f2ed': 'var(--ob-text)',
  '#f2f2f2': 'var(--ob-text)',
  '#f8fafc': 'var(--ob-text-contrast)',
  '#9b9691': 'var(--ob-text-muted)',
  '#8e8a86': 'var(--ob-text-muted)',
  '#a3a3a3': 'var(--ob-text-muted)',
  '#6b6762': 'var(--ob-text-muted)',
  '#d6d1ca': 'var(--ob-text-muted)',
};

const BORDER_VARS: Record<string, string> = {
  '#34322f': 'var(--ob-border-deep)',
  '#2c2a28': 'var(--ob-line)',
  '#23211f': 'var(--ob-border-mid)',
  '#1c1a18': 'var(--ob-line-soft)',
  '#141211': 'var(--ob-border-soft)',
  '#000000': 'var(--ob-border-strong)',
  '#ffffff': 'var(--ob-border-strong)',
  '#fff': 'var(--ob-border-strong)',
};

const PALETTE_TOKENS: Record<string, string> = {
  'primary.main': 'var(--ob-primary)',
  'primary.dark': 'var(--ob-primary-dark)',
  'secondary.main': 'var(--ob-primary)',
  'secondary.dark': 'var(--ob-primary-dark)',
  'background.default': 'var(--ob-canvas)',
  'background.paper': 'var(--ob-paper)',
  'text.primary': 'var(--ob-text-contrast)',
  'text.secondary': 'var(--ob-text-muted)',
  'text.disabled': 'var(--ob-text-subtle)',
  divider: 'var(--ob-border-soft)',
};

const WHITE_RGB = /rgba?\(\s*255\s*,\s*255\s*,\s*255\s*(?:,\s*([0-9.]+)\s*)?\)/g;

const ACCENT_BG =
  /(?:#(?:6366f1|4f46e5|5254e8|5254d8|5558e6|575cf0|5458e8|a855f7|9333ea|10b981|059669|f59e0b|ef4444|dc2626|ec4899|3b82f6|0088cc|5865f2)|(?:bg|from|via|to)-(?:indigo|pink|amber|emerald|red|blue|purple|rose|violet)-(?:500|600|700))/i;

function replaceWhiteRgba(input: string): string {
  return input.replace(WHITE_RGB, (_match, alpha) => `rgba(var(--ob-ink-rgb), ${alpha ?? '1'})`);
}

function replaceShorthandColors(input: string): string {
  return replaceWhiteRgba(input).replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, (hex) => {
    const key = hex.toLowerCase();
    return BORDER_VARS[key] ?? SURFACE_VARS[key] ?? hex;
  });
}

function lookup(map: Record<string, string>, value: string): string | undefined {
  return map[value.trim().toLowerCase()];
}

export function resolveSxPaletteToken(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return PALETTE_TOKENS[value] ?? value;
}

/**
 * Translate a concrete color from `sx` into a live CSS variable so a theme
 * flip repaints without re-rendering, while dark mode keeps its exact bytes.
 * Unknown colors (brand accents) pass through untouched.
 */
export function resolveSxColor(property: string, value: unknown): unknown {
  if (typeof value !== 'string' || !value.trim()) return value;
  const key = value.trim().toLowerCase();
  const prop = property.toLowerCase();
  const isShorthand = /^border(top|right|bottom|left)?$/.test(prop) || prop === 'outline';

  if (isShorthand && /\s/.test(key)) {
    return replaceShorthandColors(value);
  }

  if (
    prop === 'color' ||
    prop === 'backgroundcolor' ||
    prop === 'border' ||
    prop === 'bordercolor' ||
    prop === 'outline' ||
    prop === 'fill' ||
    prop === 'stroke'
  ) {
    let resolved = value;
    if (prop === 'color' || prop === 'fill' || prop === 'stroke') {
      resolved = lookup(TEXT_VARS, key) ?? resolved;
    } else if (prop === 'backgroundcolor') {
      resolved = lookup(SURFACE_VARS, key) ?? resolved;
      if (/^white$/i.test(key)) resolved = 'var(--ob-inverse-bg)';
    } else {
      resolved = lookup(BORDER_VARS, key) ?? lookup(SURFACE_VARS, key) ?? resolved;
    }
    return replaceWhiteRgba(resolved);
  }

  if (prop === 'backgroundimage') return replaceWhiteRgba(value);
  return value;
}

export function hasAccentBackground(sx: Record<string, unknown> | null | undefined): boolean {
  if (!sx || typeof sx !== 'object') return false;
  for (const candidate of [sx.backgroundColor, sx.bgcolor, sx.background] as unknown[]) {
    if (typeof candidate === 'string' && ACCENT_BG.test(candidate)) return true;
  }
  return false;
}
