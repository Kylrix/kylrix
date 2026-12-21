import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Fingerprint, KeyRound, Mail, Send } from 'lucide-react'
import { authClient } from '../../lib/auth-client'
import { performNativePasskeyAuthentication } from '../../lib/webauthn-utils'
import {
  clearAccountTransitionPending,
  markAccountTransitionPending,
} from '../../lib/multi-account'
import { getAuthMethods } from '../../server/auth-methods'
import { checkEmailAuthStatus } from '../../server/auth-status'
import type { EmailAuthStatus } from '../../server/auth-status'
import {
  getPasskeyLoginOptions,
  getPasskeyLoginStrategy,
  verifyPasskeyLogin,
} from '../../server/passkeys'

export type AuthStep = 'initial' | 'email' | 'otp'
type Method = 'google' | 'github' | 'agentid' | 'passkey' | 'email'

const LAST_USED_KEY = 'kylrix:auth:last-used'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type PasskeySignInResult = {
  data?: { session?: unknown; user?: unknown; redirect?: boolean; url?: string } | null
  error?: { message?: string; code?: string; name?: string } | null
}

function authErrorText(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message || error.name
  if (typeof error === 'object') {
    const record = error as { message?: unknown; name?: unknown; code?: unknown }
    const parts = [record.message, record.name, record.code]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .map((part) => part.trim())
    return parts.join(' ')
  }
  return ''
}

function isPasskeyCancellation(error: unknown): boolean {
  if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'NotAllowedError')) {
    return true
  }
  const text = authErrorText(error).toLowerCase()
  return /cancel|not allowed|notallowed|dismiss|abort|not completed/.test(text)
}

function hasSignedOAuthQuery(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).has('sig')
}

async function continueOAuthLogin(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  try {
    const response = await fetch('/api/auth/oauth2/continue', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        postLogin: true,
        oauth_query: window.location.search,
      }),
    })
    const data = (await response.json().catch(() => null)) as
      | { url?: string; redirect_uri?: string; redirectUrl?: string }
      | null
    const url = data?.url || data?.redirect_uri || data?.redirectUrl
    if (response.ok && url) {
      window.location.assign(url)
      return true
    }
  } catch {
    // Navigation may already be in progress from the auth response hook.
  }
  return false
}

const GOOGLE_ICON = (
  <svg width="20" height="20" viewBox="0 0 24 24" className="shrink-0">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
)

const GITHUB_ICON = (
  <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24" className="shrink-0">
    <path
      fillRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      clipRule="evenodd"
    />
  </svg>
)

function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <span
      className={`animate-spin rounded-full border-b-2 border-current ${className}`}
      aria-hidden
    />
  )
}

function LastUsedChip({ method, lastUsed }: { method: Method; lastUsed: Method | null }) {
  if (lastUsed !== method) return null
  return (
    <span className="text-[10px] font-black uppercase tracking-wider">Last Used</span>
  )
}

function rowClass(isLastUsed: boolean, base: string) {
  return `w-full flex items-center justify-between px-5 rounded-2xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
    isLastUsed
      ? 'h-[60px] border-white/35 bg-[var(--ob-canvas)] shadow-lg shadow-white/5'
      : `h-[52px] border-white/12 bg-[var(--ob-canvas)] ${base}`
  }`
}

