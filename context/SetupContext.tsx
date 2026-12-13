'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '@/context/auth/AuthContext';
import { UsersService, invalidateUsersProfileRowCache } from '@/lib/services/users';
import { KeychainService } from '@/lib/data';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { usePathname } from 'next/navigation';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import toast from 'react-hot-toast';

type SetupStep = 'none' | 'masterpass' | 'passkey' | 'identity';

interface SetupContextType {
  currentStep: SetupStep;
  isLoading: boolean;
  profile: any;
  hasMasterpass: boolean | null;
  hasPasskey: boolean | null;
  triggerCheck: () => Promise<void>;
  dismissStep: (step: SetupStep, durationDays?: number) => void;
  silentPublishUsername: () => Promise<boolean>;
}

const SetupContext = createContext<SetupContextType | undefined>(undefined);

const MP_DISMISS_KEY = 'kylrix_setup_dismiss_masterpass_';
const PASSKEY_DISMISS_KEY = 'kylrix_setup_dismiss_passkey_';

function routeSuppressesSetup(pathname: string | null): boolean {
  if (!pathname) return true;
  if (pathname.startsWith('/connect')) return true;
  if (pathname.includes('/settings')) return true;
  if (pathname.startsWith('/vault/masterpass')) return true;
  if (pathname.startsWith('/vault/reset')) return true;
  return false;
}

function normalizeHandle(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '');
}

/**
 * Older setup runs appended `_v`, `_key`, or a 6-char suffix when the user's
 * own profile row made their real handle look taken. Detect those fabricated
 * handles so they can be restored to the account username.
 */
function isGeneratedHandleVariant(handle: string, base: string): boolean {
  if (!handle || !base || handle === base) return false;
  if (handle === `${base}_v` || handle === `${base}_key`) return true;
  if (!handle.startsWith(base)) return false;
  const suffix = handle.slice(base.length);
  return suffix.length === 6 && /^[a-z0-9]{6}$/.test(suffix);
}

