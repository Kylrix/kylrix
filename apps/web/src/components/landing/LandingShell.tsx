import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArchitectureShowcase } from './ArchitectureShowcase'
import { GetStartedModal } from './GetStartedModal'
import { HeroSection } from './HeroSection'
import { LandingFooter } from './LandingFooter'
import { LandingTopbar } from './LandingTopbar'
import { PricingSection } from './PricingSection'
import { WorkflowExplorer } from './WorkflowExplorer'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import type { LandingPlan } from './PricingSection'
import type { SessionUser } from '../../server/session'

export function LandingShell({ user }: { user: SessionUser | null }) {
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
    <div className="landing-shell min-h-dvh bg-[#161412] pt-[88px] text-white">
      <LandingTopbar user={user} />
      <HeroSection onGetStarted={() => enter('free')} />
      <ArchitectureShowcase />
      <WorkflowExplorer />
      <PricingSection onSelectPlan={enter} />
      <LandingFooter onGetStarted={() => enter('free')} />

      {modalPlan && (
        <GetStartedModal
          initialPlan={modalPlan}
          onClose={() => setModalPlan(null)}
          onContinue={continueFromModal}
        />
      )}
    </div>
  )
}
