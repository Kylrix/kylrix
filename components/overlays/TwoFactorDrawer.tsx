'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import {
  createTotpAuthenticator,
  disableAllMfaFactors,
  generateMfaRecoveryCodes,
  isPasswordRequiredError,
  listCurrentMfaFactors,
  type MfaLoginMethod,
  verifyTotpAuthenticator,
} from '@/lib/mfa';
import { loadMfaRecoveryCodes, persistMfaRecoveryCodes } from '@/lib/mfa-recovery-vault';
import { getPublicProductName } from '@/lib/config/product-client';
import toast from 'react-hot-toast';
import {
  X as CloseIcon,
  Copy as ContentCopyIcon,
  Mail,
  Smartphone,
  KeyRound,
  Fingerprint,
  ArrowLeft,
  Unlock,
  RefreshCw,
} from 'lucide-react';
import { useSudo } from '@/context/SudoContext';

type Props = {
  onClose: () => void;
  userId: string;
  emailVerified?: boolean;
  loginMethod?: MfaLoginMethod;
  hasPasskeys?: boolean;
  onAddPasskey?: () => void;
  onChanged?: () => void;
  mode?: 'setup' | 'reminder';
};

type Step = 'manage' | 'totp' | 'codes' | 'codes-view';

const RECOVERY_HINT = 'Save these codes somewhere safe. Each one works once.';

