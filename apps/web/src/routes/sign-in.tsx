import { useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { KeyRound, Mail, UserRound } from 'lucide-react'
import { authClient } from '../lib/auth-client'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/sign-in')({
  loader: () => getCurrentSession(),
  component: SignInPage,
})

type Mode = 'signin' | 'signup'

function SignInPage() {
  const session = Route.useLoaderData()
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (session) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 text-[var(--ob-text)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center">
          <p className="text-sm text-[var(--ob-text-muted)]">
            You are signed in as{' '}
            <span className="font-medium text-[var(--ob-text-strong)]">{session.email}</span>
          </p>
          <Link
            to="/ideas"
            className="mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
          >
            Continue
          </Link>
        </div>
      </main>
    )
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
      await router.navigate({ to: '/ideas' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-sm font-bold text-[var(--ob-on-primary)]">
            K
          </span>
          <span className="text-lg font-semibold tracking-tight text-[var(--ob-text-strong)]">
            Kylrix
          </span>
        </div>

        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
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

        <p className="mt-4 text-center text-xs text-[var(--ob-text-subtle)]">
          Your data stays in your workspace. Secrets never leave your device.
        </p>
      </div>
    </main>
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
