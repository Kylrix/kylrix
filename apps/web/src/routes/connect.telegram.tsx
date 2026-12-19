import { staticPageHead } from '../lib/site-meta'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, Send, ShieldCheck } from 'lucide-react'
import { SignInButton } from '../components/auth/SignInButton'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/connect/telegram')({
  head: () => staticPageHead('connectTelegram'),
  loader: async () => ({ user: await getCurrentSession() }),
  component: TelegramConnectPage,
})

const FEATURES = [
  'Idea search & quick capture',
  'Milestone & goal tracking',
  'Encrypted token pairing',
  'Persistent interactive menu',
]

function TelegramConnectPage() {
  const { user } = Route.useLoaderData()

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center sm:p-8">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#0088cc]/30 bg-[#0088cc]/10 text-[#0088cc]">
          <Send size={26} className="-ml-0.5 mt-0.5" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          Connect Telegram
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ob-text-muted)]">
          Link your Kylrix workspace to receive instant alerts, search ideas, and send commands
          right inside Telegram.
        </p>

        <div className="mt-6">
          {user ? (
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--ob-success)]">
                <ShieldCheck size={15} />
                <span>Signed in as {user.name || user.email}</span>
              </div>
              <Link
                to="/settings"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0088cc] px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5]"
              >
                Open Telegram setup
                <ArrowRight size={14} />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <SignInButton
                label="Sign in to link Telegram"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0088cc] px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5]"
              />
              <p className="text-[11px] text-[var(--ob-text-subtle)]">
                No account? Creating one takes 10 seconds.
              </p>
            </div>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[var(--ob-border)] pt-5 text-left">
          {FEATURES.map((feature) => (
            <div key={feature} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0088cc]" />
              <span className="text-[11px] font-medium text-[var(--ob-text-muted)]">{feature}</span>
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
