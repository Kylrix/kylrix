import { ArrowRight, Check, Sparkles } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame, SidebarGhostButton } from '../sidebar/SidebarChrome'

const ACCENT = '#6366F1'

const PLANS = [
  {
    id: 'PRO_MONTH' as const,
    name: 'Pro',
    price: '$12',
    cadence: '/month · $126/yr',
    features: [
      '600 req/min · 50k calls/day',
      'Unlimited workspaces, agent keys & share links',
      'Managed AI agents & background flows',
      'Up to 3 people per workspace',
    ],
  },
  {
    id: 'TEAMS_MONTH' as const,
    name: 'Teams',
    price: '$60',
    cadence: '/month base · 5 seats total',
    features: [
      'Owner + 4 members · +$10/mo per extra seat',
      '3,000 req/min · 500k calls/day',
      'Shared vaults, roles, audit logs & Security Manager',
      '$630/yr base + $105/yr per extra seat',
    ],
  },
] as const

export type UpgradeFeature = 'form' | 'idea' | 'goal' | 'event' | 'feed'

const UPGRADE_COPY: Record<
  UpgradeFeature,
  {
    key: string
    subtitle: string
    title: string
    description: string
    chips: string[]
    note: string
  }
> = {
  form: {
    key: 'form-ai-upgrade',
    subtitle: 'Upgrade to draft forms with Sidekick',
    title: 'Unlock Sidekick form creation',
    description:
      'Describe the form or poll you want and Kylrix drafts questions, options, and structure in the live preview. Refine it with follow-up prompts until it is ready.',
    chips: ['Agentic edits', 'Live preview', 'Polls & forms'],
    note: 'Close this drawer to keep your typed prompt. Upgrading unlocks Sidekick form creation whenever you send a prompt, and your form draft is saved locally as you work.',
  },
  idea: {
    key: 'idea-ai-upgrade',
    subtitle: 'Upgrade to draft ideas with Sidekick',
    title: 'Unlock Sidekick idea creation',
    description:
      'Describe the idea you want and Kylrix drafts a clear title, useful Markdown content, and relevant tags in the live preview. Refine it with follow-up prompts until it is ready.',
    chips: ['Agentic edits', 'Live preview', 'Smart tags'],
    note: 'Close this drawer to keep your typed prompt. Upgrading unlocks Sidekick idea creation whenever you send a prompt, and your idea draft is saved locally as you work.',
  },
  goal: {
    key: 'goal-ai-upgrade',
    subtitle: 'Upgrade to draft goals with Sidekick',
    title: 'Unlock Sidekick goal creation',
    description:
      'Describe the goal you want and Kylrix drafts a clear title, milestones, priority, due date, and tags in the live preview. Refine it with follow-up prompts until it is ready.',
    chips: ['Agentic edits', 'Live preview', 'Smart planning'],
    note: 'Close this drawer to keep your typed prompt. Upgrading unlocks Sidekick goal creation whenever you send a prompt, and your goal draft is saved locally as you work.',
  },
  event: {
    key: 'event-ai-upgrade',
    subtitle: 'Upgrade to draft events with Sidekick',
    title: 'Unlock Sidekick event creation',
    description:
      'Describe the event you want and Kylrix drafts a title, schedule, location, meeting link, and details in the live preview. Refine it with follow-up prompts until it is ready.',
    chips: ['Agentic edits', 'Live preview', 'Smart scheduling'],
    note: 'Close this drawer to keep your typed prompt. Upgrading unlocks Sidekick event creation whenever you send a prompt, and your event draft is saved locally as you work.',
  },
  feed: {
    key: 'feed-ai-upgrade',
    subtitle: 'Upgrade to draft posts with Sidekick',
    title: 'Unlock Sidekick feed creation',
    description:
      'Describe the post or article you want and Kylrix drafts a title, body, category, and accent in the live preview. Refine it with follow-up prompts until it is ready.',
    chips: ['Agentic edits', 'Live preview', 'Posts & articles'],
    note: 'Close this drawer to keep your typed prompt. Upgrading unlocks Sidekick feed creation whenever you send a prompt, and your draft is saved locally as you work.',
  },
}

export function UpgradeSidebar({
  open,
  onClose,
  feature = 'form',
}: {
  open: boolean
  onClose: () => void
  feature?: UpgradeFeature
}) {
  const copy = UPGRADE_COPY[feature]
  useSidebarPanel(open, {
    key: copy.key,
    width: 460,
    presentation: 'fullscreen',
    onClose,
    render: (api) => <UpgradeContent api={api} feature={feature} />,
  })
  return null
}

function UpgradeContent({ api, feature }: { api: SidebarLayerApi; feature: UpgradeFeature }) {
  const copy = UPGRADE_COPY[feature]
  const navigate = useNavigate()

  const goToCheckout = async (planId: 'PRO_MONTH' | 'TEAMS_MONTH') => {
    api.close()
    await navigate({
      to: '/billing/checkout',
      search: { planId, months: '1', method: 'CRYPTO' },
    })
  }

  const goToPricing = async () => {
    api.close()
    await navigate({ to: '/pricing' })
  }

  return (
    <SidebarFrame
      icon={<Sparkles size={15} />}
      accent={ACCENT}
      title="Create with Sidekick"
      subtitle={copy.subtitle}
      onClose={() => api.close()}
      bodyClassName="p-4"
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} className="h-11 flex-1">
            Not now
          </SidebarGhostButton>
          <button
            type="button"
            onClick={() => void goToPricing()}
            className="inline-flex h-11 flex-[1.35] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 text-xs font-extrabold text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            View all plans
            <ArrowRight size={14} />
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <section className="ob-depth-card rounded-[22px] border border-[#6366F1]/35 bg-[#6366F1]/10 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-[#6366F1]/35 bg-[#6366F1]/15 text-white">
              <Sparkles size={20} />
            </span>
            <div className="min-w-0">
              <p className="m-0 font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase">
                Pro &amp; Teams
              </p>
              <h3 className="m-0 mt-1 text-base leading-tight font-black text-white [font-family:var(--font-display)]">
                {copy.title}
              </h3>
              <p className="m-0 mt-1.5 text-xs leading-5 font-medium text-white">
                {copy.description}
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex flex-wrap gap-2">
            {copy.chips.map((label) => (
              <span
                key={label}
                className="inline-flex items-center rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[10px] font-bold text-white"
              >
                {label}
              </span>
            ))}
          </div>
        </section>

        {PLANS.map((plan) => (
          <section
            key={plan.id}
            className="rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="m-0 font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase">
                  {plan.name}
                </p>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-white [font-family:var(--font-display)]">
                    {plan.price}
                  </span>
                  <span className="text-[11px] font-semibold text-white">{plan.cadence}</span>
                </div>
              </div>
              <span className="rounded-lg border border-[#6366F1]/35 bg-[#6366F1]/15 px-2 py-1 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                {plan.name}
              </span>
            </div>
            <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              {plan.features.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[11px] leading-5 text-white">
                  <Check size={13} className="mt-0.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => void goToCheckout(plan.id)}
              className="mt-4 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#6366F1] px-4 text-xs font-extrabold text-white transition-all hover:brightness-110"
            >
              Choose {plan.name}
              <ArrowRight size={14} />
            </button>
          </section>
        ))}

        <p className="m-0 px-1 text-[11px] leading-5 text-white">{copy.note}</p>
      </div>
    </SidebarFrame>
  )
}
