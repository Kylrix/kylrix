import { useEffect } from 'react'
import type { CSSProperties } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArchitectureShowcase } from './ArchitectureShowcase'
import { GetStartedSidebar } from './GetStartedSidebar'
import { HeroSection } from './HeroSection'
import { LandingFooter } from './LandingFooter'
import { Topbar } from '../shell/Topbar'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { PricingSection } from './PricingSection'
import { WorkflowExplorer } from './WorkflowExplorer'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import type { LandingPlan } from './PricingSection'
import type { SessionUser } from '../../server/session'

export function LandingShell({ user, mcpUri }: { user: SessionUser | null; mcpUri: string }) {
  const { open: openSidebar, close: closeSidebar, width: railWidth } = useNativeSidebar()
  const { open: openLogin } = useLoginDrawer()
  const navigate = useNavigate()

  useEffect(() => () => closeSidebar('landing-get-started'), [closeSidebar])

  const showGetStarted = (plan: LandingPlan) => {
    openSidebar({
      key: 'landing-get-started',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 76,
      render: (api) => (
        <GetStartedSidebar
          key={plan}
          initialPlan={plan}
          mcpUri={mcpUri}
          onClose={() => api.close()}
          onContinue={(nextPlan) => {
            api.close()
            if (!user) {
              openLogin()
              return
            }
            void navigate({ to: nextPlan === 'free' ? '/app' : '/pricing' })
          }}
        />
      ),
    })
  }

  const enter = (plan: LandingPlan) => {
    if (!user) {
      showGetStarted(plan)
      return
    }
    void navigate({ to: plan === 'pro' || plan === 'teams' ? '/pricing' : '/app' })
  }

  return (
    <div
      style={{ '--landing-rail-w': `${railWidth}px` } as CSSProperties}
      className="landing-shell relative min-h-dvh bg-[var(--ob-canvas)] pt-[88px] text-[var(--ob-text-strong)] transition-[margin-right] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] md:mr-[var(--landing-rail-w)]"
    >
      <Topbar
        signedIn={Boolean(user)}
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
      <HeroSection onGetStarted={() => enter('free')} mcpUri={mcpUri} />
      <ArchitectureShowcase />
      <WorkflowExplorer mcpUri={mcpUri} />
      <PricingSection onSelectPlan={enter} />
      <LandingFooter onGetStarted={() => enter('free')} />
    </div>
  )
}
