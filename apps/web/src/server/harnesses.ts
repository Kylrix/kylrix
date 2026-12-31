import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { InboxError } from './inbox-errors'
import type { HarnessOverview } from '../lib/harnesses'
import {
  claimDriver,
  grantInstructor,
  heartbeatDriverClaim,
  listHarnessOverview,
  registerHarness,
  releaseDriverClaim,
  revokeInstructor,
} from './harnesses.server'

async function requireUserId(): Promise<string> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session?.user.id) throw new InboxError(401, 'Authentication required', 'unauthorized')
  return session.user.id
}

function asRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {}
}

export const listHarnessOverviewFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<HarnessOverview> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return { harnesses: [], claims: [], instructors: [] }
    return listHarnessOverview(userId)
  },
)

export const registerHarnessFn = createServerFn({ method: 'POST' })
  .validator(asRecord)
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return registerHarness(userId, data)
  })

export const claimDriverFn = createServerFn({ method: 'POST' })
  .validator(asRecord)
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return claimDriver(userId, data)
  })

export const heartbeatDriverClaimFn = createServerFn({ method: 'POST' })
  .validator(asRecord)
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return heartbeatDriverClaim(userId, data)
  })

export const releaseDriverClaimFn = createServerFn({ method: 'POST' })
  .validator(asRecord)
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return releaseDriverClaim(userId, data)
  })

export const grantInstructorFn = createServerFn({ method: 'POST' })
  .validator(asRecord)
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return grantInstructor(userId, data)
  })

export const revokeInstructorFn = createServerFn({ method: 'POST' })
  .validator(asRecord)
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return revokeInstructor(userId, data)
  })
