import { createFileRoute } from '@tanstack/react-router'
import { AuthForm } from '../components/auth/AuthForm'
import { LogoMark } from '../components/brand/Logo'

export const Route = createFileRoute('/login')({
  head: () => ({ meta: [{ title: 'Sign in · Kylrix' }] }),
  component: LoginPage,
})

function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <LogoMark size={34} />
          <div>
            <p className="text-lg font-black tracking-tight text-[var(--ob-text-strong)]">KYLRIX</p>
            <p className="text-xs text-[var(--ob-text-muted)]">Sign in or create an account.</p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <AuthForm onSuccess={() => window.location.assign('/app')} />
        </div>

        <p className="mt-4 text-center text-xs text-[var(--ob-text-subtle)]">
          Your local work stays on this device. Signing in only syncs it.
        </p>
      </div>
    </main>
  )
}
