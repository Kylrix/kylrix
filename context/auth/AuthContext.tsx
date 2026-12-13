'use client';
import { ulid } from '@/lib/utils/ulid';

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { authClient } from '@/lib/auth/better-auth-client';
import { setCurrentUserSnapshot, invalidateCurrentUserCache } from '@/lib/data';
import { getEcosystemUrl } from '@/lib/ecosystem';
import {
  clearAccountScopedClientStateSync,
  clearAccountTransitionMarker,
  ensureAccountSandboxBoot,
  getPendingAccountTransitionFrom,
  getStoredActiveAccountId,
  markAccountTransitionPending,
  purgeAccountScopedState,
  setStoredActiveAccountId,
} from '@/lib/services/account-sandbox';
import { toast } from 'react-hot-toast';

interface User {
  $id: string;
  id: string;
  email: string | null;
  name: string | null;
  image?: string | null;
  emailVerified?: boolean;
  prefs?: Record<string, any>;
  [key: string]: any;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticating: boolean;
  isAuthenticated: boolean;
  logout: () => Promise<void>;
  refreshUser: (forceRefresh?: boolean) => Promise<User | null>;
  openIDMWindow: (target?: string) => void;
  idmWindowOpen: boolean;
  loginWithEmailOTP: (email: string, channel?: 'telegram' | 'email') => Promise<string>;
  verifyEmailOTP: (email: string, userId: string, secret: string) => Promise<void>;
  verifyMFA: (challengeId: string, otp: string) => Promise<void>;
  getJWT: () => Promise<string | null>;
  updatePreferences: (prefs: Record<string, any>) => Promise<any>;
  listDeviceSessions: () => Promise<any[]>;
  switchAccount: (sessionToken: string) => Promise<boolean>;
  revokeDeviceSession: (sessionToken: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Deliberate render-time guard: it must run before child providers render so
  // the previous account's caches cannot hydrate under the new session.
  ensureAccountSandboxBoot();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [idmWindowOpen, setIDMWindowOpen] = useState(false);
  const idmWindowRef = useRef<Window | null>(null);
  const initAuthStarted = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const lastSeenUserIdRef = useRef<string | null>(null);

  const rememberAccount = useCallback((account: {
    id?: string | null;
    email?: string | null;
    name?: string | null;
    image?: string | null;
  }) => {
    if (typeof window === 'undefined' || !account?.id) return;
    try {
      const raw = localStorage.getItem('kylrix_known_accounts');
      const known: Array<{ id: string; email: string; name?: string; image?: string }> = raw ? JSON.parse(raw) : [];
      const email = (account.email || '').toLowerCase();
      const next = [
        {
          id: account.id,
          email: account.email || '',
          name: account.name || '',
          image: account.image || '',
        },
        ...known.filter((k) => k.id !== account.id && (!email || k.email?.toLowerCase() !== email)),
      ].slice(0, 10);
      localStorage.setItem('kylrix_known_accounts', JSON.stringify(next));
    } catch {}
  }, []);

  const refreshUser = useCallback(async (_forceRefresh = false): Promise<User | null> => {
    try {
      const betterSession = await authClient.getSession().catch(() => null);
      if (betterSession?.data?.user) {
        const bUser = betterSession.data.user;
        const previousAccountId =
          getPendingAccountTransitionFrom() || getStoredActiveAccountId();

        if (
          typeof window !== 'undefined' &&
          previousAccountId &&
          previousAccountId !== bUser.id
        ) {
          // Never let the new session hydrate any of the previous account's
          // local caches; wipe first, then reload into a clean provider tree.
          await purgeAccountScopedState();
          // A late request from the previous account may have written a cache
          // while the async purge was running; clear synchronously once more
          // right before the reload window.
          clearAccountScopedClientStateSync();
          rememberAccount({
            id: bUser.id,
            email: bUser.email,
            name: bUser.name || bUser.email.split('@')[0],
            image: bUser.image,
          });
          setStoredActiveAccountId(bUser.id);
          clearAccountTransitionMarker();
          window.location.replace(window.location.href);
          return null;
        }

        clearAccountTransitionMarker();
        setStoredActiveAccountId(bUser.id);
        const userObj: User = {
          $id: bUser.id,
          id: bUser.id,
          name: bUser.name || bUser.email.split('@')[0],
          email: bUser.email || null,
          image: bUser.image || null,
          emailVerified: Boolean(bUser.emailVerified),
          username: (bUser as any).username || null,
          displayUsername: (bUser as any).displayUsername || null,
          authProvider: 'better-auth',
        };
        const previousId = lastSeenUserIdRef.current;
        lastSeenUserIdRef.current = bUser.id;
        setUser(userObj);
        setCurrentUserSnapshot(userObj);
        rememberAccount({
          id: bUser.id,
          email: bUser.email,
          name: userObj.name,
          image: userObj.image,
        });

        if (typeof window !== 'undefined' && previousId !== bUser.id) {
          window.dispatchEvent(new CustomEvent('kylrix:auth:login', { detail: { user: userObj } }));
        }

        // Check for auth=success redirect
        if (typeof window !== 'undefined' && window.location.search.includes('auth=success')) {
          let target = '/app';
          if (typeof document !== 'undefined') {
            const match = document.cookie.match(/(?:^|; )kylrix_last_route=([^;]*)/);
            if (match && match[1]) {
              try {
                const decoded = decodeURIComponent(match[1]);
                if (
                  decoded &&
                  decoded !== '/' &&
                  decoded !== '/landing' &&
                  !decoded.startsWith('/login') &&
                  !decoded.startsWith('/connect')
                ) {
                  target = decoded;
                }
              } catch {}
            }
          }
          if (!pathname || pathname === '/' || pathname === '/landing' || pathname.startsWith('/login') || pathname.startsWith('/connect')) {
            router.replace(target);
          } else {
            const url = new URL(window.location.href);
            url.searchParams.delete('auth');
            window.history.replaceState({}, '', url.toString());
          }
        }

        return userObj;
      }

      lastSeenUserIdRef.current = null;
      setUser(null);
      invalidateCurrentUserCache();
      return null;
    } catch (_error) {
      lastSeenUserIdRef.current = null;
      setUser(null);
      invalidateCurrentUserCache();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [pathname, router, rememberAccount]);

  // Bootstrapping user profile & collaboration
  useEffect(() => {
    if (user?.$id) {
      const initServices = async () => {
        await Promise.allSettled([
          import('@/lib/realtime/partykit').then(({ partyRealtime }) =>
            partyRealtime.setUserId(user.$id)
          ),
          import('@/lib/services/users').then(({ UsersService }) =>
            UsersService.ensureProfileForUser(user)
          ),
          import('@/lib/actions/turso-ops').then(({ ensureBetterAuthUserTurso }) =>
            ensureBetterAuthUserTurso({
              id: user.$id,
              name: user.name || (user.email ? user.email.split('@')[0] : 'User'),
              email: user.email || `${user.$id}@kylrix.local`,
              emailVerified: Boolean(user.emailVerified),
            })
          ),
        ]);
      };
      void initServices();
    }
  }, [user?.$id]);

  useEffect(() => {
    if (initAuthStarted.current) return;
    initAuthStarted.current = true;
    void refreshUser();
  }, [refreshUser]);

  // Handle cross-tab or popup IDM window authorization completion
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const authBaseUrl = getEcosystemUrl('accounts');
      if (event.origin !== authBaseUrl) return;
      if (event.data?.type !== 'idm:auth-success') return;

      void refreshUser();
      setIDMWindowOpen(false);
      setIsAuthenticating(false);
      if (idmWindowRef.current && !idmWindowRef.current.closed) {
        idmWindowRef.current.close();
      }
      let target = '/app';
      if (typeof document !== 'undefined') {
        const match = document.cookie.match(/(?:^|; )kylrix_last_route=([^;]*)/);
        if (match && match[1]) {
          try {
            const decoded = decodeURIComponent(match[1]);
            if (
              decoded &&
              decoded !== '/' &&
              decoded !== '/landing' &&
              !decoded.startsWith('/login') &&
              !decoded.startsWith('/connect')
            ) {
              target = decoded;
            }
          } catch {}
        }
      }
      if (!pathname || pathname === '/' || pathname === '/landing' || pathname.startsWith('/login') || pathname.startsWith('/connect')) {
        router.push(target);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshUser, pathname, router]);

  const openIDMWindow = useCallback((_target?: string) => {
    if (typeof window === 'undefined') return;
    // Kylrix does not use a standalone /login route. Invoke the in-app auth drawer universally.
    window.dispatchEvent(new CustomEvent('kylrix:auth:open-drawer', { detail: { mode: 'sign-in' } }));
  }, []);

  const logout = useCallback(async () => {
    lastSeenUserIdRef.current = null;
    invalidateCurrentUserCache();
    try {
      await authClient.signOut().catch(() => {});
    } catch {}
    try {
      const { purgeAllClientStorageOnLogout } = await import('@/lib/services/wipe-client-storage');
      await purgeAllClientStorageOnLogout();
    } catch {}
    setUser(null);
    setIDMWindowOpen(false);
  }, []);

  const loginWithEmailOTP = useCallback(async (email: string, channel?: 'telegram' | 'email') => {
    const res = await authClient.emailOtp.sendVerificationOtp(
      { email, type: 'sign-in' },
      channel ? { headers: { 'x-kylrix-otp-channel': channel } } : undefined,
    );
    if (res?.error) {
      throw new Error(res.error.message || 'Failed to send verification code');
    }
    return (res as any)?.data?.userId || ulid();
  }, []);

  const verifyEmailOTP = useCallback(async (email: string, _userId: string, secret: string): Promise<void> => {
    markAccountTransitionPending(user?.$id);
    const res = await authClient.signIn.emailOtp({ email, otp: secret });
    if (res?.error) {
      throw new Error(res.error.message || 'OTP verification failed');
    }
    await refreshUser(true);
  }, [refreshUser, user?.$id]);

  const verifyMFA = useCallback(async (_challengeId: string, otp: string) => {
    const res = await (authClient as any).twoFactor.verifyOtp({ code: otp });
    if (res?.error) {
      throw new Error(res.error.message || 'MFA verification failed');
    }
    await refreshUser(true);
  }, [refreshUser]);

  const getJWT = useCallback(async () => {
    if (!user?.$id) return null;
    const session = await authClient.getSession().catch(() => null);
    return session?.data?.session?.token || null;
  }, [user]);

  const updatePreferences = useCallback(async (prefs: Record<string, any>) => {
    try {
      const { updateUserPreferencesAction } = await import('@/lib/actions/user-settings');
      const r = await updateUserPreferencesAction(prefs);
      const updatedPrefs = r.prefs || prefs;
      setUser((prev) => (prev ? { ...prev, prefs: updatedPrefs } : prev));
      return updatedPrefs;
    } catch (e) {
      console.error('Failed to update user preferences:', e);
      throw e;
    }
  }, []);

  const switchAccount = useCallback(async (sessionToken: string): Promise<boolean> => {
    try {
      setIsLoading(true);
      markAccountTransitionPending(user?.$id);
      const res = await (authClient as any).multiSession.setActive({ sessionToken });
      if (res?.error) {
        toast.error(res.error.message || 'Failed to switch account');
        return false;
      }
      lastSeenUserIdRef.current = null;
      const newUser = await refreshUser(true);
      if (!newUser) {
        // refreshUser already started the sandbox reload; force one if the
        // session resolved without a user so the old tree cannot linger.
        if (typeof window !== 'undefined') window.location.reload();
        return true;
      }
      rememberAccount({
        id: newUser.$id,
        email: newUser.email,
        name: newUser.name,
        image: newUser.image,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kylrix:auth:account-switched', { detail: { user: newUser } }));
      }
      toast.success(`Switched account to ${newUser?.email || newUser?.name || 'account'}`);
      return true;
    } catch (err: any) {
      toast.error(err.message || 'Failed to switch account');
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [refreshUser, rememberAccount, user?.$id]);

  const listDeviceSessions = useCallback(async (): Promise<any[]> => {
    try {
      const res = await (authClient as any).multiSession.listDeviceSessions();
      if (res?.data && Array.isArray(res.data)) {
        res.data.forEach((item: any) => {
          if (item?.user?.id) {
            rememberAccount({
              id: item.user.id,
              email: item.user.email,
              name: item.user.name,
              image: item.user.image,
            });
          }
        });
        return res.data;
      }
      return [];
    } catch (err) {
      console.warn('[AuthContext] listDeviceSessions failed:', err);
      return [];
    }
  }, [rememberAccount]);

  const revokeDeviceSession = useCallback(async (sessionToken: string): Promise<boolean> => {
    try {
      const res = await (authClient as any).multiSession.revoke({ sessionToken });
      if (res?.error) {
        toast.error(res.error.message || 'Failed to remove session');
        return false;
      }
      toast.success('Session removed');
      return true;
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove session');
      return false;
    }
  }, []);

  const value = useMemo(() => ({
    user,
    isLoading,
    isAuthenticating,
    isAuthenticated: !!user,
    logout,
    refreshUser,
    openIDMWindow,
    idmWindowOpen,
    loginWithEmailOTP,
    verifyEmailOTP,
    verifyMFA,
    getJWT,
    updatePreferences,
    listDeviceSessions,
    switchAccount,
    revokeDeviceSession,
  }), [user, isLoading, isAuthenticating, logout, refreshUser, openIDMWindow, idmWindowOpen, loginWithEmailOTP, verifyEmailOTP, verifyMFA, getJWT, updatePreferences, listDeviceSessions, switchAccount, revokeDeviceSession]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
