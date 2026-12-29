import { staticPageHead } from '../lib/site-meta'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { LoginPanel } from '../components/auth/LoginPanel'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/sign-in')({
  head: () => staticPageHead('signup'),
  beforeLoad: async () => {
    const session = await getCurrentSession().catch(() => null)
    if (session) throw redirect({ to: '/app' })
  },
  component: SignInPage,
})

function SignInPage() {
  return (
    <main className="flex min-h-dvh justify-center bg-[var(--ob-canvas)] px-4 pt-2 pb-16">
      <div className="w-full max-w-[480px] overflow-hidden rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-2xl">
        <LoginPanel inline onSuccess={() => window.location.assign('/app')} />
      </div>
    </main>
  )
}
