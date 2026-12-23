import { beforeEach, describe, expect, it, vi } from 'vitest'

type MiddlewareOptions = {
  next: () => Promise<unknown>
  method: string
  data?: unknown
  request?: { headers: unknown }
  serverFnMeta?: { name?: string | null; filename?: string | null; id?: string | null }
}

const mocks = vi.hoisted(() => ({
  csrfFilter: undefined as ((ctx: { handlerType: string }) => boolean) | undefined,
  functionHandler: undefined as ((options: MiddlewareOptions) => Promise<unknown>) | undefined,
  startCallback: undefined as (() => unknown) | undefined,
  getRequestHeaders: vi.fn(() => ({ source: 'headers' })),
  getSession: vi.fn(),
  serverFnActionAndResource: vi.fn(),
  extractResourceId: vi.fn(),
  extractWorkspaceId: vi.fn(),
  auditRequestMetaFromRequest: vi.fn(),
  recordAuditEvent: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createCsrfMiddleware: (options: { filter: (ctx: { handlerType: string }) => boolean }) => {
    mocks.csrfFilter = options.filter
    return { csrf: true }
  },
  createMiddleware: () => ({
    server: (handler: (options: MiddlewareOptions) => Promise<unknown>) => {
      mocks.functionHandler = handler
      return { audit: true }
    },
  }),
  createStart: (callback: () => unknown) => {
    mocks.startCallback = callback
    return { start: true }
  },
}))

vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))

vi.mock('./server/audit', () => ({
  serverFnActionAndResource: mocks.serverFnActionAndResource,
  extractResourceId: mocks.extractResourceId,
  extractWorkspaceId: mocks.extractWorkspaceId,
  auditRequestMetaFromRequest: mocks.auditRequestMetaFromRequest,
  recordAuditEvent: mocks.recordAuditEvent,
}))

vi.mock('./server/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getRequestHeaders.mockReturnValue({ source: 'headers' })
  mocks.getSession.mockResolvedValue({ user: { id: 'u1', email: 'a@b.c' }, session: { id: 's1' } })
  mocks.serverFnActionAndResource.mockReturnValue({ action: 'read', resourceType: 'ideas' })
  mocks.extractResourceId.mockReturnValue('res-1')
  mocks.extractWorkspaceId.mockReturnValue(null)
  mocks.auditRequestMetaFromRequest.mockReturnValue({
    path: '/path',
    ip: '1.2.3.4',
    userAgent: 'agent',
  })
  mocks.recordAuditEvent.mockResolvedValue(undefined)
})

async function loadStart() {
  vi.resetModules()
  return import('./start')
}

function baseOptions(overrides: Partial<MiddlewareOptions> = {}): MiddlewareOptions {
  return {
    next: vi.fn().mockResolvedValue('result'),
    method: 'POST',
    data: { id: 'res-1' },
    serverFnMeta: { name: 'testFn', filename: 'file.ts', id: 'fn-1' },
    ...overrides,
  }
}

describe('start middleware', () => {
  it('filters csrf middleware to server functions and exports configured start', async () => {
    const { startInstance } = await loadStart()
    expect(startInstance).toEqual({ start: true })
    expect(mocks.csrfFilter?.({ handlerType: 'serverFn' })).toBe(true)
    expect(mocks.csrfFilter?.({ handlerType: 'request' })).toBe(false)
    expect(mocks.startCallback?.()).toEqual({
      requestMiddleware: [{ csrf: true }],
      functionMiddleware: [{ audit: true }],
    })
  })

  it('audits successful calls with session details and request headers', async () => {
    await loadStart()
    const options = baseOptions({
      request: { headers: { 'x-request': '1' } },
    })

    await expect(mocks.functionHandler?.(options)).resolves.toBe('result')

    expect(mocks.getRequestHeaders).not.toHaveBeenCalled()
    expect(mocks.getSession).toHaveBeenCalledWith({ headers: { 'x-request': '1' } })
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith({
      accountUserId: 'u1',
      actorUserId: 'u1',
      actorEmail: 'a@b.c',
      actorType: 'user',
      actorId: 's1',
      onBehalfOfUserId: 'u1',
      workspaceId: null,
      action: 'read',
      resourceType: 'ideas',
      resourceId: 'res-1',
      status: 'success',
      source: 'web',
      method: 'POST',
      path: '/path',
      ip: '1.2.3.4',
      userAgent: 'agent',
      metadata: {
        serverFn: 'testFn',
        serverFnId: 'fn-1',
        durationMs: expect.any(Number),
      },
    })
  })

  it('uses request headers fallback and records error messages for thrown errors', async () => {
    await loadStart()
    const error = new Error('boom')
    const options = baseOptions({
      next: vi.fn().mockRejectedValue(error),
      method: 'GET',
      data: undefined,
      serverFnMeta: undefined,
    })
    mocks.serverFnActionAndResource.mockReturnValue({ action: 'write', resourceType: 'workspaces' })
    mocks.extractWorkspaceId.mockReturnValue(null)
    mocks.extractResourceId.mockReturnValue('ws-1')

    await expect(mocks.functionHandler?.(options)).rejects.toBe(error)

    expect(mocks.getRequestHeaders).toHaveBeenCalled()
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws-1',
        status: 'error',
        method: 'GET',
        metadata: {
          serverFn: null,
          serverFnId: null,
          durationMs: expect.any(Number),
          error: 'boom',
        },
      }),
    )
  })

  it('uses a generic error message for non-error throws and explicit workspace ids', async () => {
    await loadStart()
    const options = baseOptions({
      next: vi.fn().mockRejectedValue('bad'),
      serverFnMeta: { name: null, id: null },
    })
    mocks.extractWorkspaceId.mockReturnValue('explicit-ws')

    await expect(mocks.functionHandler?.(options)).rejects.toBe('bad')

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'explicit-ws',
        status: 'error',
        metadata: expect.objectContaining({ error: 'Server function failed' }),
      }),
    )
  })

  it('treats missing sessions as anonymous and tolerates session lookup failures', async () => {
    await loadStart()
    mocks.getSession.mockResolvedValueOnce(null)
    await mocks.functionHandler?.(baseOptions())
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accountUserId: null,
        actorUserId: null,
        actorEmail: null,
        actorType: 'anonymous',
        actorId: null,
        onBehalfOfUserId: null,
      }),
    )

    mocks.getSession.mockResolvedValueOnce({ user: null, session: null })
    await mocks.functionHandler?.(baseOptions())
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        actorEmail: null,
        actorId: null,
        actorType: 'anonymous',
      }),
    )

    mocks.getSession.mockRejectedValueOnce(new Error('auth down'))
    await mocks.functionHandler?.(baseOptions())
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ actorType: 'anonymous' }),
    )
  })

  it('never lets audit failures affect the server function result', async () => {
    await loadStart()
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit down'))
    await expect(mocks.functionHandler?.(baseOptions())).resolves.toBe('result')
  })
})