export function AuthForm({
  step,
  onStepChange,
  onSuccess,
  initialEmail,
  isAddAccount = false,
}: {
  step: AuthStep
  onStepChange: (step: AuthStep) => void
  onSuccess?: () => void
  initialEmail?: string
  isAddAccount?: boolean
}) {
  const router = useRouter()
  const [email, setEmail] = useState(initialEmail ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [otp, setOtp] = useState('')
  const [otpChannel, setOtpChannel] = useState<'email' | 'telegram'>('email')
  const [status, setStatus] = useState<EmailAuthStatus | null>(null)
  const [checkingEmail, setCheckingEmail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadingMethod, setLoadingMethod] = useState<Method | null>(null)
  const [passkeyAvailable, setPasskeyAvailable] = useState(false)
  const [providers, setProviders] = useState({ google: false, github: false, agentid: false })
  const [lastUsed, setLastUsed] = useState<Method | null>(null)

  useEffect(() => {
    setPasskeyAvailable(typeof window !== 'undefined' && 'PublicKeyCredential' in window)
    const stored = window.localStorage.getItem(LAST_USED_KEY)
    if (stored) setLastUsed(stored as Method)
    let cancelled = false
    void getAuthMethods()
      .then((methods) => {
        if (!cancelled) setProviders(methods)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail)
  }, [initialEmail])

  useEffect(() => {
    setError(null)
    if (step !== 'otp') setOtp('')
  }, [step])

  useEffect(() => {
    setError(null)
    if (step === 'initial') {
      setStatus(null)
      setCheckingEmail(false)
      setPassword('')
      return
    }
    if (step !== 'email') return

    const emailTrimmed = email.trim()
    if (!EMAIL_PATTERN.test(emailTrimmed)) {
      setStatus(null)
      setPassword('')
      setCheckingEmail(false)
      return
    }

    setStatus(null)
    setPassword('')
    setCheckingEmail(true)
    let active = true
    const timer = setTimeout(() => {
      void checkEmailAuthStatus({ data: { email: emailTrimmed } })
        .then((res) => {
          if (!active) return
          if (res.success) {
            setStatus(res)
            setOtpChannel(res.exists && res.telegramAvailable ? 'telegram' : 'email')
          } else {
            setStatus(null)
          }
        })
        .catch(() => {
          if (active) setStatus(null)
        })
        .finally(() => {
          if (active) setCheckingEmail(false)
        })
    }, 400)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [email, step])

  const rememberMethod = useCallback((method: Method) => {
    window.localStorage.setItem(LAST_USED_KEY, method)
    setLastUsed(method)
  }, [])

  const finish = useCallback(async () => {
    if (hasSignedOAuthQuery()) {
      await continueOAuthLogin()
      return
    }
    if (isAddAccount) {
      onSuccess?.()
      return
    }
    window.dispatchEvent(new Event('kylrix:auth:login'))
    await router.invalidate()
    onSuccess?.()
  }, [router, onSuccess, isAddAccount])

  const signInWithSocial = async (provider: 'google' | 'github' | 'agentid') => {
    setError(null)
    setLoadingMethod(provider)
    try {
      rememberMethod(provider)
      markAccountTransitionPending()
      const preservePath =
        isAddAccount || /^\/(?:workspace|join)\//.test(window.location.pathname)
      const callbackPath = preservePath
        ? `${window.location.pathname}${window.location.search}`
        : '/app'
      const result = await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}${callbackPath}`,
      })
      if (result.error) {
        clearAccountTransitionPending()
        setError(result.error.message || 'Could not start that sign-in.')
        setLoadingMethod(null)
      }
    } catch (caught) {
      clearAccountTransitionPending()
      setError(caught instanceof Error ? caught.message : 'Could not start that sign-in.')
      setLoadingMethod(null)
    }
  }

  const signInWithPasskey = async () => {
    setError(null)
    setLoadingMethod('passkey')
    try {
      const strategy = await getPasskeyLoginStrategy({ data: {} }).catch(() => null)
      if (!strategy || !strategy.success) {
        setError('Could not check your passkeys. Try again or sign in another way.')
        return
      }

      if (strategy.native) {
        const result = (await authClient.signIn.passkey({
          autoFill: false,
          returnWebAuthnResponse: true,
        })) as unknown as PasskeySignInResult
        if (result.error) {
          if (isPasskeyCancellation(result.error)) return
          setError(
            authErrorText(result.error) ||
              'That passkey did not work. Try again or sign in with your email.',
          )
          return
        }
        if (!result.data?.session && !result.data?.user && !result.data?.redirect && !result.data?.url) {
          setError('Passkey sign-in did not complete. Try again or sign in with your email.')
          return
        }
        rememberMethod('passkey')
        await finish()
        return
      }

      if (strategy.eligibleCount === 0) {
        setError('No passkeys are registered. Sign in with email first, then add one.')
        return
      }

      const hostname = window.location.hostname
      const hostHeader = window.location.host
      const optionsResult = await getPasskeyLoginOptions({ data: { hostname, hostHeader } })
      if (!optionsResult.success) {
        setError(optionsResult.error || 'Could not start passkey sign-in.')
        return
      }

      let authResp: Record<string, unknown>
      try {
        authResp = await performNativePasskeyAuthentication(optionsResult.options)
      } catch (caught) {
        if (isPasskeyCancellation(caught)) return
        setError(caught instanceof Error ? caught.message : 'Passkey sign-in did not complete.')
        return
      }

      const verified = await verifyPasskeyLogin({
        data: {
          authResp,
          challengeToken: optionsResult.challengeToken,
          hostname,
          hostHeader,
        },
      })
      if (!verified.success) {
        setError(
          verified.error || 'That passkey did not work. Try again or sign in with your email.',
        )
        return
      }

      rememberMethod('passkey')
      await finish()
    } catch (caught) {
      if (isPasskeyCancellation(caught)) return
      setError(caught instanceof Error ? caught.message : 'Passkey sign-in did not complete.')
    } finally {
      setLoadingMethod(null)
    }
  }

  const canUsePasswordSignin =
    status?.exists === true &&
    status.emailPasswordSignin &&
    (status.vaultSynced || (status.hasPassword && !status.hasMasterpass))
  const showPasswordField = Boolean(status && !status.passwordless && canUsePasswordSignin)
  const canSendTelegram = status?.exists === true && status.telegramAvailable
  const passwordPlaceholder = status?.vaultSynced
    ? 'Enter your vault password'
    : 'Enter your account password'

  const sendOtp = async (requestedChannel: 'email' | 'telegram') => {
    const cleanEmail = email.trim()
    if (!cleanEmail || busy) return
    const channel = requestedChannel === 'telegram' && canSendTelegram ? 'telegram' : 'email'
    setError(null)
    setBusy(true)
    try {
      const result = await authClient.emailOtp.sendVerificationOtp(
        { email: cleanEmail, type: 'sign-in' },
        { headers: { 'x-kylrix-otp-channel': channel } },
      )
      if (result.error) {
        setError(result.error.message || 'Failed to send login code')
        return
      }
      setOtpChannel(channel)
      setOtp('')
      onStepChange('otp')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to send login code')
    } finally {
      setBusy(false)
    }
  }

  const verifyOtp = useCallback(
    async (code: string) => {
      if (!code || code.length < 6 || busy) return
      setError(null)
      setBusy(true)
      try {
        const result = await authClient.signIn.emailOtp({ email: email.trim(), otp: code })
        if (result.error) {
          setError(result.error.message || 'Invalid code')
          setOtp('')
          return
        }
        rememberMethod('email')
        await finish()
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Invalid code')
        setOtp('')
      } finally {
        setBusy(false)
      }
    },
    [busy, email, finish, rememberMethod],
  )

  useEffect(() => {
    if (step === 'otp' && otp.length === 6) {
      void verifyOtp(otp)
    }
  }, [otp, step, verifyOtp])

  const submitEmailStep = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!showPasswordField) {
      await sendOtp('email')
      return
    }
    if (!email.trim() || !password) return
    setError(null)
    setBusy(true)
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password })
      if (result.error) {
        setError(result.error.message || 'Incorrect email or password. Try a one-time code instead.')
        return
      }
      rememberMethod('email')
      await finish()
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Incorrect email or password. Try a one-time code instead.',
      )
    } finally {
      setBusy(false)
    }
  }

  const disabled = busy || loadingMethod !== null

  if (step === 'initial') {
    return (
      <div className="space-y-4">
        {providers.google && (
          <button
            type="button"
            onClick={() => void signInWithSocial('google')}
            disabled={disabled}
            className={rowClass(lastUsed === 'google', 'hover:border-white/30')}
            style={{ backgroundColor: 'var(--ob-inverse-bg)', color: 'var(--ob-inverse-fg)' }}
          >
            <div className="flex items-center gap-3 text-sm font-extrabold">
              {loadingMethod === 'google' ? <Spinner /> : GOOGLE_ICON}
              <span>Continue with Google</span>
            </div>
            <LastUsedChip method="google" lastUsed={lastUsed} />
          </button>
        )}

        {providers.github && (
          <button
            type="button"
            onClick={() => void signInWithSocial('github')}
            disabled={disabled}
            className={rowClass(lastUsed === 'github', 'hover:border-white/30')}
            style={{ backgroundColor: 'var(--ob-inverse-bg)', color: 'var(--ob-inverse-fg)' }}
          >
            <div className="flex items-center gap-3 text-sm font-extrabold">
              {loadingMethod === 'github' ? <Spinner /> : GITHUB_ICON}
              <span>Continue with GitHub</span>
            </div>
            <LastUsedChip method="github" lastUsed={lastUsed} />
          </button>
        )}

        {passkeyAvailable && (
          <button
            type="button"
            onClick={signInWithPasskey}
            disabled={disabled}
            className={rowClass(lastUsed === 'passkey', 'hover:border-white/30')}
          >
            <div className="flex items-center gap-3 text-sm font-extrabold text-white">
              {loadingMethod === 'passkey' ? (
                <Spinner className="h-[18px] w-[18px]" />
              ) : (
                <Fingerprint className="h-[18px] w-[18px] shrink-0 text-white" />
              )}
              <span>Continue with Passkey</span>
            </div>
            <LastUsedChip method="passkey" lastUsed={lastUsed} />
          </button>
        )}

        {providers.agentid && (
          <button
            type="button"
            onClick={() => void signInWithSocial('agentid')}
            disabled={disabled}
            className={rowClass(lastUsed === 'agentid', 'hover:border-white/30')}
          >
            <div className="flex items-center gap-3 text-sm font-extrabold text-white">
              {loadingMethod === 'agentid' ? (
                <Spinner />
              ) : (
                <img
                  src="/brand/agentid-white.svg"
                  alt=""
                  width={20}
                  height={20}
                  className="h-5 w-auto shrink-0"
                />
              )}
              <span>Continue with AgentID</span>
            </div>
            <LastUsedChip method="agentid" lastUsed={lastUsed} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setError(null)
            onStepChange('email')
          }}
          disabled={disabled}
          className={rowClass(lastUsed === 'email', 'hover:border-white/30')}
        >
          <div className="flex items-center gap-3 text-sm font-extrabold text-white">
            <Mail className="h-[18px] w-[18px] shrink-0 text-white" />
            <span>Continue with Email</span>
          </div>
          <LastUsedChip method="email" lastUsed={lastUsed} />
        </button>

        {error && <ErrorBanner error={error} />}
      </div>
    )
  }

  if (step === 'email') {
    return (
      <form onSubmit={(event) => void submitEmailStep(event)} className="space-y-4">
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center">
            <Mail className="h-[18px] w-[18px] text-white" />
          </div>
          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
            required
            autoFocus
            autoComplete="email"
            className="w-full rounded-xl border border-white/12 bg-[var(--ob-canvas)] py-3 pr-10 pl-11 text-sm font-semibold text-white transition-all placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1] focus:outline-none"
          />
          {checkingEmail && (
            <div className="absolute inset-y-0 right-4 flex items-center">
              <Spinner className="h-4 w-4 border-[#6366F1]" />
            </div>
          )}
        </div>

        {showPasswordField && (
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center">
              <KeyRound className="h-4 w-4 text-white" />
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder={passwordPlaceholder}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
              required
              autoFocus
              autoComplete="current-password"
              className="w-full rounded-xl border border-white/12 bg-[var(--ob-canvas)] py-3 pr-12 pl-11 text-sm font-semibold text-white transition-all placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-4 flex items-center text-xs text-white transition-colors hover:text-white"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        )}

        {showPasswordField ? (
          <>
            <button
              type="submit"
              disabled={busy || !email || !password}
              className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-xl bg-[var(--ob-inverse-bg)] text-sm font-black text-[var(--ob-inverse-fg)] transition-all hover:brightness-95 disabled:opacity-50"
            >
              {busy ? <Spinner className="h-5 w-5" /> : 'Sign in with password'}
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--ob-line)]" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-white">
                or use a one-time code
              </span>
              <div className="h-px flex-1 bg-[var(--ob-line)]" />
            </div>

            <div className={`grid gap-2 ${canSendTelegram ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={() => void sendOtp('email')}
                disabled={busy || !email}
                className="flex h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[var(--ob-canvas)] text-xs font-extrabold text-white transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
              >
                <Mail className="h-4 w-4" />
                <span>Email code</span>
              </button>
              {canSendTelegram && (
                <button
                  type="button"
                  onClick={() => void sendOtp('telegram')}
                  disabled={busy || !email}
                  className="flex h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[var(--ob-canvas)] text-xs font-extrabold text-white transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>Telegram code</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <button
              type="submit"
              disabled={busy || !email}
              className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--ob-inverse-bg)] text-sm font-black text-[var(--ob-inverse-fg)] transition-all hover:brightness-95 disabled:opacity-50"
            >
              {busy ? (
                <Spinner className="h-5 w-5" />
              ) : (
                <>
                  <Mail className="h-[18px] w-[18px]" />
                  <span>Email me a code</span>
                </>
              )}
            </button>
            {canSendTelegram && (
              <button
                type="button"
                onClick={() => void sendOtp('telegram')}
                disabled={busy || !email}
                className="flex h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[var(--ob-canvas)] text-xs font-extrabold text-white transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>Send code to Telegram instead</span>
              </button>
            )}
          </>
        )}

        {status && status.exists === false && (
          <p className="m-0 text-center text-[11px] leading-relaxed text-white">
            New here? We&apos;ll create your account after you verify the code.
          </p>
        )}

        {error && <ErrorBanner error={error} />}
      </form>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-center text-xs leading-relaxed text-white">
        {otpChannel === 'telegram' ? (
          <>We sent a 6-digit code to your Telegram.</>
        ) : (
          <>
            We sent a 6-digit code to <strong className="text-white">{email}</strong>
          </>
        )}
      </p>
      <input
        type="text"
        inputMode="numeric"
        placeholder="000000"
        value={otp}
        onChange={(event) => setOtp(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
        disabled={busy}
        autoFocus
        className="w-full rounded-xl border border-white/12 bg-[var(--ob-canvas)] px-4 py-4 text-center text-2xl font-black tracking-[0.5em] text-white transition-all focus:border-[#6366F1] focus:outline-none"
      />
      {busy && (
        <div className="flex items-center justify-center py-2">
          <Spinner className="h-6 w-6 border-[#6366F1]" />
        </div>
      )}
      {error && <ErrorBanner error={error} />}
      {!busy && (
        <div className={`grid gap-2 ${canSendTelegram ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button
            type="button"
            onClick={() => void sendOtp('email')}
            disabled={!email}
            className="flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[var(--ob-canvas)] text-[11px] font-bold text-white transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>New email code</span>
          </button>
          {canSendTelegram && (
            <button
              type="button"
              onClick={() => void sendOtp('telegram')}
              disabled={!email}
              className="flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[var(--ob-canvas)] text-[11px] font-bold text-white transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>New Telegram code</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ErrorBanner({ error }: { error: string }) {
  return (
    <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm font-semibold text-white">
      <span className="mb-1 block text-base font-black">Authentication Error</span>
      {error}
    </div>
  )
}
