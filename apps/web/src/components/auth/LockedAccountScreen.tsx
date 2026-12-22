import { useEffect, useMemo, useState } from 'react'
import {
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Send,
  ShieldAlert,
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
import {
  getAccountLockdownStatus,
  getLockdownPasskeyOptions,
  requestLockdownEmailCode,
  verifyLockdownEmailCode,
  verifyLockdownMasterpass,
  verifyLockdownPasskey,
  verifyLockdownTwoFactor,
} from '../../server/account-lockdown'
import type {
  AccountLockdownStatus,
  LockdownFactor,
} from '../../server/account-lockdown'
import { performNativePasskeyAuthentication } from '../../lib/webauthn-utils'
import { signOutAndReset } from '../../lib/multi-account'
import { refreshShell } from '../../lib/local-first/shell-store'
import type { SessionUser } from '../../server/session'

const FACTOR_ORDER: LockdownFactor[] = ['two_factor', 'passkey', 'masterpass', 'email_code']

const FACTOR_LABELS: Record<LockdownFactor, string> = {
  two_factor: 'Authenticator app',
  passkey: 'Passkey',
  masterpass: 'Master password',
  email_code: 'Email code',
}

function isPasskeyPromptCancelled(error: unknown): boolean {
  if (
    error instanceof DOMException &&
    (error.name === 'AbortError' || error.name === 'NotAllowedError')
  ) {
    return true
  }
  const record = error as { name?: unknown; message?: unknown } | null
  const text = [record?.name, record?.message]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .toLowerCase()
  return /cancel|not allowed|notallowed|dismiss|abort|not completed/.test(text)
}

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message ? caught.message : fallback
}

export function LockedAccountScreen({ user }: { user: SessionUser }) {
  const [status, setStatus] = useState<AccountLockdownStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const loadStatus = async () => {
    try {
      const next = await getAccountLockdownStatus()
      setStatus(next)
      setError(null)
      return next
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load lockdown details.'))
      return null
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadStatus()
  }, [])

  const preferredLabel = status?.preferredMethod
    ? FACTOR_LABELS[status.preferredMethod]
    : 'your verification method'

  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    await signOutAndReset()
  }

  const handleUnlocked = async () => {
    setDrawerOpen(false)
    await refreshShell({ force: true }).catch(() => undefined)
    window.location.assign('/app')
  }

  useSidebarPanel(drawerOpen, {
    key: 'account-unlock',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 76,
    onClose: () => setDrawerOpen(false),
    render: (api) =>
      status ? (
        <UnlockDrawerContent
          api={api}
          status={status}
          onClose={() => setDrawerOpen(false)}
          onUnlocked={() => void handleUnlocked()}
        />
      ) : null,
  })

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]">
      <div className="w-full max-w-[520px] rounded-[26px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-surface)] p-6 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] sm:p-8">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 text-white">
            <ShieldAlert size={20} />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-widest text-white uppercase">
              Account locked
            </p>
            <h1 className="mt-1 text-xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Lockdown is on
            </h1>
            <p className="mt-1 text-xs leading-5 text-white">
              {user.name || user.email}, activity on your account is paused and all other devices
              and connected keys have been signed out.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-white">
              <Loader2 size={13} className="animate-spin" />
              Checking verification options…
            </p>
          ) : error && !status ? (
            <p className="text-xs font-medium text-white">{error}</p>
          ) : status ? (
            <div className="flex flex-col gap-2.5 text-xs text-white">
              <p>
                This browser stays signed in so you can unlock. Use{' '}
                <span className="font-semibold text-[var(--ob-text-strong)]">{preferredLabel}</span>{' '}
                to turn lockdown off.
              </p>
              {status.lockedAt && (
                <p className="text-[11px] text-white">
                  Locked since {new Date(status.lockedAt).toLocaleString()}
                </p>
              )}
              {status.retryAfterSeconds > 0 && (
                <p className="text-[11px] font-medium text-white">
                  Too many attempts. Try again in {status.retryAfterSeconds} seconds.
                </p>
              )}
              {status.preferredMethod === null && (
                <p className="text-[11px] font-medium text-white">
                  No verification method is available on this account. Use the{' '}
                  <a
                    href="https://kylrix.space/form/6aae3dab003a7247b90a"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    feedback form
                  </a>{' '}
                  or sign out.
                </p>
              )}
            </div>
          ) : null}
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            disabled={!status || loading || status.preferredMethod === null}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-xs font-bold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-40"
          >
            <Unlock size={14} />
            Unlock account
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={signingOut}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2.5 text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-white/25 disabled:opacity-50"
          >
            {signingOut ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <LogOut size={14} />
            )}
            Sign out
          </button>
        </div>
        <p className="mt-3 text-center text-[11px] leading-5 text-white">
          While locked, reads, writes, API calls, flows and scheduled jobs are blocked.
        </p>
      </div>
    </div>
  )
}