function MethodRow({
  icon,
  title,
  meta,
  on,
  badge,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  disabled,
  danger,
}: {
  icon: ReactNode;
  title: string;
  meta?: ReactNode;
  on?: boolean;
  badge?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-[#0A0908] border border-white/[0.04] px-3.5 py-3.5">
      <div className="p-2 rounded-xl bg-[#161412] border border-white/[0.06] text-[#6366F1] shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-white">{title}</p>
        {meta ? <p className="text-[11px] text-white/40 font-satoshi mt-0.5">{meta}</p> : null}
        {typeof on === 'boolean' ? (
          <p className={`text-[11px] font-extrabold uppercase tracking-wide mt-0.5 ${on ? 'text-emerald-400' : 'text-white/35'}`}>
            {badge || (on ? 'On' : 'Off')}
          </p>
        ) : null}
      </div>
      {secondaryActionLabel && onSecondaryAction ? (
        <button
          type="button"
          onClick={onSecondaryAction}
          disabled={disabled}
          className="py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-white/10 bg-white/5 text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-40 shrink-0"
        >
          {secondaryActionLabel}
        </button>
      ) : null}
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          disabled={disabled}
          className={`py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border-none disabled:opacity-40 shrink-0 ${
            danger ? 'bg-red-500/15 text-red-400' : 'bg-[#6366F1] text-white'
          }`}
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

function CodeGrid({ codes }: { codes: string[] }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {codes.map((code) => (
        <div
          key={code}
          className="p-3 rounded-xl bg-[#161412] border border-white/[0.06] font-mono text-center text-white text-xs select-all"
        >
          {code}
        </div>
      ))}
    </div>
  );
}

/**
 * Full 2FA manage/setup panel — mount in Overlay (mobile) or native right rail (desktop).
 *
 * Better Auth reality (v1.7): there is ONE switch (user.twoFactorEnabled).
 * TOTP is the configured factor, the email code is available automatically
 * whenever 2FA is on, and backup codes are created by /two-factor/enable and
 * re-creatable via /two-factor/generate-backup-codes (requires 2FA enabled).
 * Sensitive operations require the account password when the user has one.
 */
export function TwoFactorPanel({
  onClose,
  userId,
  emailVerified: _emailVerified = false,
  loginMethod = 'password',
  hasPasskeys = false,
  onAddPasskey,
  onChanged,
  mode = 'setup',
}: Props) {
  const PRODUCT_NAME = getPublicProductName();
  const [loading, setLoading] = useState(false);
  const [vaultUnlocked, setVaultUnlocked] = useState(ecosystemSecurity.status.isUnlocked);
  const [twoFactorOn, setTwoFactorOn] = useState(false);
  const [step, setStep] = useState<Step>('manage');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [totpQr, setTotpQr] = useState('');
  const [totpOtp, setTotpOtp] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [storedRecoveryCodes, setStoredRecoveryCodes] = useState<string[] | null>(null);
  const [codesSavedToVault, setCodesSavedToVault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const pendingCodesRef = useRef<string[]>([]);
  const pendingActionRef = useRef<((password?: string) => Promise<void>) | null>(null);

  const { promptSudo } = useSudo?.() || {};

  const refreshFactors = useCallback(async () => {
    const factors = await listCurrentMfaFactors();
    setTwoFactorOn(Boolean(factors.mfaEnabled));
    return factors;
  }, []);

  const notifyChanged = useCallback(() => {
    onChanged?.();
  }, [onChanged]);

  const copyToClipboard = async (value: string, message: string) => {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  };

  /**
   * Runs a password-sensitive 2FA operation. If the server rejects it for a
   * missing password, surfaces the inline password form and retries on submit.
   */
  const runGuarded = useCallback(
    async (action: (password?: string) => Promise<void>) => {
      setLoading(true);
      setError(null);
      try {
        await action(password || undefined);
        setShowPassword(false);
        setPassword('');
        pendingActionRef.current = null;
      } catch (err) {
        if (isPasswordRequiredError(err)) {
          pendingActionRef.current = action;
          setShowPassword(true);
          setError('Enter your account password to continue.');
        } else {
          setError((err as { message?: string })?.message || 'Something went wrong.');
        }
      } finally {
        setLoading(false);
      }
    },
    [password],
  );

  const persistCodesBestEffort = useCallback(
    async (codes: string[]) => {
      if (!codes.length || !ecosystemSecurity.status.isUnlocked) {
        setCodesSavedToVault(false);
        return;
      }
      try {
        await persistMfaRecoveryCodes(userId, codes, {
          source: 'better-auth-mfa',
          loginMethod,
        });
        setCodesSavedToVault(true);
        setStoredRecoveryCodes(codes);
      } catch {
        setCodesSavedToVault(false);
      }
    },
    [loginMethod, userId],
  );

  const presentCodes = useCallback(
    (codes: string[]) => {
      setRecoveryCodes(codes);
      void persistCodesBestEffort(codes);
      setStep('codes');
    },
    [persistCodesBestEffort],
  );

  const startTotpSetup = useCallback(() => {
    void runGuarded(async (pwd) => {
      if (twoFactorOn) return;
      const { secret, uri, backupCodes } = await createTotpAuthenticator(pwd);
      setTotpSecret(secret);
      setTotpUri(uri);
      pendingCodesRef.current = backupCodes || [];
      try {
        const QRCode = (await import('qrcode')).default;
        setTotpQr(await QRCode.toDataURL(uri, { width: 320, margin: 1 }));
      } catch {
        setTotpQr('');
      }
      setTotpOtp('');
      setStep('totp');
    });
  }, [runGuarded, twoFactorOn]);

  const verifyTotpSetup = async () => {
    if (totpOtp.trim().length !== 6) {
      setError('Enter the 6-digit code.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await verifyTotpAuthenticator(totpOtp.trim());
      const { authClient } = await import('@/lib/auth/better-auth-client');
      await authClient.getSession({ query: { disableCookieCache: true } }).catch(() => null);
      await refreshFactors();
      notifyChanged();
      toast.success('2FA is on.');

      let codes = pendingCodesRef.current;
      pendingCodesRef.current = [];
      if (!codes.length) {
        try {
          codes = await generateMfaRecoveryCodes(password || undefined);
        } catch {
          codes = [];
        }
      }
      if (codes.length) presentCodes(codes);
      else setStep('manage');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Code did not match.');
    } finally {
      setLoading(false);
    }
  };

  const regenerateRecoveryCodes = useCallback(() => {
    void runGuarded(async (pwd) => {
      const codes = await generateMfaRecoveryCodes(pwd);
      notifyChanged();
      presentCodes(codes);
    });
  }, [notifyChanged, presentCodes, runGuarded]);

  const disableTwoFactor = useCallback(() => {
    void runGuarded(async (pwd) => {
      await disableAllMfaFactors(pwd);
      const { authClient } = await import('@/lib/auth/better-auth-client');
      await authClient.getSession({ query: { disableCookieCache: true } }).catch(() => null);
      setRecoveryCodes([]);
      setStoredRecoveryCodes(null);
      await refreshFactors();
      notifyChanged();
      toast.success('2FA turned off.');
      setStep('manage');
    });
  }, [notifyChanged, refreshFactors, runGuarded]);

  const requestUnlockVault = async () => {
    try {
      if (promptSudo) {
        const ok = await promptSudo('unlock');
        if (ok) {
          setVaultUnlocked(true);
          return true;
        }
      }
    } catch {}
    return ecosystemSecurity.status.isUnlocked;
  };

  const showStoredRecoveryCodes = async () => {
    setLoading(true);
    setError(null);
    try {
      if (!ecosystemSecurity.status.isUnlocked) {
        const unlocked = await requestUnlockVault();
        if (!unlocked) {
          setError('Unlock your vault to view saved recovery codes — or generate new ones.');
          return;
        }
      }
      const codes = await loadMfaRecoveryCodes(userId);
      if (!codes?.length) {
        regenerateRecoveryCodes();
        return;
      }
      setStoredRecoveryCodes(codes);
      setStep('codes-view');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Could not load recovery codes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setStep('manage');
    setError(null);
    setVaultUnlocked(ecosystemSecurity.status.isUnlocked);
    void refreshFactors().catch(() => {});
  }, [refreshFactors]);

  useEffect(() => {
    // Hydrate the saved-codes state from the vault so the row reflects reality
    // after a reload (only possible while the vault is unlocked).
    if (!ecosystemSecurity.status.isUnlocked) return;
    let cancelled = false;
    void loadMfaRecoveryCodes(userId)
      .then((codes) => {
        if (!cancelled && codes?.length) setStoredRecoveryCodes(codes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, vaultUnlocked]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setVaultUnlocked(ecosystemSecurity.status.isUnlocked);
    }, 500);
    return () => window.clearInterval(interval);
  }, []);

  const title =
    step === 'manage'
      ? mode === 'reminder'
        ? 'Set up 2FA'
        : '2FA'
      : step === 'totp'
        ? 'Authenticator'
        : 'Recovery codes';

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[#161412] text-white">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-white/[0.06] shrink-0">
        {step !== 'manage' ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setStep('manage');
            }}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#0A0908] border border-white/[0.06] text-white/70 hover:text-white cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h3 className="text-white font-clash font-black text-lg tracking-tight leading-tight">{title}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#0A0908] border border-white/[0.06] text-white/70 hover:text-white cursor-pointer"
          aria-label="Close"
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
        {error ? (
          <div className="p-3.5 rounded-[16px] bg-[#0A0908] border border-red-500/25 text-red-400 text-xs font-semibold font-satoshi">
            {error}
          </div>
        ) : null}

        {showPassword ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const action = pendingActionRef.current;
              if (action) void runGuarded(action);
            }}
            className="p-3.5 rounded-[16px] bg-[#0A0908] border border-white/[0.06] space-y-2.5"
          >
            <p className="text-[11px] text-white/50 font-satoshi">Confirm with your account password.</p>
            <div className="flex gap-2">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Account password"
                autoFocus
                className="flex-1 bg-[#161412] px-3.5 py-2.5 rounded-xl border border-white/10 text-white text-xs font-semibold focus:outline-none focus:border-[#6366F1]"
              />
              <button
                type="submit"
                disabled={loading || !password}
                className="py-2 px-4 rounded-xl bg-[#6366F1] text-white font-bold text-xs cursor-pointer border-none disabled:opacity-50 shrink-0"
              >
                {loading ? 'Working…' : 'Confirm'}
              </button>
            </div>
          </form>
        ) : null}

        {step === 'manage' && (
          <div className="space-y-3">
            {!vaultUnlocked ? (
              <div className="p-3.5 rounded-[16px] bg-[#0A0908] border border-amber-500/25 flex items-center justify-between gap-3 text-amber-300 text-xs font-semibold font-satoshi">
                <span>Unlock your vault to keep a protected copy of your recovery codes inside {PRODUCT_NAME}.</span>
                <button
                  type="button"
                  onClick={() => void requestUnlockVault()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-xs cursor-pointer border border-amber-500/30 shrink-0 flex items-center gap-1.5"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Unlock
                </button>
              </div>
            ) : null}

            <MethodRow
              icon={<Smartphone className="w-4 h-4" />}
              title="Authenticator app"
              meta="Google Authenticator, 1Password, Aegis, Bitwarden, or Authy"
              on={twoFactorOn}
            />

            <MethodRow
              icon={<Mail className="w-4 h-4" />}
              title="Email code"
              meta="A one-time code emailed to you automatically whenever 2FA is on"
              on={twoFactorOn}
              badge={twoFactorOn ? 'Available' : 'Off'}
            />

            <MethodRow
              icon={<KeyRound className="w-4 h-4" />}
              title="Recovery codes"
              meta="Single-use emergency codes, created when 2FA is turned on"
              on={Boolean(twoFactorOn && storedRecoveryCodes?.length)}
              badge={twoFactorOn ? (storedRecoveryCodes?.length ? 'Saved in vault' : 'Not in vault') : 'Off'}
              actionLabel={twoFactorOn ? 'Show' : undefined}
              onAction={twoFactorOn ? () => void showStoredRecoveryCodes() : undefined}
              secondaryActionLabel={twoFactorOn ? 'New codes' : undefined}
              onSecondaryAction={twoFactorOn ? regenerateRecoveryCodes : undefined}
              disabled={loading}
            />

            {!hasPasskeys ? (
              <MethodRow
                icon={<Fingerprint className="w-4 h-4" />}
                title="Passkey"
                meta="Use Touch ID, Face ID, or a security key to sign in faster"
                actionLabel="Add"
                disabled={loading}
                onAction={() => {
                  if (onAddPasskey) onAddPasskey();
                }}
              />
            ) : null}

            <div className="pt-2 space-y-2">
              {!twoFactorOn ? (
                <button
                  type="button"
                  onClick={startTotpSetup}
                  disabled={loading}
                  className="w-full py-3.5 rounded-[14px] bg-[#6366F1] hover:bg-[#4F46E5] text-white font-bold text-sm font-satoshi cursor-pointer border-none disabled:opacity-50"
                >
                  {loading ? 'Working…' : 'Set up 2FA'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={disableTwoFactor}
                  disabled={loading}
                  className="w-full py-3.5 rounded-[14px] bg-red-500/15 hover:bg-red-500/25 text-red-400 font-bold text-sm font-satoshi cursor-pointer border-none disabled:opacity-50"
                >
                  Turn off 2FA
                </button>
              )}
              {!twoFactorOn ? (
                <p className="text-[11px] text-white/40 font-satoshi text-center">
                  Setup takes under a minute: scan a QR code, enter one code, save your recovery codes.
                </p>
              ) : null}
            </div>
          </div>
        )}

        {step === 'totp' && (
          <div className="space-y-3">
            <div className="rounded-[16px] bg-[#0A0908] border border-white/[0.04] p-4 space-y-3">
              <p className="text-xs text-white/50 font-satoshi">Scan with your authenticator app.</p>
              {totpQr ? (
                <div className="flex justify-center py-2">
                  <img src={totpQr} alt="Authenticator QR" className="w-44 h-44 rounded-xl bg-white p-2" />
                </div>
              ) : null}
              <div className="flex items-center gap-2 rounded-xl bg-[#161412] border border-white/[0.06] p-3">
                <span className="font-mono text-[11px] text-white/80 break-all select-all flex-1 min-w-0">
                  {totpUri || totpSecret}
                </span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(totpUri || totpSecret, 'Copied.')}
                  className="p-2 rounded-lg bg-[#0A0908] border border-white/[0.06] text-white/70 cursor-pointer shrink-0"
                >
                  <ContentCopyIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="rounded-[16px] bg-[#0A0908] border border-white/[0.04] p-4 space-y-3">
              <input
                type="text"
                inputMode="numeric"
                value={totpOtp}
                onChange={(e) => setTotpOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit code"
                className="w-full bg-[#161412] px-4 py-3 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1]"
              />
              <button
                type="button"
                onClick={() => void verifyTotpSetup()}
                disabled={loading || totpOtp.trim().length !== 6}
                className="w-full py-3.5 rounded-[14px] bg-[#6366F1] text-white font-bold text-sm cursor-pointer border-none disabled:opacity-50"
              >
                Verify
              </button>
            </div>
          </div>
        )}

        {step === 'codes' && (
          <div className="space-y-3">
            <div className="rounded-[16px] bg-[#0A0908] border border-white/[0.04] p-4 space-y-3">
              <p className="text-xs text-white/50 font-satoshi leading-relaxed">{RECOVERY_HINT}</p>
              <CodeGrid codes={recoveryCodes} />
              <p className="text-[11px] text-white/40 font-satoshi">
                {codesSavedToVault
                  ? `A sealed copy was saved inside your ${PRODUCT_NAME} vault.`
                  : `Unlock your vault to keep a sealed copy inside ${PRODUCT_NAME} — until then, store these somewhere safe.`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void copyToClipboard(recoveryCodes.join('\n'), 'Recovery codes copied.')}
                  className="flex-1 py-3 rounded-[14px] bg-[#161412] border border-white/[0.08] text-white font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ContentCopyIcon className="w-3.5 h-3.5" />
                  Copy all
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep('manage');
                    void refreshFactors();
                  }}
                  className="flex-1 py-3 rounded-[14px] bg-[#6366F1] text-white font-bold text-xs cursor-pointer border-none"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 'codes-view' && storedRecoveryCodes ? (
          <div className="space-y-3">
            <div className="rounded-[16px] bg-[#0A0908] border border-white/[0.04] p-4 space-y-3">
              <p className="text-xs text-white/50 font-satoshi">{RECOVERY_HINT}</p>
              <CodeGrid codes={storedRecoveryCodes} />
              <button
                type="button"
                onClick={() => void copyToClipboard(storedRecoveryCodes.join('\n'), 'Recovery codes copied.')}
                className="w-full py-3 rounded-[14px] bg-[#161412] border border-white/[0.08] text-white font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ContentCopyIcon className="w-3.5 h-3.5" />
                Copy all
              </button>
              <button
                type="button"
                onClick={regenerateRecoveryCodes}
                disabled={loading}
                className="w-full py-3 rounded-[14px] bg-[#0A0908] border border-white/[0.08] text-white/70 hover:text-white font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Generate new codes
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** @deprecated Prefer mounting TwoFactorPanel via Overlay / native sidebar. */
export function TwoFactorDrawer({
  open,
  onClose,
  userId,
  emailVerified,
  loginMethod,
  onEnabled,
  mode,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  emailVerified?: boolean;
  loginMethod: MfaLoginMethod;
  onEnabled?: () => void;
  mode?: 'setup' | 'reminder';
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1400] flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative h-full w-full sm:w-[420px] shadow-2xl">
        <TwoFactorPanel
          onClose={onClose}
          userId={userId}
          emailVerified={emailVerified}
          loginMethod={loginMethod}
          onChanged={onEnabled}
          mode={mode}
        />
      </div>
    </div>
  );
}
