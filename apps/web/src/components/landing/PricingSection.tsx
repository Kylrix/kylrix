import { ArrowRight, Check } from 'lucide-react'

export type LandingPlan = 'free' | 'pro' | 'teams' | 'selfhost'

const PLANS = [
  {
    id: 'free' as const,
    name: 'Free / Sync',
    price: '$0',
    cadence: 'forever',
    description:
      'Local-first persistent memory for terminal agents, with encrypted cloud sync, client-encrypted vault, and native MCP.',
    highlight: false,
    cta: 'Start Free',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '30 req / min' },
      { label: 'Kylie Sidekick', value: 'BYOK' },
    ],
    features: [
      'Encrypted cloud sync across your terminals, editors, and devices',
      'Client-encrypted Vault (Argon2id + AES-256-GCM): zero-exposure to agents and prompts; default managed accounts can be server-unwrapped until you set a master password or passkey, then zero-knowledge',
      'Persistent memory plus basic MCP/API access (30/min, 500/day)',
      'Up to 3 workspaces, 2 people per workspace (owner + 1 member), unlimited share links, and 1 active agent key',
      'Bring your own AI key (BYOK) for Sidekick',
    ],
  },
  {
    id: 'pro' as const,
    name: 'Pro',
    price: '$12',
    cadence: 'per month · $126/yr',
    description:
      'For daily terminal-agent work with higher API limits, background flows, managed AI agents, and unlimited personal resources.',
    highlight: false,
    cta: 'Choose Pro',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '600 req / min · 50k/day' },
      { label: 'Managed AI', value: 'Included' },
      { label: 'Flows', value: 'Background & scheduled' },
      { label: 'Scoped Keys', value: 'Included' },
    ],
    features: [
      'Encrypted cloud sync + self-hosted node pairing',
      'Unlimited workspaces, agent keys, and share links',
      'Background and scheduled flows plus managed AI agents',
      'Scoped keys (pick one or more objects) and up to 3 people per workspace (owner + 2 members)',
      'Yearly billing charges 10.5 months for 12 months ($126/yr)',
    ],
  },
  {
    id: 'teams' as const,
    name: 'Teams',
    price: '$60',
    cadence: 'per month base · 5 seats total (owner + 4)',
    description:
      'Shared persistent memory, workspaces, vaults, roles, audit logs, and Security Manager leak protection for your team.',
    highlight: true,
    cta: 'Choose Teams',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '3,000 req / min · 500k/day' },
      { label: 'Team Seats', value: '5 total incl. owner · +$10/mo each' },
      { label: 'Audit Logs', value: 'Included' },
      { label: 'Security Manager', value: 'Included' },
    ],
    features: [
      'Encrypted cloud sync across shared team workspaces and vaults',
      'Security Manager: leak detection, auto-restrict & instant remote revoke',
      'Team roles, audit logs, and scoped keys',
      'Priority team throughput for MCP, API, and agents',
      'Yearly billing charges 10.5 months for 12 months ($630/yr base + $105/yr per extra seat)',
    ],
  },
]