function UnlockDrawerContent({
  api,
  status,
  onClose,
  onUnlocked,
}: {
  api: SidebarLayerApi
  status: AccountLockdownStatus
  onClose: () => void
  onUnlocked: () => void
}) {
  const availableMethods = useMemo(() => {
    return FACTOR_ORDER.filter((factor) => {
      if (factor === 'two_factor') return status.factors.twoFactor
      if (factor === 'passkey') return status.factors.passkey
      if (factor === 'masterpass') return status.factors.masterpass
      return status.factors.emailCode
    })
  }, [status.factors])

  const initialMethod =
    status.preferredMethod && availableMethods.includes(status.preferredMethod)
      ? status.preferredMethod
      : (availableMethods[0] ?? null)

  const [method, setMethod] = useState<LockdownFactor | null>(initialMethod)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [cooldownWait, setCooldownWait] = useState(status.retryAfterSeconds)
  const [resendWait, setResendWait] = useState(0)

  const [twoFactorMode, setTwoFactorMode] = useState<'totp' | 'backup'>('totp')
  const [twoFactorCode, setTwoFactorCode] = useState('')
  const [masterpass, setMasterpass] = useState('')

  const [emailChannel, setEmailChannel] = useState<'telegram' | 'email'>(
    status.telegramAvailable ? 'telegram' : 'email',
  )
  const [emailCodeSent, setEmailCodeSent] = useState(false)
  const [emailSentChannel, setEmailSentChannel] = useState<'telegram' | 'email' | null>(null)
  const [emailCode, setEmailCode] = useState('')

  const countingDown = cooldownWait > 0 || resendWait > 0
  useEffect(() => {
    if (!countingDown) return
    const timer = window.setInterval(() => {
      setCooldownWait((value) => (value > 0 ? value - 1 : 0))
      setResendWait((value) => (value > 0 ? value - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [countingDown])

  const finish = (success: boolean) => {
    if (success) {
      setError(null)
      onUnlocked()
      return
    }
    setError('Verification failed. Try again.')
  }

  const handleFailureResult = (result: {
    error?: string
    retryAfterSeconds?: number
    attemptsRemaining?: number
  }) => {
    if (typeof result.retryAfterSeconds === 'number' && result.retryAfterSeconds > 0) {
      setCooldownWait(result.retryAfterSeconds)
    }
    const suffix =
      typeof result.attemptsRemaining === 'number' && result.attemptsRemaining > 0
        ? ` ${result.attemptsRemaining} attempt${result.attemptsRemaining === 1 ? '' : 's'} remaining.`
        : ''
    setError(`${result.error || 'Verification failed. Try again.'}${suffix}`)
  }

  const verifyTwoFactor = async () => {
    if (busy) return
    const code = twoFactorCode.trim()
    if (!code) {
      setError(twoFactorMode === 'backup' ? 'Enter a backup code.' : 'Enter your 6-digit code.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await verifyLockdownTwoFactor({ data: { code, mode: twoFactorMode } })
      if (result.ok) {
        finish(true)
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify that code.'))
    } finally {
      setBusy(false)
    }
  }

  const verifyPasskey = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const optionsResult = await getLockdownPasskeyOptions()
      if (!optionsResult.success) {
        handleFailureResult(optionsResult)
        return
      }
      let authResp: Record<string, unknown>
      try {
        authResp = await performNativePasskeyAuthentication(optionsResult.options)
      } catch (caught) {
        if (isPasskeyPromptCancelled(caught)) {
          setBusy(false)
          return
        }
        setError(errorMessage(caught, 'Passkey verification did not complete.'))
        return
      }
      const result = await verifyLockdownPasskey({
        data: { authResp, challengeToken: optionsResult.challengeToken },
      })
      if (result.ok) {
        finish(true)
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify your passkey.'))
    } finally {
      setBusy(false)
    }
  }

  const verifyMasterpass = async () => {
    if (busy) return
    if (!masterpass) {
      setError('Enter your master password.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await verifyLockdownMasterpass({ data: { password: masterpass } })
      if (result.ok) {
        setMasterpass('')
        finish(true)
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify your master password.'))
    } finally {
      setBusy(false)
    }
  }

  const sendEmailCode = async (channel: 'telegram' | 'email') => {
    if (busy || cooldownWait > 0 || resendWait > 0) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await requestLockdownEmailCode({ data: { channel } })
      if (!result.ok) {
        handleFailureResult(result)
        return
      }
      setEmailCodeSent(true)
      setEmailSentChannel(result.channel)
      if (typeof result.retryAfterSeconds === 'number') setResendWait(result.retryAfterSeconds)
      setNotice(
        result.channel === 'telegram'
          ? 'We sent a code to your Telegram.'
          : `We sent a code to ${status.email ?? 'your email'}.`,
      )
    } catch (caught) {
      setError(errorMessage(caught, 'Could not send a verification code.'))
    } finally {
      setBusy(false)
    }
  }

  const verifyEmailCode = async () => {
    if (busy) return
    if (!emailCode.trim()) {
      setError('Enter the code we sent you.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await verifyLockdownEmailCode({ data: { code: emailCode } })
      if (result.ok) {
        finish(true)
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify that code.'))
    } finally {
      setBusy(false)
    }
  }

  const selectMethod = (next: LockdownFactor) => {
    if (busy) return
    setMethod(next)
    setError(null)
    setNotice(null)
  }

  const blockedByWait = cooldownWait > 0

  const footer =
    method === 'two_factor' ? (
      <SidebarPrimaryButton
        onClick={() => void verifyTwoFactor()}
        disabled={busy || blockedByWait}
        className="w-full"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Unlock size={14} />}
        Unlock account
      </SidebarPrimaryButton>
    ) : method === 'passkey' ? (
      <SidebarPrimaryButton
        onClick={() => void verifyPasskey()}
        disabled={busy || blockedByWait}
        className="w-full"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Fingerprint size={14} />}
        Verify with passkey
      </SidebarPrimaryButton>
    ) : method === 'masterpass' ? (
      <SidebarPrimaryButton
        onClick={() => void verifyMasterpass()}
        disabled={busy || blockedByWait}
        className="w-full"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
        Unlock account
      </SidebarPrimaryButton>
    ) : method === 'email_code' ? (
      emailCodeSent ? (
        <SidebarPrimaryButton
          onClick={() => void verifyEmailCode()}
          disabled={busy || blockedByWait}
          className="w-full"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Unlock size={14} />}
          Verify code
        </SidebarPrimaryButton>
      ) : (
        <SidebarPrimaryButton
          onClick={() => void sendEmailCode(emailChannel)}
          disabled={busy || blockedByWait || resendWait > 0}
          className="w-full"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          {cooldownWait > 0
            ? `Try again in ${cooldownWait}s`
            : resendWait > 0
              ? `Resend in ${resendWait}s`
              : 'Send code'}
        </SidebarPrimaryButton>
      )
    ) : null

  return (
    <SidebarFrame
      icon={<Lock size={15} />}
      accent="#F43F5E"
      title="Unlock account"
      subtitle="Confirm it is you to turn lockdown off"
      onClose={onClose}
      footer={
        <>
          {footer}
          {error && <p className="text-[11px] leading-5 font-medium text-white">{error}</p>}
          {notice && <p className="text-[11px] leading-5 font-medium text-white">{notice}</p>}
          {cooldownWait > 0 && (
            <p className="text-[11px] leading-5 text-white">
              Too many attempts. You can try again in {cooldownWait} seconds.
            </p>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {availableMethods.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {availableMethods.map((factor) => (
              <button
                key={factor}
                type="button"
                onClick={() => selectMethod(factor)}
                disabled={busy}
                className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                  method === factor
                    ? 'border-[#818CF8]/50 bg-[#6366F1]/15 text-white'
                    : 'border-white/10 bg-[var(--ob-canvas)] text-white hover:border-white/25 hover:text-white'
                }`}
              >
                {FACTOR_LABELS[factor]}
              </button>
            ))}
          </div>
        )}

        {method === 'two_factor' && (
          <SidebarCard>
            <SidebarLabel>{twoFactorMode === 'backup' ? 'Backup code' : 'Authenticator code'}</SidebarLabel>
            <input
              value={twoFactorCode}
              onChange={(event) => setTwoFactorCode(event.target.value)}
              inputMode={twoFactorMode === 'backup' ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              autoFocus
              placeholder={twoFactorMode === 'backup' ? 'Enter a backup code' : '000000'}
              className={`${SIDEBAR_INPUT} mt-2 ${twoFactorMode === 'totp' ? 'tracking-[0.35em]' : ''}`}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void verifyTwoFactor()
              }}
            />
            <button
              type="button"
              onClick={() => {
                setTwoFactorMode((mode) => (mode === 'totp' ? 'backup' : 'totp'))
                setTwoFactorCode('')
                setError(null)
              }}
              disabled={busy}
              className="mt-2.5 cursor-pointer text-[11px] font-semibold text-white hover:text-white disabled:opacity-50"
            >
              {twoFactorMode === 'totp'
                ? 'Use a backup code instead'
                : 'Use an authenticator code instead'}
            </button>
          </SidebarCard>
        )}

        {method === 'passkey' && (
          <SidebarCard>
            <p className="text-xs leading-5 text-white">
              Verify with the passkey saved on this device or a security key.
            </p>
          </SidebarCard>
        )}

        {method === 'masterpass' && (
          <SidebarCard>
            <SidebarLabel>Master password</SidebarLabel>
            <input
              type="password"
              value={masterpass}
              onChange={(event) => setMasterpass(event.target.value)}
              autoComplete="current-password"
              autoFocus
              placeholder="Enter your master password"
              className={`${SIDEBAR_INPUT} mt-2`}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void verifyMasterpass()
              }}
            />
          </SidebarCard>
        )}

        {method === 'email_code' && (
          <>
            <SidebarCard>
              <SidebarLabel>Send code to</SidebarLabel>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEmailChannel('telegram')}
                  disabled={busy || !status.telegramAvailable}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    emailChannel === 'telegram' && status.telegramAvailable
                      ? 'border-[#818CF8]/50 bg-[#6366F1]/15 text-white'
                      : 'border-white/10 bg-[var(--ob-canvas)] text-white hover:border-white/25'
                  }`}
                >
                  <Smartphone size={13} />
                  Telegram
                </button>
                <button
                  type="button"
                  onClick={() => setEmailChannel('email')}
                  disabled={busy || !status.factors.emailCode}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    emailChannel === 'email'
                      ? 'border-[#818CF8]/50 bg-[#6366F1]/15 text-white'
                      : 'border-white/10 bg-[var(--ob-canvas)] text-white hover:border-white/25'
                  }`}
                >
                  <Mail size={13} />
                  Email
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-5 text-white">
                {emailChannel === 'telegram'
                  ? 'We will send the code to your connected Telegram chats.'
                  : `We will send the code to ${status.email ?? 'the email on your account'}.`}
              </p>
            </SidebarCard>
            {emailCodeSent && (
              <SidebarCard>
                <SidebarLabel>6-digit code</SidebarLabel>
                <input
                  value={emailCode}
                  onChange={(event) => setEmailCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  placeholder="000000"
                  className={`${SIDEBAR_INPUT} mt-2 tracking-[0.35em]`}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void verifyEmailCode()
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (emailSentChannel === 'telegram') {
                      setEmailChannel('email')
                    } else if (status.telegramAvailable) {
                      setEmailChannel('telegram')
                    }
                    setEmailCodeSent(false)
                    setEmailCode('')
                    setNotice(null)
                    setError(null)
                  }}
                  disabled={busy}
                  className="mt-2.5 cursor-pointer text-[11px] font-semibold text-white hover:text-white disabled:opacity-50"
                >
                  {emailSentChannel === 'telegram'
                    ? 'Send to email instead'
                    : status.telegramAvailable
                      ? 'Send to Telegram instead'
                      : 'Send another code'}
                </button>
              </SidebarCard>
            )}
          </>
        )}

        {method === null && (
          <SidebarCard>
            <p className="text-xs leading-5 text-white">
              No verification method is available on this account.
            </p>
          </SidebarCard>
        )}

        <SidebarGhostButton onClick={onClose} disabled={busy}>
          Cancel
        </SidebarGhostButton>
      </div>
    </SidebarFrame>
  )
}
