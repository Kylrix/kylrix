import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from '../auth'
import { listEnabledPaymentMethods } from './providers'
import type { EnabledPaymentMethod } from './providers'
import { getPricingPlans } from './pricing'
import { startCheckoutForUser, validateStartCheckoutInput } from './checkout-actions'
import type { StartCheckoutResult } from './checkout-actions'

export type {
  StartCheckoutInput,
  StartCheckoutResult,
} from './checkout-actions'

export type BillingOptions = {
  enabled: boolean
  methods: EnabledPaymentMethod[]
  plans: Array<{ ledgerKey: string; name: string; priceUsd: number; description: string }>
}

/**
 * Commerce follows the deployment surface: self-hosting turns checkout off,
 * cloud keeps it on unless explicitly disabled. TanStack deployments do not
 * depend on NEXT_PUBLIC flags, so PRICING_TIERS_ENABLED alone must not gate.
 */
export function billingCommerceEnabled(): boolean {
  const selfHosted = (process.env.SELFHOSTED ?? process.env.SELFHOST_MODE ?? '').trim()
  if (['true', '1', 'yes', 'on'].includes(selfHosted.toLowerCase())) return false
  const explicit = process.env.BILLING_COMMERCE_ENABLED ?? process.env.PRICING_TIERS_ENABLED
  if (explicit === undefined || explicit.trim() === '') return true
  return ['true', '1', 'yes', 'on'].includes(explicit.trim().toLowerCase())
}

export const getBillingOptions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<BillingOptions> => {
    if (!billingCommerceEnabled()) return { enabled: false, methods: [], plans: [] }
    return {
      enabled: true,
      methods: listEnabledPaymentMethods(),
      plans: getPricingPlans().map((plan) => ({
        ledgerKey: plan.ledgerKey,
        name: plan.name,
        priceUsd: plan.priceUsd,
        description: plan.description,
      })),
    }
  },
)

export const startCheckout = createServerFn({ method: 'POST' })
  .validator(validateStartCheckoutInput)
  .handler(async ({ data }): Promise<StartCheckoutResult> => {
    if (!billingCommerceEnabled()) {
      return { ok: false, error: 'Checkout is disabled on this deployment.' }
    }
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) {
      return { ok: false, error: 'Sign in to continue checkout', authRequired: true }
    }
    return startCheckoutForUser({ id: session.user.id, email: session.user.email }, data)
  })
