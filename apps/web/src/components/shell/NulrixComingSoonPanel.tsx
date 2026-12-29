import { Inbox, Sparkles, Wallet } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame, sidebarAccentStyle } from '../sidebar/SidebarChrome'

export type NulrixFeature = 'inbox' | 'wallet'

const FEATURE_META: Record<
  NulrixFeature,
  {
    title: string
    icon: typeof Inbox
    accent: string
    heading: string
    body: string
  }
> = {
  inbox: {
    title: 'Inbox',
    icon: Inbox,
    accent: '#6366F1',
    heading: 'Talk to people and their agents',
    body: "Inbox is coming soon with Nulrix. You'll be able to message other people, talk with their agents, and keep every conversation in one simple place.",
  },
  wallet: {
    title: 'Wallet',
    icon: Wallet,
    accent: '#10B981',
    heading: 'Get your agents paid',
    body: "Wallet is coming soon with Nulrix. Each agent will get its own address so it can be paid directly, and you'll be able to see what it earns in one place.",
  },
}

function ComingSoonContent({
  api,
  feature,
}: {
  api: SidebarLayerApi
  feature: NulrixFeature
}) {
  const meta = FEATURE_META[feature]
  const Icon = meta.icon

  return (
    <SidebarFrame
      icon={<Icon size={15} />}
      accent={meta.accent}
      title={meta.title}
      subtitle="Coming soon with Nulrix"
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-widest uppercase"
            style={sidebarAccentStyle(meta.accent)}
          >
            <Sparkles size={11} />
            Coming soon
          </span>
          <h3 className="mt-3 text-base leading-tight font-black tracking-tight text-white [font-family:var(--font-display)]">
            {meta.heading}
          </h3>
          <p className="mt-2 text-sm leading-6 font-medium text-white">{meta.body}</p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
            style={sidebarAccentStyle(meta.accent)}
          >
            <Sparkles size={15} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">Built with Nulrix</p>
            <p className="mt-0.5 text-[11px] leading-4 font-medium text-white">
              {meta.title} will connect to Nulrix in a future update.
            </p>
          </div>
        </div>
      </div>
    </SidebarFrame>
  )
}

export function NulrixComingSoonPanel({
  open,
  onClose,
  feature,
}: {
  open: boolean
  onClose: () => void
  feature: NulrixFeature
}) {
  useSidebarPanel(open, {
    key: `nulrix-${feature}`,
    width: 420,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => (
      <ComingSoonContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        feature={feature}
      />
    ),
  })
  return null
}
