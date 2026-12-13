import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { AuthForm } from '../components/auth/AuthForm'
import { LogoMark } from '../components/brand/Logo'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/sign-in')({
  head: () => ({ meta: [{ title: 'Sign in · Kylrix' }] }),
  loader: async () => {
    try {
      return await getCurrentSession()
    } catch {
      return null
    }
  },
  component: SignInPage,
})

function SignInPage() {
  const session = Route.useLoaderData()
  const router = useRouter()

  if (session) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 text-[var(--ob-text)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center">
          <p className="text-sm text-[var(--ob-text-muted)]">
            You are signed in as{' '}
            <span className="font-medium text-[var(--ob-text-strong)]">{session.email}</span>
          </p>
          <Link
            to="/app"
            className="mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
          >
            Continue
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <LogoMark size={36} />
          <span className="text-lg font-black tracking-tight text-[var(--ob-text-strong)]">
            KYLRIX
          </span>
        </div>

        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <AuthForm onSuccess={() => router.navigate({ to: '/app' })} />
        </div>

        <p className="mt-4 text-center text-xs text-[var(--ob-text-subtle)]">
          Your data stays in your workspace. Secrets never leave your device.
        </p>
      </div>
    </main>
  )
}
