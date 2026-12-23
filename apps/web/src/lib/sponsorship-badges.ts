export type BadgeTier = 'supporter' | 'patron' | 'builder' | 'sovereign' | 'custom'

export type BadgeDefinition = {
  id: string
  tier: BadgeTier
  name: string
  description: string
  minAmountUsd: number
  icon: string
  color: string
}

export const SPONSOR_BADGE_DEFINITIONS: Record<string, BadgeDefinition> = {
  sponsor_supporter: {
    id: 'sponsor_supporter',
    tier: 'supporter',
    name: 'Kylrix Supporter',
    description: 'Backed the open-source mission with community support.',
    minAmountUsd: 5,
    icon: 'heart',
    color: '#EC4899',
  },
  sponsor_patron: {
    id: 'sponsor_patron',
    tier: 'patron',
    name: 'Sovereign Patron',
    description: 'Empowers ongoing development and independent infrastructure.',
    minAmountUsd: 25,
    icon: 'sparkles',
    color: '#6366F1',
  },
  sponsor_builder: {
    id: 'sponsor_builder',
    tier: 'builder',
    name: 'Ecosystem Builder',
    description: 'Major backer accelerating core features and protocol research.',
    minAmountUsd: 100,
    icon: 'hammer',
    color: '#10B981',
  },
  sponsor_sovereign: {
    id: 'sponsor_sovereign',
    tier: 'sovereign',
    name: 'Founding Sponsor',
    description: 'Top-tier founding sponsor securing long-term development.',
    minAmountUsd: 500,
    icon: 'crown',
    color: '#F59E0B',
  },
}

export function resolveBadgeForAmount(amountUsd: number): BadgeDefinition | null {
  if (amountUsd >= 500) return SPONSOR_BADGE_DEFINITIONS.sponsor_sovereign
  if (amountUsd >= 100) return SPONSOR_BADGE_DEFINITIONS.sponsor_builder
  if (amountUsd >= 25) return SPONSOR_BADGE_DEFINITIONS.sponsor_patron
  if (amountUsd >= 5) return SPONSOR_BADGE_DEFINITIONS.sponsor_supporter
  return null
}
