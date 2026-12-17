import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArchitectureShowcase } from './ArchitectureShowcase'
import { GetStartedModal } from './GetStartedModal'
import { HeroSection } from './HeroSection'
import { LandingFooter } from './LandingFooter'
import { Topbar } from '../shell/Topbar'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { PricingSection } from './PricingSection'
import { WorkflowExplorer } from './WorkflowExplorer'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import type { LandingPlan } from './PricingSection'
import type { SessionUser } from '../../server/session'

export function LandingShell({ user, mcpUri }: { user: SessionUser | null; mcpUri: string }) {
  const [modalPlan, setModalPlan] = useState<LandingPlan | null>(null)
  const { open: openLogin } = useLoginDrawer()
  const navigate = useNavigate()

  const enter = (plan: LandingPlan) => {
    if (!user) {
      setModalPlan(plan)
      return
    }
    void navigate({ to: plan === 'pro' || plan === 'teams' ? '/pricing' : '/app' })
  }

  const continueFromModal = (plan: 'free' | 'pro' | 'teams') => {
    setModalPlan(null)
    if (!user) {
      openLogin()
      return
    }
    void navigate({ to: plan === 'free' ? '/app' : '/pricing' })
  }

  return (
    <div className="landing-shell relative min-h-dvh bg-[#161412] pt-[88px] text-white">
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

      {modalPlan && (
        <GetStartedModal
          initialPlan={modalPlan}
          mcpUri={mcpUri}
          onClose={() => setModalPlan(null)}
          onContinue={continueFromModal}
        />
      )}
    </div>
  )
}
