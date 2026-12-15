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
      'Granular collaborator keys, Security Manager, shared vaults, audit logs, infinite tool calls, and unlimited Kylie Sidekick for your whole org.',
    highlight: true,
    cta: 'Choose Teams',
    specs: [
      { label: 'Cloud Sync', value: 'Included' },
      { label: 'API Rate Limit', value: '3,000 req / min' },
      { label: 'Tool Calls', value: 'Infinite' },
      { label: 'Kylie Sidekick', value: 'Unlimited' },
      { label: 'Audit Logs', value: 'Included' },
      { label: 'Granular Keys', value: 'Included' },
      { label: 'Security Manager', value: 'Included' },
    ],
    features: [
      'Encrypted cloud sync across shared team workspaces',
      'Granular collaborator keys scoped to one selected object',
      'Security Manager: leak detection, auto-restrict & instant remote revoke',
      'Unlimited Kylie Sidekick & infinite tool calls',
      'Audit logs for all vault, workspace & agent actions',
      'Team role governance, OIDC provider & Passkey 2FA',
    ],
  },
]

export function PricingSection({ onSelectPlan }: { onSelectPlan: (plan: LandingPlan) => void }) {
  return (
    <section id="pricing" className="border-b border-white/[0.18]">
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-20 lg:py-28">
        <div className="mb-10 flex flex-col justify-between gap-6 sm:mb-14 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="mb-3 text-sm font-medium text-[#D6D3D1]">03. Transparent Pricing</p>
            <h2
              className="font-display font-bold tracking-tight text-balance text-white"
              style={{ fontSize: 'clamp(1.75rem, 3.2vw, 3rem)', lineHeight: 1.08 }}
            >
              Pay for cloud scale, or self-host the entire suite free.
            </h2>
          </div>

          <p className="max-w-sm text-sm text-[#A8A29E]">
            Cloud sync is included on every tier. Upgrade for unlimited Kylie Sidekick AI, infinite
            tool calls, and team audit logs — Teams adds granular collaborator keys and Security
            Manager leak protection.
          </p>
        </div>

        <div className="mb-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex min-w-0 flex-col justify-between gap-8 rounded-2xl bg-[#000000] p-6 sm:p-8 ${
                plan.highlight ? 'border-2 border-[#6366F1]' : 'border border-white/[0.18]'
              }`}
            >
              <div>
                <div className="mb-3 flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                  {plan.highlight && (
                    <span className="font-mono text-xs font-semibold text-[#6366F1]">
                      {plan.id === 'teams' ? 'Best for Teams' : 'Most Popular'}
                    </span>
                  )}
                </div>

                <div className="mb-4 flex items-baseline gap-2">
                  <span className="font-display text-4xl font-bold tabular-nums text-white">
                    {plan.price}
                  </span>
                  <span className="text-sm text-[#A8A29E]">{plan.cadence}</span>
                </div>

                <p className="mb-6 text-sm leading-relaxed text-[#D6D3D1]">{plan.description}</p>

                <dl className="mb-6 divide-y divide-white/[0.12] border-y border-white/[0.14]">
                  {plan.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <dt className="text-[#A8A29E]">{spec.label}</dt>
                      <dd className="font-mono font-semibold tabular-nums text-white">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <ul className="space-y-2.5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5 text-sm text-[#D6D3D1]">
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
                className={`inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-3 text-sm font-semibold transition-colors ${
                  plan.highlight
                    ? 'bg-[#6366F1] text-white hover:bg-[#4F46E5]'
                    : 'border border-white/[0.20] bg-[#1C1917] text-white hover:bg-[#292524]'
                }`}
              >
                <span>{plan.cta}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-6 rounded-2xl border border-white/[0.18] bg-[#000000] p-6 sm:p-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="mb-1.5 font-mono text-xs font-semibold text-[#F59E0B]">
              Self-Hosted Open Source (AGPL-3.0) · $0
            </p>
            <h3 className="mb-2 font-display text-xl font-bold text-white sm:text-2xl">
              Run Kylrix on your own server with the full feature suite unlocked.
            </h3>
            <p className="text-sm text-[#D6D3D1]">
              When <code className="font-mono text-white">SELFHOSTED=true</code>, Kylrix unlocks
              unlimited workspaces, high-throughput limits, and team features directly on your own
              infrastructure. Pair to a Pro or Teams cloud account anytime for remote account
              replication.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSelectPlan('selfhost')}
            className="min-h-[48px] w-full shrink-0 cursor-pointer self-start whitespace-nowrap rounded-xl border border-white/[0.22] bg-[#1C1917] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#292524] sm:w-auto lg:self-center"
          >
            View Self-Host Guide
          </button>
        </div>
      </div>
    </section>
  )
}