export function PricingSection({ onSelectPlan }: { onSelectPlan: (plan: LandingPlan) => void }) {
  return (
    <section id="pricing" className="relative isolate overflow-hidden border-b border-[var(--ob-border)]">
      <div aria-hidden="true" className="landing-section-aura" />
      <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-20 lg:py-24">
        <div className="mb-10 flex flex-col justify-between gap-6 sm:mb-14 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--landing-ink-muted)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10B981] shadow-[0_0_14px_rgba(16,185,129,0.9)]" />
              03. Transparent Pricing
            </p>
            <h2
              className="font-display font-bold tracking-tight text-balance text-white"
              style={{ fontSize: 'clamp(1.8rem, 3.4vw, 3.15rem)', lineHeight: 1.06 }}
            >
              Pay for cloud scale, or{' '}
              <span className="landing-gradient-text">self-host the entire suite free.</span>
            </h2>
          </div>

          <p className="max-w-sm text-sm leading-relaxed text-[var(--landing-ink-muted)]">
            Zero-exposure agent secrets (raw values never enter prompts or agent context) and
            persistent memory on every tier. Vaults are encrypted client-side; default managed
            accounts can be server-unwrapped until you set a master password or passkey, after
            which the vault is zero-knowledge. Upgrade for higher API limits, unlimited
            workspaces, background flows, managed AI agents, and team audit logs — Teams adds
            Security Manager leak protection with 5 seats total including the owner and $10/mo per
            extra seat.
          </p>
        </div>

        <div className="mb-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex min-w-0 flex-col justify-between gap-6 rounded-3xl bg-[#000000] p-5 sm:gap-8 sm:p-8 ${
                plan.highlight
                  ? 'landing-plan-highlight border border-[#6366F1]/60'
                  : 'landing-card border border-[var(--ob-border)]'
              }`}
            >
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                  {plan.highlight && (
                    <span className="landing-chip-purple rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--landing-chip-purple)]">
                      Best for Teams
                    </span>
                  )}
                </div>

                <div className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-display text-4xl font-bold tabular-nums text-white sm:text-5xl">
                    {plan.price}
                  </span>
                  <span className="text-sm text-[var(--landing-ink-muted)]">{plan.cadence}</span>
                </div>

                <p className="mb-6 text-sm leading-relaxed text-[var(--landing-ink-body)]">{plan.description}</p>

                <dl className="mb-6 divide-y divide-white/[0.1] border-y border-[var(--ob-border)]">
                  {plan.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2.5 text-xs"
                    >
                      <dt className="text-[var(--landing-ink-muted)]">{spec.label}</dt>
                      <dd className="text-right font-mono font-semibold tabular-nums text-white">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <ul className="space-y-3">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--landing-ink-body)] sm:text-sm">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0"
                        style={{ color: plan.highlight ? 'var(--ob-tone-indigo)' : 'var(--ob-tone-emerald)' }}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onSelectPlan(plan.id)}
                className={`inline-flex min-h-[44px] w-auto cursor-pointer items-center justify-center gap-2 self-start whitespace-nowrap rounded-xl px-5 py-2.5 text-[13px] font-semibold text-white transition-all hover:-translate-y-0.5 sm:min-h-[48px] sm:w-full sm:py-3 sm:text-sm ${
                  plan.highlight
                    ? 'landing-cta'
                    : 'landing-secondary-btn'
                }`}
              >
                <span>{plan.cta}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="landing-card-warm flex flex-col justify-between gap-5 rounded-3xl border border-[var(--ob-border)] bg-[#000000] p-5 shadow-[0_40px_120px_-70px_rgba(245,158,11,0.45)] sm:gap-6 sm:p-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="landing-chip-warm mb-2 inline-flex rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-chip-warm)]">
              Self-Hosted Open Source (AGPL-3.0) · $0
            </p>
            <h3 className="mb-2 font-display text-lg font-bold text-white sm:text-2xl">
              Run agent-isolated secrets and persistent memory on your own server.
            </h3>
            <p className="text-sm leading-relaxed text-[var(--landing-ink-body)]">
              When <code className="font-mono text-white">SELFHOSTED=true</code>, Kylrix unlocks
              unlimited workspaces, high-throughput limits, and team features directly on your own
              infrastructure. Pair to a Pro or Teams cloud account anytime for remote account
              replication.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSelectPlan('selfhost')}
            className="landing-secondary-btn min-h-[44px] w-auto shrink-0 cursor-pointer self-start whitespace-nowrap rounded-xl px-5 py-2.5 text-[13px] font-semibold text-white transition-all hover:-translate-y-0.5 sm:min-h-[48px] sm:py-3 sm:text-sm lg:self-center"
          >
            View Self-Host Guide
          </button>
        </div>
      </div>
    </section>
  )
}
