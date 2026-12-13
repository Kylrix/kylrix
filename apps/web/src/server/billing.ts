import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { apiBillingStatus } from './api-v1'
import type { BillingStatus } from './api-v1'

export const getBillingStatus = createServerFn({ method: 'GET' }).handler(
  async (): Promise<BillingStatus | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    return apiBillingStatus(session.user.id)
  },
)
