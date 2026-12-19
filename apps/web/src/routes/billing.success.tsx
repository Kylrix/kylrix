import { staticPageHead } from '../lib/site-meta'
import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CheckCircle2, Clock, Heart, Loader2, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { getBillingStatus } from '../server/billing'
import type { BillingStatus } from '../server/api-v1'
import { getCurrentSession } from '../server/session'

const POLL_INTERVAL_MS = 5_000
const MAX_POLLS = 24

export const Route = createFileRoute('/billing/success')({
  head: () => staticPageHead('subscription'),
  validateSearch: (search: Record<string, unknown>): { sponsor?: boolean } => ({
    sponsor: search.sponsor === '1',
  }),
  loader: async () => {
    const user = await getCurrentSession()
    if (!user) return { signedIn: false, status: null as BillingStatus | null }
    const status = await getBillingStatus().catch(() => null)
    return { signedIn: true, status }
  },
  component: BillingSuccessPage,
})

function BillingSuccessPage() {
  const { signedIn, status: initialStatus } = Route.useLoaderData()
  const { sponsor } = Route.useSearch()
  const [status, setStatus] = useState<BillingStatus | null>(initialStatus)
  const [checking, setChecking] = useState(false)
  const polls = useRef(0)

  const refresh = async () => {
    const next = await getBillingStatus().catch(() => null)
    if (next) setStatus(next)
    return next
  }

  useEffect(() => {
    if (sponsor || !signedIn || status?.active) return
    let cancelled = false
    const timer = setInterval(() => {
      polls.current += 1
      if (polls.current > MAX_POLLS) {
        clearInterval(timer)
        return
      }
      getBillingStatus()
        .then((next) => {
          if (!cancelled && next) setStatus(next)
        })
        .catch(() => undefined)
    }, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [sponsor, signedIn, status?.active])

  const onCheck = async () => {
    setChecking(true)
    await refresh()
    setChecking(false)
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={28} />
          <Link
            to="/app"
            className="rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            Open workspace
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg px-4 py-12 sm:px-6">
        {sponsor ? (
          <Section>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-[var(--ob-primary)]">
              <Heart size={28} />
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Thank you for sponsoring
            </h1>
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              Your contribution funds open-source development and independent infrastructure. If you
              signed in before paying, your sponsor badge is now attached to your profile.
            </p>
            <div className="mt-6 space-y-2">
              <Link
                to="/sponsor"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
              >
                Back to sponsors
              </Link>
              <Link
                to="/app"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-[var(--ob-border)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
              >
                Open workspace
              </Link>
            </div>
          </Section>
        ) : !signedIn ? (
          <Section>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)]">
              <ShieldCheck size={24} />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-[var(--ob-text-strong)]">
              Sign in to confirm
            </h1>
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              This page can only confirm a plan on the account that paid. Sign in and we&apos;ll
              check again.
            </p>
            <SignInButton
              label="Sign in"
              className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
            />
          </Section>
        ) : status?.active ? (
          <Section>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-[var(--ob-success)]">
              <CheckCircle2 size={30} />
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              You&apos;re on {status.tier}
            </h1>
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              Your plan is active. Higher limits and paid features are unlocked across web, CLI,
              VS Code, and agents.
            </p>
            {status.expiresAt && (
              <p className="mt-3 text-xs text-[var(--ob-text-subtle)]">
                Current period ends{' '}
                {new Date(status.expiresAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
              </p>
            )}
            <div className="mt-6 grid gap-2 text-left sm:grid-cols-2">
              {[
                { icon: Sparkles, label: 'Managed AI agents and background flows' },
                { icon: ShieldCheck, label: 'Faster API and agent limits' },
              ].map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs text-[var(--ob-text-muted)]"
                >
                  <Icon size={14} className="shrink-0 text-[var(--ob-primary)]" />
                  {label}
                </div>
              ))}
            </div>
            <Link
              to="/app"
              className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
            >
              Launch workspace
            </Link>
          </Section>
        ) : (
          <Section>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-primary)]">
              <Loader2 size={24} className="animate-spin" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-[var(--ob-text-strong)]">
              Confirming your payment
            </h1>
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              Payments usually confirm within a minute. This page refreshes on its own — keep it
              open for a moment.
            </p>
            <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[var(--ob-text-subtle)]">
              <Clock size={12} />
              Crypto payments can take a little longer to settle.
            </div>
            <button
              type="button"
              onClick={() => void onCheck()}
              disabled={checking}
              className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)] disabled:opacity-60"
            >
              <RefreshCw size={13} className={checking ? 'animate-spin' : ''} />
              Check again
            </button>
            <div className="mt-3 flex items-center justify-center gap-4 text-[11px] text-[var(--ob-text-subtle)]">
              <Link to="/app" className="hover:text-[var(--ob-text)]">
                Return to workspace
              </Link>
              <Link to="/pricing" className="hover:text-[var(--ob-text)]">
                View pricing
              </Link>
            </div>
          </Section>
        )}
      </main>
    </div>
  )
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
      {children}
    </div>
  )
}
