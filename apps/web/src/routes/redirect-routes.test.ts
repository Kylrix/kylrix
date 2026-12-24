import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((options: unknown) => ({ redirect: options })),
  staticPageHead: vi.fn((...args: unknown[]) => ({ head: args })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
  }),
  redirect: mocks.redirect,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

const appIndex = await import('./_app.app.index')
const settingsAgents = await import('./_app.settings.agents')
const totp = await import('./_app.totp')
const workspacesProject = await import('./_app.workspaces.$projectId')
const workspacesIndex = await import('./_app.workspaces.index')
const eId = await import('./e.$id')
const fId = await import('./f.$id')
const gId = await import('./g.$id')
const loginCode = await import('./login.$code')
const vaultTotp = await import('./vault.totp')
const pairCode = await import('./pair.$code')
const docsSplat = await import('./docs.$')

beforeEach(() => {
  vi.clearAllMocks()
})

function thrownRedirect(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('Expected a redirect to be thrown')
}

describe('redirect routes', () => {
  it('redirects legacy paths to their canonical routes', () => {
    expect(thrownRedirect(() => (appIndex.Route as any).beforeLoad())).toEqual({
      redirect: { to: '/ideas' },
    })
    expect(thrownRedirect(() => (settingsAgents.Route as any).beforeLoad())).toEqual({
      redirect: { to: '/settings', search: { tab: 'agents' } },
    })
    expect(thrownRedirect(() => (totp.Route as any).beforeLoad())).toEqual({
      redirect: { to: '/codes' },
    })
    expect(thrownRedirect(() => (vaultTotp.Route as any).beforeLoad())).toEqual({
      redirect: { to: '/codes' },
    })
    expect(thrownRedirect(() => (workspacesIndex.Route as any).beforeLoad())).toEqual({
      redirect: { to: '/app' },
    })
  })

  it('redirects parameterized routes preserving identifiers', () => {
    expect(
      thrownRedirect(() => (workspacesProject.Route as any).beforeLoad({ params: { projectId: 'ws-1' } })),
    ).toEqual({
      redirect: { to: '/workspace/$id', params: { id: 'ws-1' } },
    })
    expect(thrownRedirect(() => (eId.Route as any).beforeLoad({ params: { id: 'event-1' } }))).toEqual({
      redirect: { to: '/events/$id', params: { id: 'event-1' } },
    })
    expect(thrownRedirect(() => (fId.Route as any).beforeLoad({ params: { id: 'form-1' } }))).toEqual({
      redirect: { to: '/form/$id', params: { id: 'form-1' } },
    })
    expect(thrownRedirect(() => (gId.Route as any).beforeLoad({ params: { id: 'goal-1' } }))).toEqual({
      redirect: { to: '/goal/$id', params: { id: 'goal-1' } },
    })
    expect(thrownRedirect(() => (loginCode.Route as any).beforeLoad({ params: { code: 'abc' } }))).toEqual({
      redirect: { to: '/pair', search: { code: 'abc' } },
    })
    expect(thrownRedirect(() => (pairCode.Route as any).beforeLoad({ params: { code: 'xyz' } }))).toEqual({
      redirect: { to: '/pair', search: { code: 'xyz' } },
    })
  })

  it('builds pair page head metadata', () => {
    expect((pairCode.Route as any).head({ params: { code: 'xyz' } })).toEqual({
      head: ['pair', '/pair/xyz'],
    })
    expect(mocks.staticPageHead).toHaveBeenCalledWith('pair', '/pair/xyz')
  })

  it('redirects known docs slugs and falls back to the docs tree', () => {
    expect((docsSplat.Route as any).beforeLoad({ params: {} })).toBeUndefined()
    expect((docsSplat.Route as any).beforeLoad({ params: { _splat: '' } })).toBeUndefined()
    expect((docsSplat.Route as any).beforeLoad({ params: { _splat: '///' } })).toBeUndefined()

    expect(thrownRedirect(() => (docsSplat.Route as any).beforeLoad({ params: { _splat: 'api' } }))).toEqual({
      redirect: { href: 'https://github.com/Kylrix/kylrix/blob/master/docs/api.md' },
    })
    expect(
      thrownRedirect(() => (docsSplat.Route as any).beforeLoad({ params: { _splat: 'mcp/sub' } })),
    ).toEqual({
      redirect: { href: 'https://github.com/Kylrix/kylrix/blob/master/docs/mcp.md' },
    })
    expect(
      thrownRedirect(() => (docsSplat.Route as any).beforeLoad({ params: { _splat: 'unknown' } })),
    ).toEqual({
      redirect: { href: 'https://github.com/Kylrix/kylrix/tree/master/docs' },
    })
  })
})
