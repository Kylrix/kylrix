import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  listScheduledJobs: vi.fn(),
  cancelScheduledJob: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: { id: string }) => { id: string } = (input) => input
    const builder = {
      validator: (fn: (input: { id: string }) => { id: string }) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) => handler({ data: validate(options?.data as { id: string }) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./scheduler', () => ({
  listScheduledJobs: mocks.listScheduledJobs,
  cancelScheduledJob: mocks.cancelScheduledJob,
}))

import { cancelMyScheduledJob, listMyScheduledJobs } from './scheduled-jobs'

const job = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  toolId: 'notify.user',
  status: 'pending',
  nextRunAt: 100,
  intervalSeconds: null,
  params: {},
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('listMyScheduledJobs', () => {
  it('returns an empty list without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await (listMyScheduledJobs as () => Promise<unknown>)()).toEqual([])
  })

  it('filters, sorts, limits, and maps upcoming jobs', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    const jobs = [
      job({ id: 'done', status: 'done' }),
      job({ id: 'late', nextRunAt: 300, toolId: 'agent.run', intervalSeconds: 60 }),
      job({ id: 'early', nextRunAt: 50, status: 'running', toolId: 'unknown.tool', params: { title: 'Named' } }),
      job({ id: 'empty-title', nextRunAt: 25, toolId: 'notify.email', params: { title: '' } }),
      job({ id: 'unknown-title', nextRunAt: 60, toolId: 'custom.tool', params: {} }),
      ...Array.from({ length: 25 }, (_, index) =>
        job({ id: `extra-${index}`, nextRunAt: 1000 + index }),
      ),
    ]
    mocks.listScheduledJobs.mockResolvedValue(jobs)
    const result = (await (listMyScheduledJobs as () => Promise<Array<Record<string, unknown>>>)())
    expect(result).toHaveLength(20)
    expect(result[0]).toEqual({
      id: 'empty-title',
      toolId: 'notify.email',
      title: 'Email message',
      status: 'pending',
      nextRunAt: 25,
      repeats: false,
    })
    expect(result[1]).toEqual({
      id: 'early',
      toolId: 'unknown.tool',
      title: 'Named',
      status: 'running',
      nextRunAt: 50,
      repeats: false,
    })
    expect(result[2]).toEqual({
      id: 'unknown-title',
      toolId: 'custom.tool',
      title: 'custom.tool',
      status: 'pending',
      nextRunAt: 60,
      repeats: false,
    })
    expect(result[3]).toMatchObject({
      id: 'late',
      title: 'Agent task',
      repeats: true,
    })
    expect(mocks.listScheduledJobs).toHaveBeenCalledWith('user-1', 100)
  })

  it('uses labels for all known tool types', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    const tools = [
      ['notify.user', 'Reminder'],
      ['notify.telegram', 'Telegram message'],
      ['flow.run', 'Flow run'],
      ['notify.email', 'Email message'],
    ]
    mocks.listScheduledJobs.mockResolvedValue(
      tools.map(([toolId], index) => job({ id: toolId, toolId, nextRunAt: index })),
    )
    const result = await (listMyScheduledJobs as () => Promise<Array<{ title: string }>>)()
    expect(result.map((item) => item.title)).toEqual(tools.map(([, label]) => label))
  })
})

describe('cancelMyScheduledJob', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(
      (cancelMyScheduledJob as (input: { data: { id: unknown } }) => Promise<unknown>)({
        data: { id: 42 },
      }),
    ).rejects.toThrow('Sign in to cancel reminders')
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
  })

  it('normalizes the job id and returns the cancellation result', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.cancelScheduledJob.mockResolvedValue(true)
    await expect(
      (cancelMyScheduledJob as (input: { data: { id: unknown } }) => Promise<unknown>)({
        data: { id: 42 },
      }),
    ).resolves.toEqual({ cancelled: true })
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', '42')
  })
})
