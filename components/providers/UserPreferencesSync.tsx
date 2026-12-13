'use client';

import { useEffect } from 'react';
import { useAuth } from '@/context/auth/AuthContext';
import { useTheme } from '@/lib/theme-context';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { partyRealtime } from '@/lib/realtime/partykit';
import { getUserPreferencesAction } from '@/lib/actions/user-settings';

/**
 * Keeps the shared preference document (theme, notifications, feature flags)
 * hot on every device: one fetch after sign-in, then live updates from the
 * user room whenever another device saves a preference.
 */
const THEME_MODES = ['light', 'dark', 'system'] as const;
type ThemeMode = (typeof THEME_MODES)[number];

function readThemeMode(value: unknown): ThemeMode | null {
  return THEME_MODES.includes(value as ThemeMode) ? (value as ThemeMode) : null;
}

export function UserPreferencesSync({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { setTheme } = useTheme();
  const userId = user?.$id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const prefs = await getUserPreferencesAction().catch(() => null);
      if (cancelled || !prefs || typeof prefs !== 'object') return;
      void LocalEngine.cacheSet('kylrix_user_prefs_cache', prefs);
      const theme = readThemeMode(prefs.theme);
      if (theme) void setTheme(theme);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, setTheme]);

  useEffect(() => {
    return partyRealtime.subscribe('user_settings', (event: any) => {
      const prefs = event?.payload?.prefs;
      if (!prefs || typeof prefs !== 'object') return;
      void LocalEngine.cacheSet('kylrix_user_prefs_cache', prefs);
      const theme = readThemeMode(prefs.theme);
      if (theme) void setTheme(theme);
    });
  }, [setTheme]);

  return <>{children}</>;
}
