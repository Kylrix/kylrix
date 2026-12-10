'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { X, Mail, ArrowLeft, Fingerprint, Bot, ExternalLink, Terminal, Key, Copy, Check, Send } from 'lucide-react';
import { useAuth } from '@/context/auth/AuthContext';
import OAuthButtons from '@/components/OAuthButtons';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useDrawerState } from '@/components/ui/DrawerStateContext';
import { MfaChallengeDrawer } from '@/components/overlays/MfaChallengeDrawer';
import { getCurrentLoginMethod, isMfaRequiredError } from '@/lib/mfa';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { account, invalidateCurrentUserCache } from '@/lib/data';
import { getPasskeyLoginOptionsAction, getPasskeyLoginStrategyAction, verifyPasskeyLoginAction, checkEmailAuthStatusAction, provisionVaultPasswordAction } from '@/lib/actions/auth-actions';
import { performNativePasskeyAuthentication } from '@/lib/webauthn-utils';
import { KYLRIX_AGENTS_SKILL_INSTALL } from '@/lib/api/public';
import { isSelfHostedDeployment } from '@/lib/deployment/surface';
import { ensureMasterPassVaultConfigured } from '@/lib/vault/initialize-masterpass';
import {
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSignupEnabled,
  isEmailPasswordSigninEnabled,
  isPasskeySignupEnabled,
} from '@/lib/config/auth-methods';
import { authClient } from '@/lib/auth/better-auth-client';
import { getPublicProductName } from '@/lib/config/product-client';

type LoginStep = 'initial' | 'email' | 'otp' | 'agent';

// Simple custom media query hook to replace MUI useMediaQuery
function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(min-width: 768px)');
    setIsDesktop(media.matches);
    const listener = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);
  return isDesktop;
}

