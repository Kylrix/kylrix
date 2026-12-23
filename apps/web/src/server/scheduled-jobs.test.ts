import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  listScheduledJobs: vi.fn(),
  cancelScheduledJob: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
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

const call = (fn: unknown, data?: unknown) => {
  const wrapped = fn as (options?: { data?: unknown }) => Promise<unknown>
  return data === undefined ? wrapped() : wrapped({ data })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockReset()
  mocks.getSession.mockResolvedValue({ user: { id: 'u-1' } })
  mocks.listScheduledJobs.mockReset()
  mocks.cancelScheduledJob.mockReset()
})

describe('listMyScheduledJobs', () => {
  it('returns an empty list when signed out', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(listMyScheduledJobs)).resolves.toEqual([])
    expect(mocks.listScheduledJobs).not.toHaveBeenCalled()
  })

  it('filters, sorts, limits, and maps upcoming jobs', async () => {
    mocks.listScheduledJobs.mockResolvedValue([
      { id: 'done', toolId: 'agent.run', status: 'done', nextRunAt: 1, intervalSeconds: null, params: {} },
      { id: 'late', toolId: 'unknown.tool', status: 'pending', nextRunAt: 30, intervalSeconds: 0, params: {} },
      { id: 'run', toolId: 'flow.run', status: 'running', nextRunAt: 10, intervalSeconds: 60, params: { title: 'Named' } },
      { id: 'blank', toolId: 'notify.email', status: 'pending', nextRunAt: 20, intervalSeconds: null, params: { title: '' } },
      { id: 'num', toolId: 'notify.user', status: 'pending', nextRunAt: 15, intervalSeconds: null, params: { title: 5 } },
    ])
    await expect(call(listMyScheduledJobs)).resolves.toEqual([
      { id: 'run', toolId: 'flow.run', title: 'Named', status: 'running', nextRunAt: 10, repeats: true },
      { id: 'num', toolId: 'notify.user', title: 'Reminder', status: 'pending', nextRunAt: 15, repeats: false },
      { id: 'blank', toolId: 'notify.email', title: 'Email message', status: 'pending', nextRunAt: 20, repeats: false },
      { id: 'late', toolId: 'unknown.tool', title: 'unknown.tool', status: 'pending', nextRunAt: 30, repeats: true },
    ])
    expect(mocks.listScheduledJobs).toHaveBeenCalledWith('u-1', 100)
  })

  it('maps all known tool labels and slices to twenty jobs', async () => {
    mocks.listScheduledJobs.mockResolvedValue(
      Array.from({ length: 23 }, (_, index) => ({
        id: `job-${index}`,
        toolId: 'notify.telegram',
        status: 'pending',
        nextRunAt: index,
        intervalSeconds: null,
        params: {},
      })),
    )
    const result = (await call(listMyScheduledJobs)) as Array<{ id: string; title: string }>
    expect(result).toHaveLength(20)
    expect(result[0]).toMatchObject({ id: 'job-0', title: 'Telegram message' })

    mocks.listScheduledJobs.mockResolvedValue([
      { id: 'a', toolId: 'agent.run', status: 'pending', nextRunAt: 1, intervalSeconds: null, params: {} },
      { id: 'b', toolId: 'notify.email', status: 'pending', nextRunAt: 2, intervalSeconds: null, params: {} },
      { id: 'c', toolId: 'notify.user', status: 'pending', nextRunAt: 3, intervalSeconds: null, params: {} },
    ])
    const labels = ((await call(listMyScheduledJobs)) as Array<{ title: string }>).map(
      (job) => job.title,
    )
    expect(labels).toEqual(['Agent task', 'Email message', 'Reminder'])
  })
})

describe('cancelMyScheduledJob', () => {
  it('requires a signed-in session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(cancelMyScheduledJob, { id: 'job-1' })).rejects.toThrow(
      'Sign in to cancel reminders',
    )
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
  })

  it('stringifies the id and returns the cancellation result', async () => {
    mocks.cancelScheduledJob.mockResolvedValue(true)
    await expect(call(cancelMyScheduledJob, { id: 42 })).resolves.toEqual({ cancelled: true })
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('u-1', '42')

    mocks.cancelScheduledJob.mockResolvedValue(false)
    await expect(call(cancelMyScheduledJob, {})).resolves.toEqual({ cancelled: false })
    expect(mocks.cancelScheduledJob).toHaveBeenLastCalledWith('u-1', 'undefined')
  })
})
