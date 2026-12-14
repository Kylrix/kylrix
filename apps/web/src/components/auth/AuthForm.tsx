import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bot, Fingerprint, GitBranch, KeyRound, Mail, UserRound } from 'lucide-react'
import { authClient } from '../../lib/auth-client'
import { getAuthMethods } from '../../server/auth-methods'

type Mode = 'signin' | 'signup'

export function AuthForm({ onSuccess }: { onSuccess?: () => void }) {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [passkeyAvailable, setPasskeyAvailable] = useState(false)
  const [providers, setProviders] = useState({ google: false, github: false, agentid: false })

  useEffect(() => {
    setPasskeyAvailable(typeof window !== 'undefined' && 'PublicKeyCredential' in window)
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

  const signInWithSocial = async (provider: 'google' | 'github' | 'agentid') => {
    setError(null)
    setBusy(true)
    try {
      await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}/app`,
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start that sign-in.')
      setBusy(false)
    }
  }

  const signInWithPasskey = async () => {
    setError(null)
    setPasskeyBusy(true)
    try {
      const result = await authClient.signIn.passkey({ autoFill: false })
      if (result.error) {
        setError(
          result.error.message ||
            'That passkey did not work. Try again or sign in with your email.',
        )
        return
      }
      await router.invalidate()
      onSuccess?.()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Passkey sign-in did not complete.',
      )
    } finally {
      setPasskeyBusy(false)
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

      await router.invalidate()
      onSuccess?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1">
        {(['signin', 'signup'] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              setMode(value)
              setError(null)
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === value
                ? 'bg-[var(--ob-surface-raised)] text-[var(--ob-text-strong)] shadow-sm'
                : 'text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
            }`}
          >
            {value === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>

      {(providers.google || providers.github || providers.agentid) && (
        <div className="mb-3 flex flex-col gap-2">
          {providers.google && (
            <button
              type="button"
              onClick={() => void signInWithSocial('google')}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60"
            >
              <span className="text-sm font-black">G</span>
              Continue with Google
            </button>
          )}
          {providers.github && (
            <button
              type="button"
              onClick={() => void signInWithSocial('github')}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60"
            >
              <GitBranch size={16} />
              Continue with GitHub
            </button>
          )}
          {providers.agentid && (
            <button
              type="button"
              onClick={() => void signInWithSocial('agentid')}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60"
            >
              <Bot size={16} />
              Continue with AgentID
            </button>
          )}
        </div>
      )}

      {mode === 'signin' && passkeyAvailable && (
        <div className="mb-4">
          <button
            type="button"
            onClick={signInWithPasskey}
            disabled={passkeyBusy || busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60"
          >
            <Fingerprint size={16} />
            {passkeyBusy ? 'Waiting for your device…' : 'Continue with a passkey'}
          </button>
          <div className="my-4 flex items-center gap-3 text-[10px] font-medium uppercase tracking-wider text-[var(--ob-text-subtle)]">
            <span className="h-px flex-1 bg-[var(--ob-border)]" />
            or use email
            <span className="h-px flex-1 bg-[var(--ob-border)]" />
          </div>
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3">
        {mode === 'signup' && (
          <>
            <Field icon={<UserRound size={15} />} label="Name">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                required
                className="w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
                placeholder="Your name"
              />
            </Field>
            <Field icon={<UserRound size={15} />} label="Username">
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                className="w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
                placeholder="username"
              />
            </Field>
          </>
        )}
        <Field icon={<Mail size={15} />} label="Email">
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            className="w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
            placeholder="you@example.com"
          />
        </Field>
        <Field icon={<KeyRound size={15} />} label="Password">
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            required
            minLength={8}
            className="w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
            placeholder="At least 8 characters"
          />
        </Field>

        {error && (
          <p className="rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-1 rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
    </div>
  )
}

function Field({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="flex items-center gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 focus-within:border-[var(--ob-primary)]">
      <span className="text-[var(--ob-text-subtle)]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]">
          {label}
        </span>
        {children}
      </span>
    </label>
  )
}
