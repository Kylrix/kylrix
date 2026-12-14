import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Fingerprint, KeyRound, Mail, UserRound } from 'lucide-react'
import { authClient } from '../../lib/auth-client'
import { getAuthMethods } from '../../server/auth-methods'

export type AuthStep = 'initial' | 'email'
type Mode = 'signin' | 'signup'
type Method = 'google' | 'github' | 'agentid' | 'passkey' | 'email'

const LAST_USED_KEY = 'kylrix:auth:last-used'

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
    <span className="text-[10px] font-black uppercase tracking-wider opacity-60">Last Used</span>
  )
}

function rowClass(isLastUsed: boolean, base: string) {
  return `w-full flex items-center justify-between px-5 rounded-2xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
    isLastUsed
      ? 'h-[60px] border-white/30 bg-white/5 shadow-lg shadow-white/5'
      : `h-[52px] border-[#34322F] ${base}`
  }`
}

export function AuthForm({
  step,
  onStepChange,
  onSuccess,
}: {
  step: AuthStep
  onStepChange: (step: AuthStep) => void
  onSuccess?: () => void
}) {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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

  const rememberMethod = (method: Method) => {
    window.localStorage.setItem(LAST_USED_KEY, method)
    setLastUsed(method)
  }

  const finish = async () => {
    await router.invalidate()
    onSuccess?.()
  }

  const signInWithSocial = async (provider: 'google' | 'github' | 'agentid') => {
    setError(null)
    setLoadingMethod(provider)
    try {
      rememberMethod(provider)
      const result = await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}/app`,
      })
      if (result.error) {
        setError(result.error.message || 'Could not start that sign-in.')
        setLoadingMethod(null)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start that sign-in.')
      setLoadingMethod(null)
    }
  }

  const signInWithPasskey = async () => {
    setError(null)
    setLoadingMethod('passkey')
    try {
      const result = await authClient.signIn.passkey({ autoFill: false })
      if (result.error) {
        setError(
          result.error.message ||
            'That passkey did not work. Try again or sign in with your email.',
        )
        return
      }
      rememberMethod('passkey')
      await finish()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Passkey sign-in did not complete.')
    } finally {
      setLoadingMethod(null)
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const result =
        mode === 'signin'
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({
              email,
              password,
              name: name.trim() || username.trim(),
              username: username.trim() || undefined,
            })

      if (result.error) {
        setError(result.error.message || 'Something went wrong. Please try again.')
        return
      }

      rememberMethod('email')
      await finish()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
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
            className={rowClass(lastUsed === 'google', 'hover:bg-white/[0.04] hover:border-white/20')}
            style={{ backgroundColor: '#FFFFFF', color: '#161412' }}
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
            className={rowClass(lastUsed === 'github', 'hover:bg-white/[0.04] hover:border-white/20')}
            style={{ backgroundColor: '#24292F', color: '#FFFFFF' }}
          >
            <div className="flex items-center gap-3 text-sm font-extrabold">
              {loadingMethod === 'github' ? <Spinner /> : GITHUB_ICON}
              <span>Continue with GitHub</span>
            </div>
            <LastUsedChip method="github" lastUsed={lastUsed} />
          </button>
        )}

        {providers.agentid && (
          <button
            type="button"
            onClick={() => void signInWithSocial('agentid')}
            disabled={disabled}
            className={rowClass(lastUsed === 'agentid', 'hover:bg-white/[0.08] hover:border-white/20')}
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

        {passkeyAvailable && (
          <button
            type="button"
            onClick={signInWithPasskey}
            disabled={disabled}
            className={rowClass(lastUsed === 'passkey', 'bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/20')}
          >
            <div className="flex items-center gap-3 text-sm font-extrabold text-white">
              {loadingMethod === 'passkey' ? (
                <Spinner className="h-[18px] w-[18px]" />
              ) : (
                <Fingerprint className="h-[18px] w-[18px] shrink-0 text-white/40" />
              )}
              <span>Continue with Passkey</span>
            </div>
            <LastUsedChip method="passkey" lastUsed={lastUsed} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setError(null)
            onStepChange('email')
          }}
          disabled={disabled}
          className={rowClass(lastUsed === 'email', 'bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/20')}
        >
          <div className="flex items-center gap-3 text-sm font-extrabold text-white">
            <Mail className="h-[18px] w-[18px] shrink-0 text-white/40" />
            <span>Continue with Email</span>
          </div>
          <LastUsedChip method="email" lastUsed={lastUsed} />
        </button>

        {error && <ErrorBanner error={error} />}
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === 'signup' && (
        <>
          <IconInput
            icon={<UserRound className="h-4 w-4" />}
            type="text"
            placeholder="Your name"
            value={name}
            onChange={setName}
            autoComplete="name"
            required
          />
          <IconInput
            icon={<UserRound className="h-4 w-4" />}
            type="text"
            placeholder="username"
            value={username}
            onChange={setUsername}
            autoComplete="username"
          />
        </>
      )}

      <IconInput
        icon={<Mail className="h-[18px] w-[18px]" />}
        type="email"
        placeholder="Enter your email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        autoFocus
        required
      />

      <div className="relative">
        <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center">
          <KeyRound className="h-4 w-4 text-white/30" />
        </div>
        <input
          type={showPassword ? 'text' : 'password'}
          placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={busy}
          required
          minLength={8}
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          className="w-full rounded-xl border border-[#34322F] bg-[#0A0908] py-3 pr-12 pl-11 text-sm font-semibold text-white transition-all placeholder:text-white/30 focus:border-[#6366F1] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setShowPassword(!showPassword)}
          className="absolute inset-y-0 right-4 flex items-center text-xs text-white/40 transition-colors hover:text-white"
        >
          {showPassword ? 'Hide' : 'Show'}
        </button>
      </div>

      {error && <ErrorBanner error={error} />}

      <button
        type="submit"
        disabled={disabled || !email || !password}
        className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-xl bg-white text-sm font-black text-black transition-all hover:bg-white/90 disabled:opacity-50"
      >
        {busy ? (
          <Spinner className="h-5 w-5 border-black" />
        ) : mode === 'signin' ? (
          'Sign in with password'
        ) : (
          'Create account'
        )}
      </button>

      <p className="pt-1 text-center text-xs text-[#9B9691]">
        {mode === 'signin' ? (
          <>
            New to Kylrix?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signup')
                setError(null)
              }}
              className="cursor-pointer font-bold text-white underline transition-colors hover:text-white/80"
            >
              Create an account
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signin')
                setError(null)
              }}
              className="cursor-pointer font-bold text-white underline transition-colors hover:text-white/80"
            >
              Sign in
            </button>
          </>
        )}
      </p>
    </form>
  )
}

function ErrorBanner({ error }: { error: string }) {
  return (
    <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm font-semibold text-red-400">
      <span className="mb-1 block text-base font-black">Authentication Error</span>
      {error}
    </div>
  )
}

function IconInput({
  icon,
  type,
  placeholder,
  value,
  onChange,
  autoComplete,
  autoFocus,
  required,
}: {
  icon: React.ReactNode
  type: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  autoComplete?: string
  autoFocus?: boolean
  required?: boolean
}) {
  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-white/30">
        {icon}
      </div>
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required={required}
        className="w-full rounded-xl border border-[#34322F] bg-[#0A0908] py-3 pr-4 pl-11 text-sm font-semibold text-white transition-all placeholder:text-white/30 focus:border-[#6366F1] focus:outline-none"
      />
    </div>
  )
}
