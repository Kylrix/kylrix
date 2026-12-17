import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Check, Sparkles } from 'lucide-react'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { Topbar } from '../components/shell/Topbar'
import { IdentityAvatar } from '../components/common/IdentityAvatar'
import { getCurrentSession } from '../server/session'

type Plan = {
  name: string
  description: string
  priceUsd: number
  ledgerKey: string
  features: string[]
}

const PLANS: Plan[] = [
  {
    name: 'Free',
    description: 'Universal cloud sync and the full private vault.',
    priceUsd: 0,
    ledgerKey: 'FREE',
    features: [
      'Sync across web, CLI, VS Code, and agents',
      'Full private vault and one-time codes',
      'Unlimited workspaces and share links',
      'Unlimited agent keys',
      '30 requests/min · 500 requests/day for API, MCP, and agents',
    ],
  },
  {
    name: 'Pro',
    description: 'Faster API access, background flows, and in-app AI agents.',
    priceUsd: 10,
    ledgerKey: 'PRO',
    features: [
      '20x API speed (600/min, 50k calls/day)',
      'Unlimited agent keys',
      'Background webhook flows',
      'AI sidekick and agents',
      'Two-hour sudo window',
    ],
  },
  {
    name: 'Teams',
    description: 'One flat price for the whole team, with automatic leak protection.',
    priceUsd: 50,
    ledgerKey: 'TEAMS',
    features: [
      '3,000 requests/min (500k calls/day)',
      'Security Manager: leak detection, auto-restrict, instant remote revoke',
      'Unlimited team roles and collaborators',
      'Shared private vaults',
      'Team audit logs',
      'Projects and team workspaces',
    ],
  },
]

export const Route = createFileRoute('/pricing')({
  head: () => ({ meta: [{ title: 'Pricing · Kylrix' }] }),
  loader: async () => {
    try {
      return { user: await getCurrentSession() }
    } catch {
      return { user: null }
    }
  },
  component: PricingPage,
})

function PricingPage() {
  const { user } = Route.useLoaderData()
  const signedIn = Boolean(user)
  const { open: openLogin } = useLoginDrawer()
  const navigate = useNavigate()

  const choose = (plan: Plan) => {
    if (plan.priceUsd === 0) {
      void navigate({ to: '/app' })
      return
    }
    if (!signedIn) {
      openLogin()
      return
    }
    void navigate({
      to: '/billing/checkout',
      search: { planId: `${plan.ledgerKey}_MONTH`, months: '1', method: 'CRYPTO' },
    })
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] pt-[88px] text-[var(--ob-text)]">
      <Topbar
        signedIn={signedIn}
        avatar={
          user ? (
            <IdentityAvatar
              src={user.image}
              userId={user.id}
              displayName={user.name}
              username={user.username}
              email={user.email}
              fallback={(user.name || user.email || 'U').charAt(0).toUpperCase()}
              size={38}
            />
          ) : undefined
        }
      />

      <main className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          to="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={14} />
          Back home
        </Link>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]">
          Plans &amp; pricing
        </p>
        <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl">
          Simple plans for private, local-first work
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7">
          Kylrix is free to start. Paid plans unlock higher API limits, team roles, shared vaults, and
          audit logs. Teams adds granular collaborator keys scoped to individual objects plus Security
          Manager with automatic leak detection, scope restriction, and instant remote revocation — one
          flat monthly price for everyone, never per seat.
        </p>

        <section className="mt-10 grid gap-4 md:grid-cols-3" aria-label="Pricing plans">
          {PLANS.map((plan) => {
            const featured = plan.ledgerKey === 'TEAMS'
            return (
              <article
                key={plan.ledgerKey}
                className={`flex flex-col rounded-2xl border p-6 ${
                  featured
                    ? 'border-[var(--ob-primary)]/50 bg-[var(--ob-surface)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[var(--ob-text-strong)]">{plan.name}</h2>
                  {featured && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-primary)]/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-primary)]">
                      <Sparkles size={10} />
                      {plan.ledgerKey === 'TEAMS' ? 'Best for teams' : 'Popular'}
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-semibold text-[var(--ob-text-strong)]">
                    {plan.priceUsd === 0 ? '$0' : `$${plan.priceUsd}`}
                  </span>
                  <span className="text-xs text-[var(--ob-text-subtle)]">
                    {plan.priceUsd === 0
                      ? 'forever'
                      : plan.ledgerKey === 'TEAMS'
                        ? 'USD / month · flat, unlimited seats'
                        : 'USD / month'}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[var(--ob-text-muted)]">
                  {plan.description}
                </p>

                <ul className="mt-5 flex flex-1 flex-col gap-2">
                  {plan.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2 text-xs leading-5 text-[var(--ob-text-muted)]"
                    >
                      <Check size={12} className="mt-0.5 shrink-0 text-[var(--ob-primary)]" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => choose(plan)}
                  className={`mt-6 inline-flex h-10 items-center justify-center rounded-xl text-xs font-semibold transition-opacity hover:opacity-90 ${
                    featured
                      ? 'bg-[var(--ob-primary)] text-[var(--ob-on-primary)]'
                      : 'border border-[var(--ob-border)] text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]'
                  }`}
                >
                  {plan.priceUsd === 0 ? 'Start free' : `Choose ${plan.name}`}
                </button>
              </article>
            )
          })}
        </section>

        <section className="mt-10 grid gap-4 md:grid-cols-2" aria-label="Billing details">
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
            <h2 className="mb-2 text-base font-semibold text-[var(--ob-text-strong)]">
              What you pay for
            </h2>
            <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
              Paid plans are monthly subscriptions for hosted software access: faster API limits, team
              roles, shared vaults, audit logs, AI features, granular collaborator keys, and Security
              Manager protections. Access is delivered digitally right after a successful payment.
              Prices are shown in US dollars.
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
            <h2 className="mb-2 text-base font-semibold text-[var(--ob-text-strong)]">
              Payment methods
            </h2>
            <ul className="flex flex-col gap-2 text-xs leading-5 text-[var(--ob-text-muted)]">
              <li>
                <span className="font-semibold text-[var(--ob-text-strong)]">Card:</span> Visa and
                Mastercard, securely processed by Bachs.
              </li>
              <li>
                <span className="font-semibold text-[var(--ob-text-strong)]">Crypto:</span> BTC, ETH,
                USDT, and other supported assets, processed by BlockBee.
              </li>
              <li>Subscriptions renew monthly until cancelled. Cancel any time from your account.</li>
            </ul>
          </div>
        </section>

        <footer className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-[var(--ob-border)] pt-6 text-xs text-[var(--ob-text-subtle)] sm:flex-row sm:items-center">
          <p>Prices in USD. Taxes may apply where required by law.</p>
          <nav className="flex flex-wrap items-center gap-4" aria-label="Legal">
            <Link to="/terms-of-service" className="transition-colors hover:text-[var(--ob-text)]">
              Terms of Service
            </Link>
            <Link to="/privacy-policy" className="transition-colors hover:text-[var(--ob-text)]">
              Privacy Policy
            </Link>
            <Link to="/refund-policy" className="transition-colors hover:text-[var(--ob-text)]">
              Refund Policy
            </Link>
          </nav>
        </footer>
      </main>
    </div>
  )
}