export const SetupProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading: authLoading } = useAuth();
  const { activeContent } = useUnifiedDrawer();
  const pathname = usePathname();
  const [currentStep, setCurrentStep] = useState<SetupStep>('none');
  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [hasMasterpass, setHasMasterpass] = useState<boolean | null>(null);
  const [hasPasskey, setHasPasskey] = useState<boolean | null>(null);
  const checkInflight = useRef(false);
  const healAttemptedRef = useRef<string | null>(null);

  const dismissStep = useCallback((step: SetupStep, durationDays?: number) => {
    if (user?.$id) {
      const expiresAt = Date.now() + (durationDays ?? 7) * 24 * 60 * 60 * 1000;
      
      if (step === 'masterpass') {
        localStorage.setItem(`${MP_DISMISS_KEY}${user.$id}`, String(expiresAt));
      } else if (step === 'passkey') {
        localStorage.setItem(`${PASSKEY_DISMISS_KEY}${user.$id}`, String(expiresAt));
      }
    }
    
    setCurrentStep('none');
  }, [user?.$id]);

  const silentPublishUsername = useCallback(async (): Promise<boolean> => {
    if (!user?.$id) return false;

    // The account username (Better Auth) is the authoritative handle the user
    // chose. Never invent `_v`/`_key` variants of it.
    const candidates = Array.from(
      new Set(
        [
          normalizeHandle(user.username || user.displayUsername),
          normalizeHandle(user.email ? user.email.split('@')[0] : ''),
          normalizeHandle(user.name),
        ].filter((handle) => handle.length >= 3),
      ),
    );
    if (candidates.length === 0) return false;

    for (const handle of candidates) {
      try {
        const isAvailable = await UsersService.isUsernameAvailable(handle);
        if (isAvailable) {
          const displayName = user.name || (handle.charAt(0).toUpperCase() + handle.slice(1));
          
          let publicKey: string | undefined;
          try {
            if (ecosystemSecurity.status.isUnlocked) {
              const pub = await ecosystemSecurity.ensureE2EIdentity(user.$id);
              if (pub) publicKey = pub;
            }
          } catch {
            // Best effort
          }

          if (profile?.$id) {
            await UsersService.updateProfile(user.$id, {
              username: handle,
              displayName,
              ...(publicKey ? { publicKey } : {}),
            });
          } else {
            await UsersService.createProfile(user.$id, handle, {
              displayName,
              ...(publicKey ? { publicKey } : {}),
            });
          }
          
          invalidateUsersProfileRowCache(user.$id);
          const p = await UsersService.getProfileById(user.$id);
          setProfile(p);
          toast.success(`Automatically set handle: @${handle}`);
          return true;
        }
      } catch (err) {
        console.warn('[SetupProvider] Failed silent username registration candidate:', handle, err);
      }
    }
    return false;
  }, [user, profile]);

  const triggerCheck = useCallback(async () => {
    if (!user?.$id || checkInflight.current) return;
    checkInflight.current = true;
    setIsLoading(true);

    try {
      if (activeContent === 'login') {
        setCurrentStep('none');
        return;
      }

      const [prof, mpOk] = await Promise.all([
        UsersService.getProfileById(user.$id),
        KeychainService.hasMasterpass(user.$id).catch(() => false),
      ]);

      setProfile(prof);
      setHasMasterpass(mpOk);

      // Self-heal handles fabricated by an older setup run (e.g. `name_v`)
      // when the user's real account username is available again.
      let effectiveProfile = prof;
      const preferredHandle = normalizeHandle(
        user.username ||
          user.displayUsername ||
          (user.email ? user.email.split('@')[0] : '') ||
          user.name,
      );
      const profileHandle = normalizeHandle(prof?.username);
      const healKey = `${user.$id}:${profileHandle}`;
      if (
        prof &&
        preferredHandle.length >= 3 &&
        profileHandle &&
        isGeneratedHandleVariant(profileHandle, preferredHandle) &&
        healAttemptedRef.current !== healKey
      ) {
        healAttemptedRef.current = healKey;
        try {
          if (await UsersService.isUsernameAvailable(preferredHandle)) {
            await UsersService.updateProfile(user.$id, { username: preferredHandle });
            invalidateUsersProfileRowCache(user.$id);
            effectiveProfile = await UsersService.getProfileById(user.$id);
            setProfile(effectiveProfile);
            toast.success(`Restored your handle: @${preferredHandle}`);
          }
        } catch (err) {
          console.warn('[SetupProvider] Failed to restore preferred username:', err);
        }
      }

      const keychainRes = await KeychainService.listKeychainEntries(user.$id).catch(() => []);
      const lastAuthMethod = typeof window !== 'undefined' ? localStorage.getItem('kylrix_last_auth_method') : null;
      const cachedHasPasskey = typeof window !== 'undefined' && localStorage.getItem(`kylrix_has_passkey_${user.$id}`) === 'true';
      const passkeyOk = keychainRes.some((e: any) => e.type === 'passkey') || lastAuthMethod === 'passkey' || cachedHasPasskey;
      setHasPasskey(passkeyOk);

      const now = Date.now();
      const suppress = routeSuppressesSetup(pathname);

      if (suppress) {
        setCurrentStep('none');
        return;
      }

      if (!mpOk && !passkeyOk) {
        const dismissedStr = localStorage.getItem(`${MP_DISMISS_KEY}${user.$id}`);
        const dismissedUntil = dismissedStr ? parseInt(dismissedStr, 10) : 0;
        if (now > dismissedUntil) {
          setCurrentStep('masterpass');
          return;
        }
      }

      const handle = effectiveProfile?.username ? String(effectiveProfile.username).trim() : '';
      if (handle.length < 3) {
        await silentPublishUsername();
      }

      if (mpOk && !passkeyOk) {
        const dismissedStr = localStorage.getItem(`${PASSKEY_DISMISS_KEY}${user.$id}`);
        const dismissedUntil = dismissedStr ? parseInt(dismissedStr, 10) : 0;
        if (now > dismissedUntil) {
          setCurrentStep('passkey');
          return;
        }
      }

      if (mpOk && ecosystemSecurity.status.isUnlocked) {
        const hasPubKey = prof?.publicKey && prof.publicKey.length > 5;
        if (!hasPubKey) {
          try {
            const pub = await ecosystemSecurity.ensureE2EIdentity(user.$id);
            if (pub) {
              await UsersService.updateProfile(user.$id, {
                publicKey: pub});
              invalidateUsersProfileRowCache(user.$id);
              const updated = await UsersService.getProfileById(user.$id);
              setProfile(updated);
            }
          } catch (err) {
            console.warn('[SetupProvider] Failed E2E identity publication:', err);
          }
        }
      }

      setCurrentStep('none');
    } catch (err) {
      console.error('[SetupProvider] Error in setup checker:', err);
    } finally {
      setIsLoading(false);
      checkInflight.current = false;
    }
  }, [user, pathname, silentPublishUsername, activeContent]);

  useEffect(() => {
    if (authLoading) return;
    if (!user?.$id) {
      setCurrentStep('none');
      setProfile(null);
      setHasMasterpass(null);
      setHasPasskey(null);
      setIsLoading(false);
      return;
    }

    void triggerCheck();
  }, [user?.$id, authLoading, pathname, triggerCheck]);

  useEffect(() => {
    const unsub = ecosystemSecurity.onStatusChange(() => {
      void triggerCheck();
    });
    return unsub;
  }, [triggerCheck]);

  return (
    <SetupContext.Provider
      value={{
        currentStep,
        isLoading,
        profile,
        hasMasterpass,
        hasPasskey,
        triggerCheck,
        dismissStep,
        silentPublishUsername}}
    >
      {children}
    </SetupContext.Provider>
  );
};

export const useSetup = () => {
  const context = useContext(SetupContext);
  if (!context) throw new Error('useSetup must be used within SetupProvider');
  return context;
};
