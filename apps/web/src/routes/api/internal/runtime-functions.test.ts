import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  runDueScheduledJobs: vi.fn(),
  purgeExpiredTrash: vi.fn(),
  purgeInactiveUnverifiedAccounts: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../../../server/scheduler', () => ({
  runDueScheduledJobs: mocks.runDueScheduledJobs,
}))

vi.mock('../../../server/trash', () => ({
  purgeExpiredTrash: mocks.purgeExpiredTrash,
}))

vi.mock('../../../server/unverified-cleanup', () => ({
  purgeInactiveUnverifiedAccounts: mocks.purgeInactiveUnverifiedAccounts,
}))

import { Route } from './runtime-functions'

const SECRET = 's'.repeat(32)
const originalSecret = process.env.KYLRIX_INTERNAL_JOBS_SECRET

const post = (headers: Record<string, string>, body?: string) =>
  (Route as any).server.handlers.POST({
    request: new Request('https://kylrix.tech/api/internal/runtime-functions', {
      method: 'POST',
      headers,
      body,
    }),
  })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.KYLRIX_INTERNAL_JOBS_SECRET = SECRET
  mocks.runDueScheduledJobs.mockResolvedValue({ ran: 1 })
  mocks.purgeExpiredTrash.mockResolvedValue({ purged: 2 })
  mocks.purgeInactiveUnverifiedAccounts.mockResolvedValue({ removed: 3 })
})

afterEach(() => {
  if (originalSecret === undefined) delete process.env.KYLRIX_INTERNAL_JOBS_SECRET
  else process.env.KYLRIX_INTERNAL_JOBS_SECRET = originalSecret
})

describe('internal runtime functions route', () => {
  it('requires a long configured shared secret', async () => {
    delete process.env.KYLRIX_INTERNAL_JOBS_SECRET
    let response = await post({})
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'Scheduler secret is not configured' })

    process.env.KYLRIX_INTERNAL_JOBS_SECRET = '   short   '
    response = await post({})
    expect(response.status).toBe(503)
  })

  it('rejects missing or mismatched secrets', async () => {
    let response = await post({})
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'Unauthorized' })

    response = await post({ 'x-kylrix-jobs-secret': 'wrong-length' })
    expect(response.status).toBe(401)

    response = await post({ 'x-kylrix-jobs-secret': 'x'.repeat(32) })
    expect(response.status).toBe(401)
  })

  it('validates JSON and job names', async () => {
    const auth = { 'x-kylrix-jobs-secret': SECRET }

    let response = await post(auth, 'not-json')
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Invalid JSON body' })

    response = await post(auth, JSON.stringify({ job: 'unknown' }))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Unsupported system job' })
  })

  it('runs each supported system job with optional numeric limits', async () => {
    const headers = { 'x-kylrix-jobs-secret': `  ${SECRET}  ` }

    let response = await post(
      headers,
      JSON.stringify({ job: 'run_scheduled_jobs', payload: { batchSize: 5, budgetMs: 100 } }),
    )
    expect(await response.json()).toEqual({ ran: 1 })
    expect(mocks.runDueScheduledJobs).toHaveBeenCalledWith({ limit: 5, budgetMs: 100 })

    response = await post(headers, JSON.stringify({ job: 'purge_trash' }))
    expect(await response.json()).toEqual({ purged: 2 })
    expect(mocks.purgeExpiredTrash).toHaveBeenCalledWith({
      limit: undefined,
      budgetMs: undefined,
    })

    response = await post(
      headers,
      JSON.stringify({ job: 'purge_unverified', payload: { batchSize: 'nope', budgetMs: 25 } }),
    )
    expect(await response.json()).toEqual({ removed: 3 })
    expect(mocks.purgeInactiveUnverifiedAccounts).toHaveBeenCalledWith({
      limit: undefined,
      budgetMs: 25,
    })
  })
})
