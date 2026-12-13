'use client';

import { useEffect, useRef } from 'react';
import { useAuth } from '@/context/auth/AuthContext';
import { useTheme } from '@/lib/theme-context';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { partyRealtime } from '@/lib/realtime/partykit';
import { getUserPreferencesAction, updateUserPreferencesAction } from '@/lib/actions/user-settings';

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
  const { setTheme, theme } = useTheme();
  const userId = user?.$id;
  const localThemeRef = useRef(theme);
  const seededForRef = useRef<string | null>(null);
  localThemeRef.current = theme;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const prefs = await getUserPreferencesAction().catch(() => null);
      if (cancelled || !prefs || typeof prefs !== 'object') return;
      void LocalEngine.cacheSet('kylrix_user_prefs_cache', prefs);
      const remoteTheme = readThemeMode(prefs.theme);
      if (remoteTheme) {
        void setTheme(remoteTheme);
        return;
      }
      // No theme on the account yet — seed it once with this device's
      // preference (default `system`) so the choice follows the user.
      if (seededForRef.current === userId) return;
      seededForRef.current = userId;
      void updateUserPreferencesAction({ theme: localThemeRef.current }).catch(() => null);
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