export function LoginDrawer({ inline = false }: { inline?: boolean } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const { activeContent, drawerData, close } = useUnifiedDrawer();
  const { loginWithEmailOTP, verifyEmailOTP, refreshUser } = useAuth();
  const { setIsDrawerOpen } = useDrawerState();
  const isDesktop = useIsDesktop();
  const isSelfHosted = isSelfHostedDeployment();
  const passwordlessMode = isAuthPasswordlessModeEnabled();
  const emailPasswordSignupEnabled = isEmailPasswordSignupEnabled();
  const emailPasswordSigninEnabled = isEmailPasswordSigninEnabled();
  const passkeySignupEnabled = isPasskeySignupEnabled();

  const isAddAccountMode = Boolean(drawerData?.isAddAccount || drawerData?.mode === 'add-account');

  const navigateToAppAfterAuth = useCallback(() => {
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
    // Adding a second account changes the active session; a full document load
    // guarantees every user-scoped provider re-initialises against the new user.
    if (isAddAccountMode) {
      if (typeof window !== 'undefined') window.location.assign(target);
      return;
    }
    close();
    if (!pathname || pathname === '/' || pathname === '/landing' || pathname.startsWith('/login') || pathname.startsWith('/connect')) {
      router.push(target);
    } else {
      router.refresh();
    }
  }, [close, isAddAccountMode, pathname, router]);

  const customTitle =
    drawerData?.title ||
    (isAddAccountMode ? 'Add Another Account' : `Continue to ${getPublicProductName()}`);
  const customSubtitle = drawerData?.subtitle || (isAddAccountMode ? 'Sign in to an additional account on this device to switch profiles seamlessly' : undefined);

  const [step, setStep] = useState<LoginStep>('initial');
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState('');
  const [otp, setOtp] = useState('');
  const [mfaDrawerOpen, setMfaDrawerOpen] = useState(false);
  const [mfaLoginMethod, setMfaLoginMethod] = useState<'email-otp' | 'oauth2' | 'password' | 'unknown'>('email-otp');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(false);
  const [lastUsedMethod, setLastUsedMethod] = useState<string | null>(null);
  const sessionRedirectRef = useRef(false);

  const [passkeyLoading, setPasskeyLoading] = useState(false);

  const [checkingEmail, setCheckingEmail] = useState(false);
  const [hasMasterpass, setHasMasterpass] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [userExists, setUserExists] = useState<boolean | null>(null);
  const [telegramAvailable, setTelegramAvailable] = useState(false);
  const [otpChannel, setOtpChannel] = useState<'telegram' | 'email'>('email');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedSkill, setCopiedSkill] = useState(false);
  const [accountSuspended, setAccountSuspended] = useState(false);
  const [authPolicy, setAuthPolicy] = useState({
    isSelfHosted,
    emailPasswordSignup: emailPasswordSignupEnabled,
    emailPasswordSignin: emailPasswordSigninEnabled,
    passkeySignup: passkeySignupEnabled,
    passwordless: passwordlessMode,
  });

  useEffect(() => {
    if (step !== 'email') {
      setHasMasterpass(false);
      setHasPassword(false);
      setUserExists(null);
      setPassword('');
      return;
    }

    const emailTrimmed = email.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed);

    if (!emailValid) {
      setHasMasterpass(false);
      setHasPassword(false);
      setUserExists(null);
      setPassword('');
      setTelegramAvailable(false);
      setOtpChannel('email');
      return;
    }

    setCheckingEmail(true);
    const timer = setTimeout(async () => {
      try {
        const res = await checkEmailAuthStatusAction(emailTrimmed);
        if (res.success && 'exists' in res) {
          setUserExists(Boolean(res.exists));
          const hasTelegram = Boolean(res.telegramAvailable);
          setTelegramAvailable(hasTelegram);
          setOtpChannel(hasTelegram ? 'telegram' : 'email');
          setAuthPolicy({
            isSelfHosted: Boolean(res.isSelfHosted),
            emailPasswordSignup: Boolean(res.emailPasswordSignup),
            emailPasswordSignin: Boolean(res.emailPasswordSignin),
            passkeySignup: Boolean(res.passkeySignup),
            passwordless: Boolean(res.passwordless),
          });
          setHasMasterpass(Boolean(res.exists && res.hasMasterpass));
          setHasPassword(Boolean(res.exists && res.hasPassword));
        } else {
          setUserExists(null);
          setHasMasterpass(false);
          setHasPassword(false);
          setTelegramAvailable(false);
          setOtpChannel('email');
        }
      } catch (err) {
        console.error('Error checking email auth status:', err);
      } finally {
        setCheckingEmail(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [email, step, isSelfHosted, emailPasswordSignupEnabled]);

  const isAccountSuspendedError = (err: unknown) => {
    const e = err as { code?: number; type?: string; message?: string; status?: number };
    const msg = String(e?.message || '').toLowerCase();
    const type = String(e?.type || '').toLowerCase();
    return (
      (e?.code === 401 && (type.includes('user_blocked') || type.includes('user_disabled') || msg.includes('blocked') || msg.includes('disabled') || msg.includes('suspended'))) ||
      msg.includes('user is blocked') ||
      msg.includes('user is disabled') ||
      msg.includes('account suspended')
    );
  };

  const handlePasswordSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!emailPasswordSigninEnabled) {
      toast.error('Password sign-in is disabled on this instance.');
      return;
    }
    const emailTrimmed = email.trim();
    if (!emailTrimmed || !password) return;
    if (userExists !== true) {
      toast.error('Password sign-in is only available for existing accounts. Use a one-time code.');
      return;
    }

    setLoading(true);

    try {
      await account.deleteSession('current').catch(() => {});
      invalidateCurrentUserCache();

      const { authClient } = await import('@/lib/auth/better-auth-client');

      const trySignIn = async (): Promise<'ok' | 'mfa' | 'failed'> => {
        const res = await authClient.signIn.email({ email: emailTrimmed, password });
        if (res?.data?.user) return 'ok';
        if ((res?.data as any)?.twoFactorRedirect) return 'mfa';
        return 'failed';
      };

      let outcome: 'ok' | 'mfa' | 'failed' = 'failed';
      try {
        outcome = await trySignIn();
      } catch (err: any) {
        if (isMfaRequiredError(err) || String(err?.message || '').toLowerCase().includes('two_factor')) {
          setMfaLoginMethod('password');
          setMfaDrawerOpen(true);
          return;
        }
      }

      if (outcome === 'mfa') {
        setMfaLoginMethod('password');
        setMfaDrawerOpen(true);
        return;
      }

      // Migrated accounts have a vault key but no Better Auth password yet.
      // The server provisions it only after proving the password unlocks the vault.
      if (outcome !== 'ok' && hasMasterpass) {
        const provisioned = await provisionVaultPasswordAction({ email: emailTrimmed, password })
          .catch(() => ({ success: false as const, error: 'Incorrect email or password.' }));
        if (!provisioned.success) {
          throw new Error(provisioned.error || 'Incorrect email or password.');
        }
        try {
          outcome = await trySignIn();
        } catch (err: any) {
          if (isMfaRequiredError(err)) {
            setMfaLoginMethod('password');
            setMfaDrawerOpen(true);
            return;
          }
          outcome = 'failed';
        }
        if (outcome === 'mfa') {
          setMfaLoginMethod('password');
          setMfaDrawerOpen(true);
          return;
        }
      }

      if (outcome !== 'ok') {
        throw new Error('Incorrect email or password. Try a one-time code instead.');
      }

      const activeUserId = await authClient
        .getSession()
        .then((s: any) => s?.data?.user?.id)
        .catch(() => null);
      if (!activeUserId) {
        throw new Error('Sign-in did not create a session. Please try again.');
      }

      const vaultResult = await ensureMasterPassVaultConfigured({
        userId: activeUserId,
        email: emailTrimmed,
        masterPassword: password,
        name: emailTrimmed.split('@')[0],
      }).catch(async (vaultErr: any) => {
        await authClient.signOut().catch(() => {});
        throw new Error(
          hasMasterpass
            ? 'That password did not unlock your vault. Try your vault password or use a one-time code.'
            : (vaultErr?.message || 'Could not unlock your vault.'),
        );
      });

      if (vaultResult === 'initialized') {
        toast.success('Vault configured successfully!');
      } else {
        toast.success('Logged in successfully!');
      }

      await refreshUser(true);
      navigateToAppAfterAuth();
    } catch (err: any) {
      if (isAccountSuspendedError(err)) {
        setAccountSuspended(true);
        return;
      }
      console.error('Email/password auth failed:', err);
      toast.error(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setPasskeyLoading(true);
    try {
      // Preflight chooses exactly one ceremony. Attempting Better Auth first
      // and then the legacy path caused two OS prompts ("none found", then
      // the real credential list).
      const strategy = await getPasskeyLoginStrategyAction().catch(() => null);

      if (strategy?.success && !strategy.native && strategy.eligibleCount === 0) {
        toast.error('No passkeys are registered. Sign in with email first, then add one.');
        return;
      }

      if (strategy?.success && strategy.native) {
        const res = await (authClient as any)?.signIn?.passkey?.({
          returnWebAuthnResponse: true,
        });
        if (res?.data?.session || res?.data?.user) {
          try {
            const passkeyUserId = res.data.user?.id || res.data.session?.userId;
            if (passkeyUserId) localStorage.setItem(`kylrix_has_passkey_${passkeyUserId}`, 'true');
          } catch {}
          toast.success('Authenticated via Passkey!');
          await refreshUser(true);
          navigateToAppAfterAuth();
          return;
        }
        const message = String(res?.error?.message || '');
        if (/cancel|not allowed|dismiss/i.test(message)) return;
        throw new Error(message || 'Passkey sign-in failed');
      }

      // Legacy keychain passkey: one ceremony with allowCredentials, then the
      // server verifies the assertion, mirrors the credential into Better Auth
      // and writes a properly signed session cookie.
      const hostname = window.location.hostname;
      const hostHeader = window.location.host;

      const optionsRes = await getPasskeyLoginOptionsAction(undefined, hostname);
      if (!optionsRes.success || !optionsRes.options || !optionsRes.challengeToken) {
        throw new Error(optionsRes.error || 'Failed to generate passkey options');
      }

      const authResp = await performNativePasskeyAuthentication(optionsRes.options);
      const verifyRes = await verifyPasskeyLoginAction(authResp, optionsRes.challengeToken, hostname, hostHeader);

      if (!verifyRes.success || !verifyRes.userId) {
        throw new Error(verifyRes.error || 'Passkey verification failed');
      }

      invalidateCurrentUserCache();
      localStorage.setItem(`kylrix_has_passkey_${verifyRes.userId}`, 'true');

      toast.success('Authenticated via Passkey!');
      await refreshUser(true);
      navigateToAppAfterAuth();
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
        // User cancelled or timed out
        return;
      }
      console.error('Passkey login failed:', err);
      toast.error(`Passkey login failed: ${err.message}`);
    } finally {
      setPasskeyLoading(false);
    }
  };

  const isOpen = inline || activeContent === 'login';

  useEffect(() => {
    setIsDrawerOpen(isOpen);
    return () => setIsDrawerOpen(false);
  }, [isOpen, setIsDrawerOpen]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const last = (authClient as any)?.getLastUsedLoginMethod?.() || null;
        setLastUsedMethod(last);
      } catch {
        setLastUsedMethod(null);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isAddAccountMode) {
      sessionRedirectRef.current = false;
      setCheckingSession(false);
      return;
    }
    if (sessionRedirectRef.current) {
      setCheckingSession(false);
      return;
    }

    let cancelled = false;

    const verifySession = async () => {
      setCheckingSession(true);
      try {
        const current = await refreshUser(true);
        if (!cancelled && current) {
          sessionRedirectRef.current = true;
          navigateToAppAfterAuth();
        }
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };

    void verifySession();

    return () => {
      cancelled = true;
    };
  }, [isOpen, isAddAccountMode, navigateToAppAfterAuth, refreshUser]);

  const handleSendOTP = async (e: React.FormEvent | undefined, requestedChannel: 'telegram' | 'email') => {
    if (e) e.preventDefault();
    if (!email) return;
    const channel = requestedChannel === 'telegram' && telegramAvailable ? 'telegram' : 'email';
    setLoading(true);

    try {
      const cleanEmail = email.trim();
      const id = await loginWithEmailOTP(cleanEmail, channel);
      setUserId(id as any);
      setOtpChannel(channel);
      setOtp('');
      setStep('otp');
      toast.success(channel === 'telegram' ? 'Code sent to your Telegram' : 'Code sent to your email');
    } catch (err: any) {
      if (isAccountSuspendedError(err)) {
        setAccountSuspended(true);
        return;
      }
      toast.error(err.message || 'Failed to send login code');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOTP = async (requestedChannel: 'telegram' | 'email') => {
    if (!email || loading) return;
    const channel = requestedChannel === 'telegram' && telegramAvailable ? 'telegram' : 'email';
    setLoading(true);
    try {
      const id = await loginWithEmailOTP(email.trim(), channel);
      setUserId(id as any);
      setOtpChannel(channel);
      setOtp('');
      toast.success(channel === 'telegram' ? 'New code sent to your Telegram' : 'New code sent to your email');
    } catch (err: any) {
      toast.error(err.message || 'Failed to send login code');
    } finally {
      setLoading(false);
    }
  };

  const executeVerifyOTP = useCallback(async (code: string) => {
    if (!code || code.length < 6) return;
    setLoading(true);
    try {
      await verifyEmailOTP(email.trim(), userId, code.trim());
      navigateToAppAfterAuth();
    } catch (err: unknown) {
      if (isMfaRequiredError(err)) {
        const loginMethod = getCurrentLoginMethod() || 'email-otp';
        setMfaLoginMethod(loginMethod);
        setMfaDrawerOpen(true);
        setOtp('');
        return;
      }
      toast.error((err as { message?: string })?.message || 'Invalid code');
      setOtp('');
    } finally {
      setLoading(false);
    }
  }, [email, userId, verifyEmailOTP, navigateToAppAfterAuth]);

  // Auto-submit effects for 6-digit completion
  useEffect(() => {
    if (step === 'otp' && otp.length === 6) {
      executeVerifyOTP(otp);
    }
  }, [otp, step, executeVerifyOTP]);

  const handleBack = () => {
    if (step === 'email' || step === 'agent') setStep('initial');
    else if (step === 'otp') {
        setStep('email');
        setOtp('');
    }
  };

  const handleReset = () => {
    setStep('initial');
    setEmail('');
    setUserId('');
    setOtp('');
  };

  const handleClose = () => {
    handleReset();
    close();
  };

  if (!isOpen) return null;

  const renderStep = () => {
    if (accountSuspended) {
      return (
        <div className="space-y-4 animate-fadeIn font-satoshi">
          <div className="p-5 rounded-2xl bg-red-950/40 border border-red-500/30 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center mx-auto">
              <X className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-extrabold text-white m-0">Account Suspended</h4>
              <p className="text-xs text-red-200/70 mt-1.5 leading-relaxed m-0 font-medium">
                This account has been disabled due to security or subscription access policy violations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setAccountSuspended(false);
              handleReset();
            }}
            className="w-full h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-extrabold text-xs transition-all cursor-pointer flex items-center justify-center border border-white/10"
          >
            Return to Login
          </button>
        </div>
      );
    }

    switch (step) {
      case 'initial':
        const isEmailLastUsed = lastUsedMethod === 'email';
        const isPasskeyLastUsed = lastUsedMethod === 'passkey';
        return (
          <div className="space-y-4 animate-fadeIn">
            {checkingSession ? (
              <div className="flex justify-center items-center py-4">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-[#6366F1]" />
              </div>
            ) : (
              <OAuthButtons disabled={loading || checkingSession} lastUsed={lastUsedMethod} />
            )}
            
            <button
              type="button"
              onClick={handlePasskeyLogin}
              disabled={checkingSession || passkeyLoading}
              className={`w-full flex items-center justify-between px-5 rounded-2xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isPasskeyLastUsed 
                  ? 'h-[60px] border-white/30 bg-white/5 shadow-lg shadow-white/5' 
                  : 'h-[52px] border-[#34322F] bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-3 font-extrabold text-sm text-white font-satoshi">
                {passkeyLoading ? (
                  <div className="animate-spin rounded-full h-4.5 w-4.5 border-b-2 border-white flex-shrink-0" />
                ) : (
                  <Fingerprint className="w-4.5 h-4.5 text-white/40 flex-shrink-0" />
                )}
                <span>Continue with Passkey</span>
              </div>
              {isPasskeyLastUsed && (
                <span className="text-[10px] font-black uppercase tracking-wider text-white opacity-60">
                  Last Used
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setStep('email')}
              disabled={checkingSession}
              className={`w-full flex items-center justify-between px-5 rounded-2xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isEmailLastUsed 
                  ? 'h-[60px] border-white/30 bg-white/5 shadow-lg shadow-white/5' 
                  : 'h-[52px] border-[#34322F] bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-3 font-extrabold text-sm text-white font-satoshi">
                <Mail className="w-4.5 h-4.5 text-white/40 flex-shrink-0" />
                <span>Continue with Email</span>
              </div>
              {isEmailLastUsed && (
                <span className="text-[10px] font-black uppercase tracking-wider text-white opacity-60">
                  Last Used
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setStep('agent')}
              disabled={checkingSession}
              className="w-full flex items-center justify-between px-5 rounded-2xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed h-[52px] border-[#34322F] bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/20"
            >
              <div className="flex items-center gap-3 font-extrabold text-sm text-white font-satoshi">
                <Bot className="w-4.5 h-4.5 text-[#6366F1] flex-shrink-0" />
                <span>Continue as Agent</span>
              </div>
              <span className="text-[10px] font-bold text-[#A5B4FC] font-mono">
                docs/agents →
              </span>
            </button>
          </div>
        );

      case 'email':
        const policy = authPolicy;
        const canUsePasswordSignin =
          userExists === true &&
          policy.emailPasswordSignin &&
          (hasMasterpass || hasPassword);
        const showPasswordField = !policy.passwordless && canUsePasswordSignin;
        const canSendTelegram = userExists === true && telegramAvailable;
        const passwordPlaceholder = hasMasterpass ? 'Enter your vault password' : 'Enter your account password';

        const submitHandler = showPasswordField
          ? handlePasswordSubmit
          : (e: React.FormEvent) => handleSendOTP(e, 'email');

        return (
          <form
            onSubmit={submitHandler}
            className="space-y-4 animate-fadeIn"
          >
            <div className="relative">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                <Mail className="w-4.5 h-4.5 text-white/30" />
              </div>
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                required
                autoFocus
                className="w-full bg-[#0A0908] pl-11 pr-10 py-3 rounded-xl border border-[#34322F] text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] transition-all"
              />
              {checkingEmail && (
                <div className="absolute inset-y-0 right-4 flex items-center">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-[#6366F1]" />
                </div>
              )}
            </div>

            {showPasswordField && (
              <div className="relative animate-fadeIn">
                <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                  <Key className="w-4 h-4 text-white/30" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder={passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                  autoFocus
                  className="w-full bg-[#0A0908] pl-11 pr-12 py-3 rounded-xl border border-[#34322F] text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-4 flex items-center text-xs text-white/40 hover:text-white transition-colors"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            )}

            {showPasswordField ? (
              <>
                <button
                  type="submit"
                  disabled={loading || !email || !password}
                  className="w-full h-[52px] rounded-xl bg-white hover:bg-white/90 text-black font-black text-sm transition-all cursor-pointer flex justify-center items-center disabled:opacity-50"
                >
                  {loading ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-black" />
                  ) : (
                    'Sign in with password'
                  )}
                </button>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/40">
                    or use a one-time code
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                <div className={`grid gap-2 ${canSendTelegram ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <button
                    type="button"
                    onClick={() => handleSendOTP(undefined, 'email')}
                    disabled={loading || !email}
                    className="h-[48px] rounded-xl border border-[#34322F] bg-[#0A0908] text-xs font-extrabold text-[#9B9691] hover:text-white hover:border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Email code</span>
                  </button>
                  {canSendTelegram && (
                    <button
                      type="button"
                      onClick={() => handleSendOTP(undefined, 'telegram')}
                      disabled={loading || !email}
                      className="h-[48px] rounded-xl border border-[#34322F] bg-[#0A0908] text-xs font-extrabold text-[#9B9691] hover:text-white hover:border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>Telegram code</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={loading || !email}
                  className="w-full h-[52px] rounded-xl bg-white hover:bg-white/90 text-black font-black text-sm transition-all cursor-pointer flex justify-center items-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-black" />
                  ) : (
                    <>
                      <Mail className="w-4.5 h-4.5" />
                      <span>Email me a code</span>
                    </>
                  )}
                </button>
                {canSendTelegram && (
                  <button
                    type="button"
                    onClick={() => handleSendOTP(undefined, 'telegram')}
                    disabled={loading || !email}
                    className="w-full h-[48px] rounded-xl border border-[#34322F] bg-[#0A0908] text-xs font-extrabold text-[#9B9691] hover:text-white hover:border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>Send code to Telegram instead</span>
                  </button>
                )}
              </>
            )}

            {userExists === false && (
              <p className="text-[11px] text-center text-[#9B9691] leading-relaxed m-0">
                New here? We&apos;ll create your account after you verify the code.
              </p>
            )}

          </form>
        );

      case 'otp':
        return (
          <div className="space-y-4 animate-fadeIn">
            <p className="text-xs text-[#9B9691] text-center leading-relaxed">
              {otpChannel === 'telegram' ? (
                <>We sent a 6-digit code to your Telegram.</>
              ) : (
                <>We sent a 6-digit code to <strong>{email}</strong></>
              )}
            </p>
            <input
              type="text"
              placeholder="000000"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              disabled={loading}
              autoFocus
              className="w-full bg-[#0A0908] px-4 py-4 rounded-xl border border-[#34322F] text-center text-2xl font-black tracking-[0.5em] text-white focus:outline-none focus:border-[#6366F1] transition-all"
            />
            {loading && (
              <div className="flex justify-center items-center py-2">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#6366F1]" />
              </div>
            )}
            {!loading && (
              <div className={`grid gap-2 ${telegramAvailable ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  onClick={() => handleResendOTP('email')}
                  disabled={loading || !email}
                  className="h-[42px] rounded-xl border border-[#34322F] bg-[#0A0908] text-[11px] font-bold text-[#9B9691] hover:text-white hover:border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>New email code</span>
                </button>
                {telegramAvailable && (
                  <button
                    type="button"
                    onClick={() => handleResendOTP('telegram')}
                    disabled={loading || !email}
                    className="h-[42px] rounded-xl border border-[#34322F] bg-[#0A0908] text-[11px] font-bold text-[#9B9691] hover:text-white hover:border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>New Telegram code</span>
                  </button>
                )}
              </div>
            )}
          </div>
        );

      case 'agent':
        return (
          <div className="space-y-4 animate-fadeIn font-satoshi">
            <div className="p-4 rounded-2xl bg-[#0A0908] border border-white/[0.06] space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-[#6366F1]/10 text-[#818CF8] flex items-center justify-center">
                  <Terminal className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold text-white font-mono uppercase tracking-wider">
                  Agent Authentication
                </span>
              </div>
              <p className="text-xs text-white/60 leading-relaxed font-sans m-0">
                Autonomous agents operate in isolated environments using <strong>Agent Provisioning Keys</strong> (<code className="text-[#818CF8] font-mono">kyl_apk_…</code>). They have zero access to your private ideas or credentials.
              </p>
            </div>

            {/* Install Box */}
            <div className="p-3 rounded-xl bg-[#0A0908] border border-white/[0.06] space-y-1.5">
              <p className="text-[11px] font-bold text-white/50 font-mono uppercase tracking-wider m-0">
                CLI Skill Install
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 text-[11px] font-mono text-white/80 bg-[#161412] border border-white/[0.04] rounded-lg px-2.5 py-1.5 truncate select-all">
                  {KYLRIX_AGENTS_SKILL_INSTALL}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(KYLRIX_AGENTS_SKILL_INSTALL);
                      setCopiedSkill(true);
                      toast.success('Install command copied');
                      setTimeout(() => setCopiedSkill(false), 2000);
                    } catch {
                      toast.success(KYLRIX_AGENTS_SKILL_INSTALL);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-[#6366F1] hover:bg-[#5254E8] text-white cursor-pointer flex items-center gap-1 shrink-0 transition-colors"
                >
                  {copiedSkill ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSkill ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-1">
              <Link
                href="/settings?tab=agents"
                onClick={handleClose}
                className="w-full h-[48px] rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white font-extrabold text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#6366F1]/10 select-none cursor-pointer"
              >
                <Key className="w-4 h-4 text-white" />
                <span>Manage Agent Keys in Settings</span>
              </Link>

              <Link
                href="/docs/agents"
                onClick={handleClose}
                className="w-full h-[46px] rounded-xl bg-[#0A0908] hover:bg-[#161412] border border-white/10 hover:border-white/20 text-white font-bold text-xs transition-all flex items-center justify-center gap-2 select-none cursor-pointer"
              >
                <span>Read Agent Documentation</span>
                <ExternalLink className="w-3.5 h-3.5 text-white/50" />
              </Link>
            </div>
          </div>
        );
      
      default:
        return null;
    }
  };

  const mfaDrawer = (
    <MfaChallengeDrawer
      open={mfaDrawerOpen}
      onClose={() => setMfaDrawerOpen(false)}
      loginMethod={mfaLoginMethod}
      onSuccess={async () => {
        setMfaDrawerOpen(false);
        await refreshUser(true);
        navigateToAppAfterAuth();
      }}
    />
  );

  const panel = (
    <div className="p-6 pb-[calc(24px+env(safe-area-inset-bottom))]">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-3">
          {step !== 'initial' && (
            <button
              type="button"
              onClick={handleBack}
              className="p-1.5 rounded-lg bg-white/[0.04] border border-white/5 hover:border-white/20 text-[#9B9691] hover:text-white transition-all cursor-pointer"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
          )}
          <div>
            <h3 className="font-clash font-black text-white text-xl tracking-tight leading-tight m-0">
              {customTitle}
            </h3>
            {customSubtitle && step === 'initial' && (
              <p className="text-xs text-white/50 font-sans mt-1 m-0">
                {customSubtitle}
              </p>
            )}
          </div>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/[0.04] border border-white/5 hover:border-white/20 text-[#9B9691] hover:text-white transition-all cursor-pointer flex-shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        )}
      </div>

      {renderStep()}

      {/* Footer policy links */}
      <p className="text-center text-[10px] text-[#9B9691] mt-8 font-medium font-satoshi leading-normal">
        <span className="block mb-1">
          <Link
            href="/pricing"
            onClick={inline ? undefined : handleClose}
            className="text-white/80 underline hover:text-white transition-colors"
          >
            Plans &amp; Pricing
          </Link>
        </span>
        By continuing, you agree to our{' '}
        <Link
          href="/terms-of-service"
          onClick={inline ? undefined : handleClose}
          className="text-white underline hover:text-white/80 transition-colors"
        >
          Terms of Service
        </Link>{' '}
        and{' '}
        <Link
          href="/privacy-policy"
          onClick={inline ? undefined : handleClose}
          className="text-white underline hover:text-white/80 transition-colors"
        >
          Privacy Policy
        </Link>.
      </p>
    </div>
  );

  if (inline) {
    return (
      <>
        <div className="w-full max-w-[480px] mx-auto rounded-[24px] border border-white/10 bg-[#161412] shadow-2xl overflow-hidden">
          {panel}
        </div>
        {mfaDrawer}
      </>
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[1298] bg-black/60 transition-all duration-300 animate-fadeIn"
        onClick={handleClose}
      />

      {/* Drawer Container */}
      <div
        className={`fixed z-[1299] bg-[#161412] border-white/5 shadow-2xl transition-all duration-300 flex flex-col overflow-y-auto ${
          isDesktop
            ? 'right-0 top-0 bottom-0 w-full sm:w-[480px] border-l animate-slideInRight'
            : 'left-0 right-0 bottom-0 h-auto max-h-[60vh] rounded-t-[24px] border-t animate-slideInUp'
        }`}
      >
        {panel}
      </div>

      {mfaDrawer}
    </>
  );
}
