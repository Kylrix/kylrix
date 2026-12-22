import { staticPageHead } from '../lib/site-meta'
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
    description: 'Local-first persistent memory and a personal-key vault for solo terminal agents.',
    priceUsd: 0,
    ledgerKey: 'FREE',
    features: [
      'Sync persistent memory and secrets across terminal agents, web, CLI, VS Code, and MCP',
      'Client-encrypted vault: zero-exposure to agents and prompts (raw secrets never reach them); default managed accounts can be server-unwrapped until you set a master password or passkey, then the vault is zero-knowledge',
      'Basic MCP/API access: 30 requests/min · 500 requests/day',
      'Up to 3 workspaces, 2 people per workspace (owner + 1 member), unlimited share links, and 1 active agent key',
      'No limits on security features or exporting your data',
    ],
  },
  {
    name: 'Pro',
    description: 'For daily terminal-agent work with higher limits, automations, and managed AI.',
    priceUsd: 12,
    ledgerKey: 'PRO',
    features: [
      '600 requests/min · 50,000 requests/day',
      'Unlimited workspaces, agent keys, and share links',
      'Background and scheduled flows',
      'Managed AI agents and in-app AI',
      'Scoped keys (pick one or more objects) and up to 3 people per workspace (owner + 2 members)',
      'Two-hour sudo window',
    ],
  },
  {
    name: 'Teams',
    description: 'Shared persistent memory, secrets, and security controls for teams shipping with agents.',
    priceUsd: 60,
    ledgerKey: 'TEAMS',
    features: [
      '3,000 requests/min · 500,000 requests/day',
      'Base price includes 5 seats total (owner + 4 members) · +$10/mo per extra seat',
      'Security Manager: leak detection, auto-restrict, instant remote revoke',
      'Team roles, shared workspaces, and shared private vaults',
      'Team audit logs (technical security and audit controls)',
      'Scoped keys and team throughput',
    ],
  },
]

export const Route = createFileRoute('/pricing')({
  head: () => staticPageHead('pricing'),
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
          className="mb-8 inline-flex items-center gap-2 text-xs text-white transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={14} />
          Back home
        </Link>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white">
          Plans &amp; pricing
        </p>
        <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl">
          Simple plans for secrets agents never receive and persistent memory
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base sm:leading-7">
          Kylrix gives terminal and agentic developers a local-first home for zero-exposure agent
          secrets, persistent memory, and shared context. Vault items are encrypted client-side;
          default managed accounts can be server-unwrapped until you set a master password or
          passkey, after which the vault is self-custodial and zero-knowledge. Start free with your
          personal-key vault, sync, persistent memory, unlimited share links, and basic MCP/API
          access. Pro unlocks higher API limits, unlimited workspaces and agent keys, background
          flows, managed AI agents, and scoped keys. Teams adds shared vaults, roles, audit logs,
          Security Manager with automatic leak detection, scope restriction, and instant remote
          revocation. Team pricing is $60/mo with 5 seats total including the owner (owner + 4
          members), plus $10/mo per extra seat. Yearly billing charges 10.5 months for 12 months of
          access ($126/yr Pro, $630/yr Teams base, $105/yr per extra seat).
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
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-primary)]/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                      <Sparkles size={10} />
                      {plan.ledgerKey === 'TEAMS' ? 'Best for teams' : 'Popular'}
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-semibold text-[var(--ob-text-strong)]">
                    {plan.priceUsd === 0 ? '$0' : `$${plan.priceUsd}`}
                  </span>
                  <span className="text-xs text-white">
                    {plan.priceUsd === 0
                      ? 'forever'
                      : plan.ledgerKey === 'TEAMS'
                        ? 'USD / month base · 5 seats total incl. owner · +$10/mo per extra seat'
                        : 'USD / month'}
                  </span>
                </div>
                {plan.ledgerKey === 'PRO' && (
                  <p className="mt-1.5 text-[10px] leading-4 text-white">
                    Yearly: $126 (12 months for the price of 10.5).
                  </p>
                )}
                {plan.ledgerKey === 'TEAMS' && (
                  <p className="mt-1.5 text-[10px] leading-4 text-white">
                    Yearly: $630 base + $105/year per extra seat (12 months for the price of 10.5).
                  </p>
                )}
                <p className="mt-2 text-xs leading-5 text-white">
                  {plan.description}
                </p>

                <ul className="mt-5 flex flex-1 flex-col gap-2">
                  {plan.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2 text-xs leading-5 text-white"
                    >
                      <Check size={12} className="mt-0.5 shrink-0 text-white" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => choose(plan)}
                  className={`mt-6 inline-flex h-10 items-center justify-center rounded-xl text-xs font-semibold transition-colors ${
                    featured
                      ? 'bg-[var(--ob-primary)] text-[var(--ob-on-primary)] hover:bg-[var(--ob-primary-dark)]'
                      : 'border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)]'
                  }`}
                >
                  {plan.priceUsd === 0 ? 'Start free' : `Choose ${plan.name}`}
                </button>
              </article>
            )
          })}
        </section>

        <section className="mt-10 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6" aria-label="Security model">
          <h2 className="mb-2 text-base font-semibold text-[var(--ob-text-strong)]">
            Security model
          </h2>
          <p className="text-xs leading-5 text-white">
            In Kylrix, zero-exposure refers to agent and prompt isolation: agents do not receive raw
            secret values in prompts or tool context. Vault items are encrypted on your device.
            Default managed accounts can be unwrapped by the server until you set a master password
            or passkey; once set, the vault becomes self-custodial and zero-knowledge (the server
            cannot open it). The opt-in server-assisted agent header mode decrypts in server memory
            and is not zero-exposure.
          </p>
        </section>

        <section className="mt-10 grid gap-4 md:grid-cols-2" aria-label="Billing details">
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
            <h2 className="mb-2 text-base font-semibold text-[var(--ob-text-strong)]">
              What you pay for
            </h2>
            <p className="text-xs leading-5 text-white">
              Paid plans are monthly or yearly subscriptions for hosted software access: higher API
              limits, unlimited workspaces and agent keys, background flows, managed AI features,
              team roles, shared vaults, audit logs, scoped keys, and Security Manager
              protections. Team plans start at $60/mo for 5 seats total including the owner; extra
              seats are $10/mo each.
              Yearly billing charges 10.5 months for 12 months of access. Access is delivered
              digitally right after a successful payment. Prices are shown in US dollars.
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
            <h2 className="mb-2 text-base font-semibold text-[var(--ob-text-strong)]">
              Payment methods
            </h2>
            <ul className="flex flex-col gap-2 text-xs leading-5 text-white">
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

        <footer className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-[var(--ob-border)] pt-6 text-xs text-white sm:flex-row sm:items-center">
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
