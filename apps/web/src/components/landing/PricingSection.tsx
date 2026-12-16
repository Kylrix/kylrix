import { ArrowRight, Check } from 'lucide-react'

export type LandingPlan = 'free' | 'pro' | 'teams' | 'selfhost'

const PLANS = [
  {
    id: 'free' as const,
    name: 'Free / Sync',
    price: '$0',
    cadence: 'forever',
    description:
      'Personal local-first workspace with encrypted cloud sync, zero-knowledge vault, and native MCP.',
    highlight: false,
    cta: 'Start Free',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '5 req / min' },
      { label: 'Kylie Sidekick', value: 'BYOK' },
    ],
    features: [
      'Encrypted cloud sync across all your devices',
      'Zero-Knowledge Vault (Argon2id + AES-256-GCM)',
      'Kylie Sidekick agentic features with your own key (BYOK)',
      'Native MCP bridge for Claude Code, Cursor & VS Code',
    ],
  },
  {
    id: 'pro' as const,
    name: 'Pro',
    price: '$10',
    cadence: 'per month',
    description:
      'Built for daily AI-native developers needing cloud sync, unlimited Kylie Sidekick, and infinite tool calls.',
    highlight: false,
    cta: 'Choose Pro',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '600 req / min' },
      { label: 'Tool Calls', value: 'Infinite' },
      { label: 'Kylie Sidekick', value: 'Unlimited' },
    ],
    features: [
      'Encrypted cloud sync + self-hosted node pairing',
      'Unlimited Kylie Sidekick AI agentic capabilities',
      'Infinite tool calls across MCP, CLI & REST',
      'Unlimited workspaces & unlimited collaborators',
    ],
  },
  {
    id: 'teams' as const,
    name: 'Teams',
    price: '$50',
    cadence: 'per month',
    description:
      'Security Manager, shared vaults, audit logs, infinite tool calls, and unlimited Kylie Sidekick for your whole org.',
    highlight: true,
    cta: 'Choose Teams',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '3,000 req / min' },
      { label: 'Tool Calls', value: 'Infinite' },
      { label: 'Kylie Sidekick', value: 'Unlimited' },
      { label: 'Audit Logs', value: 'Included' },
      { label: 'Security Manager', value: 'Included' },
    ],
    features: [
      'Encrypted cloud sync across shared team workspaces',
      'Security Manager: leak detection, auto-restrict & instant remote revoke',
      'Unlimited Kylie Sidekick & infinite tool calls',
      'Audit logs for all vault, workspace & agent actions',
      'Team role governance, OIDC provider & Passkey 2FA',
    ],
  },
]

export function PricingSection({ onSelectPlan }: { onSelectPlan: (plan: LandingPlan) => void }) {
  return (
    <section id="pricing" className="relative isolate overflow-hidden border-b border-white/[0.12]">
      <div aria-hidden="true" className="landing-section-aura" />
      <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-20 lg:py-24">
        <div className="mb-10 flex flex-col justify-between gap-6 sm:mb-14 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#A8A29E]">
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

          <p className="max-w-sm text-sm leading-relaxed text-[#A8A29E]">
            Cloud sync is included on every tier. Upgrade for unlimited Kylie Sidekick AI, infinite
            tool calls, and team audit logs — Teams adds Security Manager leak protection.
          </p>
        </div>

        <div className="mb-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex min-w-0 flex-col justify-between gap-6 rounded-3xl bg-[#000000] p-5 sm:gap-8 sm:p-8 ${
                plan.highlight
                  ? 'landing-plan-highlight border border-[#6366F1]/60'
                  : 'landing-card border border-white/[0.14]'
              }`}
            >
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                  {plan.highlight && (
                    <span className="landing-chip-purple rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#DDD6FE]">
                      {plan.id === 'teams' ? 'Best for Teams' : 'Most Popular'}
                    </span>
                  )}
                </div>

                <div className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-display text-4xl font-bold tabular-nums text-white sm:text-5xl">
                    {plan.price}
                  </span>
                  <span className="text-sm text-[#A8A29E]">{plan.cadence}</span>
                </div>

                <p className="mb-6 text-sm leading-relaxed text-[#D6D3D1]">{plan.description}</p>

                <dl className="mb-6 divide-y divide-white/[0.1] border-y border-white/[0.12]">
                  {plan.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2.5 text-xs"
                    >
                      <dt className="text-[#A8A29E]">{spec.label}</dt>
                      <dd className="text-right font-mono font-semibold tabular-nums text-white">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <ul className="space-y-3">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#D6D3D1] sm:text-sm">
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

        <div className="landing-card-warm flex flex-col justify-between gap-5 rounded-3xl border border-white/[0.14] bg-[#000000] p-5 shadow-[0_40px_120px_-70px_rgba(245,158,11,0.45)] sm:gap-6 sm:p-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="landing-chip-warm mb-2 inline-flex rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#FDE68A]">
              Self-Hosted Open Source (AGPL-3.0) · $0
            </p>
            <h3 className="mb-2 font-display text-lg font-bold text-white sm:text-2xl">
              Run Kylrix on your own server with the full feature suite unlocked.
            </h3>
            <p className="text-sm leading-relaxed text-[#D6D3D1]">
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
