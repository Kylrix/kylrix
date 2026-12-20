import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import {
  SIDEBAR_INPUT,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  getAuthorizeGatePasskeyOptions,
  getAuthorizeGateStatus,
  requestAuthorizeGateCode,
  verifyAuthorizeGateCode,
  verifyAuthorizeGateMasterpass,
  verifyAuthorizeGatePasskey,
  verifyAuthorizeGateTwoFactor,
} from '../../server/authorize-gate'
import type {
  AuthorizeGateMethod,
  AuthorizeGateStatus,
} from '../../server/authorize-gate'
import {
  isWebAuthnSupported,
  performNativePasskeyAuthentication,
} from '../../lib/webauthn-utils'

const METHOD_ORDER: AuthorizeGateMethod[] = [
  'passkey',
  'masterpass',
  'two_factor',
  'telegram_code',
  'email_code',
]

const METHOD_LABELS: Record<AuthorizeGateMethod, string> = {
  passkey: 'Passkey',
  masterpass: 'Master password',
  two_factor: 'Authenticator app',
  telegram_code: 'Telegram code',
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

function methodAvailable(
  method: AuthorizeGateMethod,
  status: AuthorizeGateStatus,
  webAuthn: boolean,
): boolean {
  if (method === 'passkey') return status.factors.passkey && webAuthn
  if (method === 'masterpass') return status.factors.masterpass
  if (method === 'two_factor') return status.factors.twoFactor
  if (method === 'telegram_code') return status.factors.telegramCode
  return status.factors.emailCode
}

export function AuthorizeGate({
  open,
  clientName,
  onClose,
  onVerified,
}: {
  open: boolean
  clientName?: string | null
  onClose: () => void
  onVerified: () => void
}) {
  useSidebarPanel(open, {
    key: 'authorize-gate',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 78,
    onClose,
    render: () => (
      <AuthorizeGateDrawer
        clientName={clientName}
        onClose={onClose}
        onVerified={onVerified}
      />
    ),
  })
  return null
}

function AuthorizeGateDrawer({
  clientName,
  onClose,
  onVerified,
}: {
  clientName?: string | null
  onClose: () => void
  onVerified: () => void
}) {
  const [status, setStatus] = useState<AuthorizeGateStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [method, setMethod] = useState<AuthorizeGateMethod | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [cooldownWait, setCooldownWait] = useState(0)
  const [resendWait, setResendWait] = useState(0)

  const [twoFactorMode, setTwoFactorMode] = useState<'totp' | 'backup'>('totp')
  const [twoFactorCode, setTwoFactorCode] = useState('')
  const [masterpass, setMasterpass] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [sentChannel, setSentChannel] = useState<'telegram' | 'email' | null>(null)
  const [gateCode, setGateCode] = useState('')

  const onVerifiedRef = useRef(onVerified)
  onVerifiedRef.current = onVerified
  const notifiedFreshRef = useRef(false)
  const webAuthn = useMemo(() => isWebAuthnSupported(), [])

  const loadStatus = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const next = await getAuthorizeGateStatus()
      setStatus(next)
      setCooldownWait(next.retryAfterSeconds)
      if (next.authenticated && next.fresh && !notifiedFreshRef.current) {
        notifiedFreshRef.current = true
        onVerifiedRef.current()
      }
      return next
    } catch (caught) {
      setLoadError(errorMessage(caught, 'Could not load verification options.'))
      return null
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadStatus()
  }, [])

  const availableMethods = useMemo(() => {
    if (!status?.authenticated) return []
    return METHOD_ORDER.filter((candidate) =>
      methodAvailable(candidate, status, webAuthn),
    )
  }, [status, webAuthn])

  useEffect(() => {
    if (!status) return
    setMethod((previous) =>
      previous && availableMethods.includes(previous) ? previous : (availableMethods[0] ?? null),
    )
  }, [status, availableMethods])

  const countingDown = cooldownWait > 0 || resendWait > 0
  useEffect(() => {
    if (!countingDown) return
    const timer = window.setInterval(() => {
      setCooldownWait((value) => (value > 0 ? value - 1 : 0))
      setResendWait((value) => (value > 0 ? value - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [countingDown])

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

  const verified = () => {
    setError(null)
    setNotice(null)
    notifiedFreshRef.current = true
    onVerifiedRef.current()
  }

  const verifyPasskey = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const optionsResult = await getAuthorizeGatePasskeyOptions()
      if (!optionsResult.success) {
        handleFailureResult(optionsResult)
        return
      }
      let authResp: Record<string, unknown>
      try {
        authResp = await performNativePasskeyAuthentication(optionsResult.options)
      } catch (caught) {
        if (isPasskeyPromptCancelled(caught)) return
        setError(errorMessage(caught, 'Passkey verification did not complete.'))
        return
      }
      const result = await verifyAuthorizeGatePasskey({
        data: { authResp, challengeToken: optionsResult.challengeToken },
      })
      if (result.ok) {
        verified()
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
      const result = await verifyAuthorizeGateMasterpass({ data: { password: masterpass } })
      if (result.ok) {
        setMasterpass('')
        verified()
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify your master password.'))
    } finally {
      setBusy(false)
    }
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
      const result = await verifyAuthorizeGateTwoFactor({ data: { code, mode: twoFactorMode } })
      if (result.ok) {
        verified()
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify that code.'))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = async (channel: 'telegram' | 'email') => {
    if (busy || cooldownWait > 0 || resendWait > 0) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await requestAuthorizeGateCode({ data: { channel } })
      if (!result.ok) {
        handleFailureResult(result)
        return
      }
      setCodeSent(true)
      setSentChannel(result.channel)
      if (typeof result.retryAfterSeconds === 'number') setResendWait(result.retryAfterSeconds)
      setNotice(
        result.channel === 'telegram'
          ? 'We sent a code to your Telegram.'
          : `We sent a code to ${status?.email ?? 'your email'}.`,
      )
    } catch (caught) {
      setError(errorMessage(caught, 'Could not send a verification code.'))
    } finally {
      setBusy(false)
    }
  }

  const verifyCode = async () => {
    if (busy) return
    if (!gateCode.trim()) {
      setError('Enter the code we sent you.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await verifyAuthorizeGateCode({ data: { code: gateCode } })
      if (result.ok) {
        verified()
        return
      }
      handleFailureResult(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not verify that code.'))
    } finally {
      setBusy(false)
    }
  }

  const selectMethod = (next: AuthorizeGateMethod) => {
    if (busy) return
    setMethod(next)
    setError(null)
    setNotice(null)
    setCodeSent(false)
    setSentChannel(null)
    setGateCode('')
  }

  const blockedByWait = cooldownWait > 0
  const codeMethod = method === 'telegram_code' || method === 'email_code'
  const channelForMethod: 'telegram' | 'email' = method === 'email_code' ? 'email' : 'telegram'

  const footer = loading ? null : method === 'passkey' ? (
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
      Confirm with master password
    </SidebarPrimaryButton>
  ) : method === 'two_factor' ? (
    <SidebarPrimaryButton
      onClick={() => void verifyTwoFactor()}
      disabled={busy || blockedByWait}
      className="w-full"
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
      Confirm authorization
    </SidebarPrimaryButton>
  ) : codeMethod ? (
    codeSent && sentChannel === channelForMethod ? (
      <SidebarPrimaryButton
        onClick={() => void verifyCode()}
        disabled={busy || blockedByWait}
        className="w-full"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        Verify code
      </SidebarPrimaryButton>
    ) : (
      <SidebarPrimaryButton
        onClick={() => void sendCode(channelForMethod)}
        disabled={busy || blockedByWait || resendWait > 0}
        className="w-full"
      >
        {busy ? (
          <Loader2 size={14} className="animate-spin" />
        ) : channelForMethod === 'telegram' ? (
          <Smartphone size={14} />
        ) : (
          <Mail size={14} />
        )}
        {cooldownWait > 0
          ? `Try again in ${cooldownWait}s`
          : resendWait > 0
            ? `Resend in ${resendWait}s`
            : channelForMethod === 'telegram'
              ? 'Send code to Telegram'
              : 'Send code by email'}
      </SidebarPrimaryButton>
    )
  ) : null

  return (
    <SidebarFrame
      icon={<Lock size={15} />}
      accent="#6366F1"
      title="Confirm authorization"
      subtitle={
        clientName
          ? `Confirm it is you to authorize ${clientName}`
          : 'Confirm it is you to authorize this client'
      }
      onClose={busy ? undefined : onClose}
      footer={
        <>
          {footer}
          {error && <p className="text-[11px] leading-5 font-medium text-rose-400">{error}</p>}
          {notice && <p className="text-[11px] leading-5 font-medium text-emerald-400">{notice}</p>}
          {cooldownWait > 0 && (
            <p className="text-[11px] leading-5 text-white/40">
              Too many attempts. You can try again in {cooldownWait} seconds.
            </p>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <SidebarCard>
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#818CF8]/30 bg-[#6366F1]/10 text-[#A5B4FC]">
              <ShieldCheck size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs leading-5 text-white/75">
                A client wants to access your Kylrix account. Confirm with a verification method
                saved on this account.
              </p>
              <p className="mt-1 text-[11px] leading-5 text-white/40">
                You will not be asked again for 2 hours on this browser session.
              </p>
            </div>
          </div>
        </SidebarCard>

        {loading ? (
          <SidebarCard>
            <p className="flex items-center gap-2 text-xs text-white/60">
              <Loader2 size={13} className="animate-spin" />
              Checking available verification methods…
            </p>
          </SidebarCard>
        ) : loadError && !status ? (
          <SidebarCard>
            <p className="text-xs leading-5 font-medium text-rose-400">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadStatus()}
              className="mt-2.5 cursor-pointer text-[11px] font-semibold text-[#A5B4FC] hover:text-white"
            >
              Try again
            </button>
          </SidebarCard>
        ) : !status?.authenticated ? (
          <SidebarCard>
            <p className="text-xs leading-5 text-white/60">
              Sign in on this browser to confirm authorization.
            </p>
          </SidebarCard>
        ) : availableMethods.length === 0 ? (
          <SidebarCard>
            <p className="text-xs leading-5 text-rose-400">
              No verification method is available on this account. Add a passkey, master password,
              authenticator, Telegram, or email factor first.
            </p>
          </SidebarCard>
        ) : (
          <>
            {availableMethods.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {availableMethods.map((candidate) => (
                  <button
                    key={candidate}
                    type="button"
                    onClick={() => selectMethod(candidate)}
                    disabled={busy}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                      method === candidate
                        ? 'border-[#818CF8]/50 bg-[#6366F1]/15 text-[#A5B4FC]'
                        : 'border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {METHOD_LABELS[candidate]}
                  </button>
                ))}
              </div>
            )}

            {method === 'passkey' && (
              <SidebarCard>
                <SidebarLabel>Passkey</SidebarLabel>
                <p className="mt-2 text-xs leading-5 text-white/65">
                  Use the passkey saved on this device or a security key to confirm this client
                  authorization.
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

            {method === 'two_factor' && (
              <SidebarCard>
                <SidebarLabel>
                  {twoFactorMode === 'backup' ? 'Backup code' : 'Authenticator code'}
                </SidebarLabel>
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
                  className="mt-2.5 cursor-pointer text-[11px] font-semibold text-[#A5B4FC] hover:text-white disabled:opacity-50"
                >
                  {twoFactorMode === 'totp'
                    ? 'Use a backup code instead'
                    : 'Use an authenticator code instead'}
                </button>
              </SidebarCard>
            )}

            {method === 'telegram_code' && (
              <>
                <SidebarCard>
                  <SidebarLabel>Telegram code</SidebarLabel>
                  <p className="mt-2 text-[11px] leading-5 text-white/50">
                    We will send a 6-digit code to your connected Telegram chats. It expires in 10
                    minutes.
                  </p>
                </SidebarCard>
                {codeSent && sentChannel === 'telegram' && (
                  <SidebarCard>
                    <SidebarLabel>6-digit code</SidebarLabel>
                    <input
                      value={gateCode}
                      onChange={(event) => setGateCode(event.target.value)}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={6}
                      placeholder="000000"
                      className={`${SIDEBAR_INPUT} mt-2 tracking-[0.35em]`}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void verifyCode()
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void sendCode('telegram')}
                      disabled={busy || resendWait > 0 || cooldownWait > 0}
                      className="mt-2.5 cursor-pointer text-[11px] font-semibold text-[#A5B4FC] hover:text-white disabled:opacity-50"
                    >
                      {resendWait > 0 ? `Resend in ${resendWait}s` : 'Resend code'}
                    </button>
                  </SidebarCard>
                )}
              </>
            )}

            {method === 'email_code' && (
              <>
                <SidebarCard>
                  <SidebarLabel>Email code</SidebarLabel>
                  <p className="mt-2 text-[11px] leading-5 text-white/50">
                    We will send a 6-digit code to{' '}
                    <span className="font-semibold text-white/75">
                      {status.email ?? 'the email on your account'}
                    </span>
                    . It expires in 10 minutes.
                  </p>
                </SidebarCard>
                {codeSent && sentChannel === 'email' && (
                  <SidebarCard>
                    <SidebarLabel>6-digit code</SidebarLabel>
                    <input
                      value={gateCode}
                      onChange={(event) => setGateCode(event.target.value)}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={6}
                      placeholder="000000"
                      className={`${SIDEBAR_INPUT} mt-2 tracking-[0.35em]`}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void verifyCode()
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void sendCode('email')}
                      disabled={busy || resendWait > 0 || cooldownWait > 0}
                      className="mt-2.5 cursor-pointer text-[11px] font-semibold text-[#A5B4FC] hover:text-white disabled:opacity-50"
                    >
                      {resendWait > 0 ? `Resend in ${resendWait}s` : 'Resend code'}
                    </button>
                  </SidebarCard>
                )}
              </>
            )}
          </>
        )}

        <SidebarGhostButton onClick={onClose} disabled={busy}>
          Cancel
        </SidebarGhostButton>
      </div>
    </SidebarFrame>
  )
}
