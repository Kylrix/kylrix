import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unlock,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { useVaultSession } from '../vault/VaultSession'
import {
  createTotpAuthenticator,
  disableAllMfaFactors,
  generateMfaRecoveryCodes,
  isPasswordRequiredError,
  listCurrentMfaFactors,
  refreshAuthSession,
  verifyTotpAuthenticator,
} from '../../lib/mfa'
import { loadMfaRecoveryCodes, persistMfaRecoveryCodes } from '../../lib/mfa-recovery'

type Step = 'manage' | 'totp' | 'codes' | 'codes-view'

const ACCENT = '#6366F1'
const RECOVERY_HINT = 'Save these codes somewhere safe. Each one works once.'

export function TwoFactorSidebar({
  open,
  onClose,
  onChanged,
}: {
  open: boolean
  onClose: () => void
  onChanged?: () => void
}) {
  useSidebarPanel(open, {
    key: 'two-factor',
    width: 440,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => <TwoFactorContent api={api} onChanged={onChanged} />,
  })
  return null
}

function FactorRow({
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
}: {
  icon: React.ReactNode
  title: string
  meta: string
  on?: boolean
  badge?: string
  actionLabel?: string
  onAction?: () => void
  secondaryActionLabel?: string
  onSecondaryAction?: () => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] border border-white/[0.08] bg-[#0A0908] px-3.5 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#161412] text-[#818CF8]">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-white">{title}</p>
        <p className="mt-0.5 text-[11px] leading-4 font-medium text-white/40">{meta}</p>
        {typeof on === 'boolean' && (
          <p
            className={`mt-1 text-[10px] font-extrabold tracking-wide uppercase ${
              on ? 'text-emerald-400' : 'text-white/35'
            }`}
          >
            {badge || (on ? 'On' : 'Off')}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {secondaryActionLabel && onSecondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            disabled={disabled}
            className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-extrabold text-white/65 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
          >
            {secondaryActionLabel}
          </button>
        )}
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            disabled={disabled}
            className="cursor-pointer rounded-lg bg-[#6366F1] px-2.5 py-1.5 text-[11px] font-extrabold text-white transition-colors hover:bg-[#4F46E5] disabled:opacity-40"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  )
}

function CodeGrid({ codes }: { codes: string[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {codes.map((code) => (
        <div
          key={code}
          className="rounded-xl border border-white/[0.08] bg-[#161412] px-2.5 py-2 text-center font-mono text-[11px] font-semibold text-white select-all"
        >
          {code}
        </div>
      ))}
    </div>
  )
}

function TwoFactorContent({
  api,
  onChanged,
}: {
  api: SidebarLayerApi
  onChanged?: () => void
}) {
  const { mek, ensureVaultReadyForUse, requestSudo } = useVaultSession()
  const [loading, setLoading] = useState(false)
  const [twoFactorOn, setTwoFactorOn] = useState(false)
  const [step, setStep] = useState<Step>('manage')
  const [totpSecret, setTotpSecret] = useState('')
  const [totpUri, setTotpUri] = useState('')
  const [totpQr, setTotpQr] = useState('')
  const [totpOtp, setTotpOtp] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [storedRecoveryCodes, setStoredRecoveryCodes] = useState<string[] | null>(null)
  const [codesSavedToVault, setCodesSavedToVault] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const pendingCodesRef = useRef<string[]>([])
  const pendingActionRef = useRef<((password?: string) => Promise<void>) | null>(null)
  const onChangedRef = useRef(onChanged)
  onChangedRef.current = onChanged

  const vaultReady = Boolean(mek)

  const refreshFactors = useCallback(async () => {
    try {
      const factors = await listCurrentMfaFactors()
      setTwoFactorOn(Boolean(factors.mfaEnabled))
      return factors
    } catch {
      return null
    }
  }, [])

  const notifyChanged = useCallback(() => {
    onChangedRef.current?.()
  }, [])

  useEffect(() => {
    void refreshFactors()
  }, [refreshFactors])

  const copyToClipboard = async (value: string, key = value) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1600)
    } catch {
      // Clipboard may be unavailable.
    }
  }

  const runGuarded = useCallback(
    async (action: (password?: string) => Promise<void>, passwordOverride?: string) => {
      setLoading(true)
      setError(null)
      setNotice(null)
      try {
        await action(passwordOverride ?? (password || undefined))
        setShowPassword(false)
        setPassword('')
        pendingActionRef.current = null
      } catch (caught) {
        if (isPasswordRequiredError(caught)) {
          pendingActionRef.current = action
          setShowPassword(true)
          setError('Enter your account password to continue.')
        } else {
          setError(caught instanceof Error ? caught.message : 'Something went wrong.')
        }
      } finally {
        setLoading(false)
      }
    },
    [password],
  )

  const persistCodesBestEffort = useCallback(
    async (codes: string[]) => {
      if (codes.length === 0) {
        setCodesSavedToVault(false)
        return
      }
      let activeMek = mek
      if (!activeMek) activeMek = await ensureVaultReadyForUse().catch(() => null)
      if (!activeMek) {
        setCodesSavedToVault(false)
        return
      }
      try {
        await persistMfaRecoveryCodes(codes, activeMek)
        setCodesSavedToVault(true)
        setStoredRecoveryCodes(codes)
      } catch {
        setCodesSavedToVault(false)
      }
    },
    [mek, ensureVaultReadyForUse],
  )

  const presentCodes = useCallback(
    (codes: string[]) => {
      setRecoveryCodes(codes)
      void persistCodesBestEffort(codes)
      setStep('codes')
    },
    [persistCodesBestEffort],
  )

  const tryUnlockVault = async (): Promise<boolean> => {
    let activeMek = mek
    if (!activeMek) activeMek = await ensureVaultReadyForUse().catch(() => null)
    if (activeMek) return true
    requestSudo({
      reason: 'Unlock your vault to view or save recovery codes',
    })
    return false
  }

  const startTotpSetup = useCallback(() => {
    void runGuarded(async (pwd) => {
      if (twoFactorOn) return
      const { secret, uri, backupCodes } = await createTotpAuthenticator(pwd)
      setTotpSecret(secret)
      setTotpUri(uri)
      pendingCodesRef.current = backupCodes || []
      try {
        const mod = await import('qrcode')
        const QRCode = (mod as unknown as { default?: typeof mod }).default ?? mod
        setTotpQr(await QRCode.toDataURL(uri, { width: 320, margin: 1 }))
      } catch {
        setTotpQr('')
      }
      setTotpOtp('')
      setStep('totp')
    })
  }, [runGuarded, twoFactorOn])

  const verifyTotpSetup = async () => {
    if (totpOtp.trim().length !== 6) {
      setError('Enter the 6-digit code.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await verifyTotpAuthenticator(totpOtp.trim())
      await refreshAuthSession()
      await refreshFactors()
      notifyChanged()
      setNotice('Two-factor authentication is on.')
      let codes = pendingCodesRef.current
      pendingCodesRef.current = []
      if (codes.length === 0) {
        try {
          codes = await generateMfaRecoveryCodes(password || undefined)
        } catch {
          codes = []
        }
      }
      if (codes.length > 0) presentCodes(codes)
      else setStep('manage')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That code did not match.')
    } finally {
      setLoading(false)
    }
  }

  const regenerateRecoveryCodes = useCallback(() => {
    void runGuarded(async (pwd) => {
      const codes = await generateMfaRecoveryCodes(pwd)
      notifyChanged()
      presentCodes(codes)
    })
  }, [notifyChanged, presentCodes, runGuarded])

  const loadStoredWithMek = useCallback(async (activeMek: Uint8Array<ArrayBuffer>) => {
    try {
      const codes = await loadMfaRecoveryCodes(activeMek)
      if (!codes || codes.length === 0) {
        setNotice('No saved recovery codes yet. Use New codes to generate a fresh set.')
        setStep('manage')
        return
      }
      setStoredRecoveryCodes(codes)
      setStep('codes-view')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load recovery codes.')
    } finally {
      setLoading(false)
    }
  }, [])

  const showStoredRecoveryCodes = useCallback(async () => {
    setLoading(true)
    setError(null)
    setNotice(null)
    let activeMek = mek
    if (!activeMek) activeMek = await ensureVaultReadyForUse().catch(() => null)
    if (!activeMek) {
      setLoading(false)
      requestSudo({
        reason: 'Unlock your vault to view saved recovery codes',
        onSuccess: () => {
          void (async () => {
            const latest = await ensureVaultReadyForUse().catch(() => null)
            if (!latest) {
              setError('Unlock your vault to view saved recovery codes — or generate new ones.')
              return
            }
            setLoading(true)
            await loadStoredWithMek(latest)
          })()
        },
      })
      return
    }
    await loadStoredWithMek(activeMek)
  }, [mek, ensureVaultReadyForUse, requestSudo, loadStoredWithMek])

  const disableTwoFactor = useCallback(() => {
    void runGuarded(async (pwd) => {
      await disableAllMfaFactors(pwd)
      await refreshAuthSession()
      setRecoveryCodes([])
      setStoredRecoveryCodes(null)
      setCodesSavedToVault(false)
      await refreshFactors()
      notifyChanged()
      setNotice('Two-factor authentication is off.')
      setStep('manage')
    })
  }, [notifyChanged, refreshFactors, runGuarded])

  const title =
    step === 'manage'
      ? 'Two-factor authentication'
      : step === 'totp'
        ? 'Set up authenticator'
        : 'Recovery codes'

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent={ACCENT}
      title={title}
      subtitle={
        step === 'manage'
          ? twoFactorOn
            ? 'Protection is on'
            : 'Add a second step at sign in'
          : step === 'totp'
            ? 'Scan, then verify'
            : 'Keep a copy somewhere safe'
      }
      onBack={
        step !== 'manage'
          ? () => {
              setError(null)
              setNotice(null)
              setStep('manage')
            }
          : undefined
      }
      onClose={() => api.close()}
      headerActions={
        step === 'manage' ? (
          <button
            type="button"
            onClick={() => void refreshFactors()}
            disabled={loading}
            aria-label="Refresh 2FA status"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        ) : undefined
      }
      bodyClassName="p-4"
    >
      <div className="flex flex-col gap-3">
        {error && (
          <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-xs leading-5 font-semibold text-red-300">
            {error}
          </div>
        )}
        {notice && step === 'manage' && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-3 text-xs leading-5 font-semibold text-emerald-300">
            {notice}
          </div>
        )}

        {showPassword && (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const action = pendingActionRef.current
              if (action) void runGuarded(action, password)
            }}
            className="rounded-[16px] border border-white/[0.08] bg-[#0A0908] p-3.5"
          >
            <p className="text-[11px] font-medium text-white/50">
              Confirm with your account password.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Account password"
                autoFocus
                autoComplete="current-password"
                className={SIDEBAR_INPUT}
              />
              <SidebarPrimaryButton
                type="submit"
                disabled={loading || !password}
                className="shrink-0"
              >
                {loading ? 'Working…' : 'Confirm'}
              </SidebarPrimaryButton>
            </div>
          </form>
        )}

        {step === 'manage' && (
          <>
            {!vaultReady && (
              <SidebarCard className="flex items-center justify-between gap-3 border-amber-500/20">
                <p className="text-[11px] leading-5 font-semibold text-amber-200">
                  Unlock your vault to keep a protected copy of your recovery codes inside Kylrix.
                </p>
                <SidebarGhostButton
                  onClick={() => void tryUnlockVault()}
                  className="shrink-0 border-amber-500/25 text-amber-200"
                >
                  <Unlock size={13} />
                  Unlock
                </SidebarGhostButton>
              </SidebarCard>
            )}

            <div className="flex flex-col gap-2">
              <FactorRow
                icon={<Smartphone size={16} />}
                title="Authenticator app"
                meta="Google Authenticator, 1Password, Aegis, Bitwarden, or Authy"
                on={twoFactorOn}
              />
              <FactorRow
                icon={<Mail size={16} />}
                title="Email code"
                meta="A one-time code sent to you whenever 2FA is on"
                on={twoFactorOn}
                badge={twoFactorOn ? 'Available' : 'Off'}
              />
              <FactorRow
                icon={<KeyRound size={16} />}
                title="Recovery codes"
                meta="Single-use emergency codes created when 2FA is turned on"
                on={Boolean(twoFactorOn && storedRecoveryCodes?.length)}
                badge={
                  twoFactorOn
                    ? storedRecoveryCodes?.length
                      ? 'Saved in vault'
                      : 'Available'
                    : 'Off'
                }
                actionLabel={twoFactorOn ? 'Show' : undefined}
                onAction={twoFactorOn ? () => void showStoredRecoveryCodes() : undefined}
                secondaryActionLabel={twoFactorOn ? 'New codes' : undefined}
                onSecondaryAction={twoFactorOn ? regenerateRecoveryCodes : undefined}
                disabled={loading}
              />
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {!twoFactorOn ? (
                <SidebarPrimaryButton
                  onClick={startTotpSetup}
                  disabled={loading}
                  className="w-full py-3 text-sm"
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                  {loading ? 'Working…' : 'Set up 2FA'}
                </SidebarPrimaryButton>
              ) : (
                <button
                  type="button"
                  onClick={disableTwoFactor}
                  disabled={loading}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-sm font-extrabold text-red-300 transition-colors hover:bg-red-500/15 disabled:opacity-50"
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                  {loading ? 'Working…' : 'Turn off 2FA'}
                </button>
              )}
              {!twoFactorOn && (
                <p className="text-center text-[11px] leading-5 font-medium text-white/35">
                  Setup takes under a minute: scan a QR code, enter one code, save your recovery
                  codes.
                </p>
              )}
            </div>
          </>
        )}

        {step === 'totp' && (
          <>
            <SidebarCard className="flex flex-col gap-3">
              <p className="text-xs leading-5 font-medium text-white/55">
                Scan this QR code with your authenticator app.
              </p>
              {totpQr ? (
                <div className="flex justify-center py-1">
                  <img
                    src={totpQr}
                    alt="Authenticator QR code"
                    className="h-44 w-44 rounded-xl bg-white p-2"
                  />
                </div>
              ) : (
                <p className="text-[11px] leading-5 text-white/40">
                  QR code unavailable in this browser. Enter the setup key below manually in your
                  authenticator app.
                </p>
              )}
              <div>
                <SidebarLabel>Setup key</SidebarLabel>
                <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0A0908] px-3 py-2">
                  <span className="min-w-0 flex-1 font-mono text-[11px] font-semibold break-all text-white/85 select-all">
                    {totpSecret}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(totpSecret, 'secret')}
                    aria-label="Copy setup key"
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 text-white/55 hover:text-white"
                  >
                    {copied === 'secret' ? (
                      <Check size={13} className="text-emerald-400" />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                </div>
              </div>
              {totpUri && (
                <button
                  type="button"
                  onClick={() => void copyToClipboard(totpUri, 'uri')}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] font-bold text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  {copied === 'uri' ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                  {copied === 'uri' ? 'Setup link copied' : 'Copy setup link'}
                </button>
              )}
            </SidebarCard>

            <SidebarCard className="flex flex-col gap-3">
              <div>
                <SidebarLabel>Verify your code</SidebarLabel>
                <p className="mt-1 text-[11px] leading-5 font-medium text-white/45">
                  Enter the 6-digit code shown in your authenticator app.
                </p>
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={totpOtp}
                onChange={(event) => setTotpOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                autoFocus
                className={`${SIDEBAR_INPUT} text-center font-mono text-lg tracking-[0.35em]`}
              />
              <SidebarPrimaryButton
                onClick={() => void verifyTotpSetup()}
                disabled={loading || totpOtp.trim().length !== 6}
                className="w-full py-2.5 text-sm"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                {loading ? 'Verifying…' : 'Verify and turn on 2FA'}
              </SidebarPrimaryButton>
            </SidebarCard>
          </>
        )}

        {step === 'codes' && (
          <SidebarCard className="flex flex-col gap-3">
            <div>
              <SidebarLabel>Recovery codes</SidebarLabel>
              <p className="mt-1 text-[11px] leading-5 font-medium text-white/50">
                {RECOVERY_HINT}
              </p>
            </div>
            <CodeGrid codes={recoveryCodes} />
            <p className="text-[11px] leading-5 font-medium text-white/40">
              {codesSavedToVault
                ? 'A sealed copy was saved inside your Kylrix vault.'
                : 'Unlock your vault to keep a sealed copy inside Kylrix — until then, store these somewhere safe.'}
            </p>
            <div className="flex items-center gap-2">
              <SidebarGhostButton
                onClick={() => void copyToClipboard(recoveryCodes.join('\n'), 'all')}
                className="flex-1"
              >
                {copied === 'all' ? (
                  <Check size={13} className="text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                {copied === 'all' ? 'Copied' : 'Copy all'}
              </SidebarGhostButton>
              <SidebarPrimaryButton
                onClick={() => {
                  setStep('manage')
                  void refreshFactors()
                }}
                className="flex-1"
              >
                Done
              </SidebarPrimaryButton>
            </div>
          </SidebarCard>
        )}

        {step === 'codes-view' && storedRecoveryCodes && (
          <SidebarCard className="flex flex-col gap-3">
            <div>
              <SidebarLabel>Saved recovery codes</SidebarLabel>
              <p className="mt-1 text-[11px] leading-5 font-medium text-white/50">
                {RECOVERY_HINT}
              </p>
            </div>
            <CodeGrid codes={storedRecoveryCodes} />
            <div className="flex items-center gap-2">
              <SidebarGhostButton
                onClick={() => void copyToClipboard(storedRecoveryCodes.join('\n'), 'stored')}
                className="flex-1"
              >
                {copied === 'stored' ? (
                  <Check size={13} className="text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                {copied === 'stored' ? 'Copied' : 'Copy all'}
              </SidebarGhostButton>
              <SidebarPrimaryButton onClick={() => setStep('manage')} className="flex-1">
                Done
              </SidebarPrimaryButton>
            </div>
          </SidebarCard>
        )}
      </div>
    </SidebarFrame>
  )
}
