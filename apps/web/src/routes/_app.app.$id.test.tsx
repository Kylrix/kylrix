// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  params: { id: 'w1' },
  loaderData: { userId: 'u1' as string | null },
  navigate: vi.fn(),
  setActive: vi.fn(),
  useWorkspace: vi.fn(),
  useShellSession: vi.fn(),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((page: string) => ({ page })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useParams: () => mocks.params,
    useLoaderData: () => mocks.loaderData,
  }),
  useNavigate: () => mocks.navigate,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/workspace/WorkspaceProvider', () => ({
  useWorkspace: mocks.useWorkspace,
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: mocks.useShellSession,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

import { Route } from './_app.app.$id'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.params = { id: 'w1' }
  mocks.loaderData = { userId: 'u1' }
  mocks.useShellSession.mockReturnValue({ user: { id: 'u1' } })
  mocks.useWorkspace.mockReturnValue({
    workspaces: [{ id: 'w1' }, { id: 'w2' }],
    setActive: mocks.setActive,
  })
  mocks.navigate.mockResolvedValue(undefined)
})

describe('app workspace deep link route', () => {
  it('builds head metadata and loads user id on the client or server', async () => {
    expect((Route as any).head()).toEqual({ page: 'app' })
    mocks.getShellState.mockReturnValue({ user: { id: 'shell-user' } })
    await expect((Route as any).loader()).resolves.toEqual({ userId: 'shell-user' })

    mocks.getShellState.mockReturnValue(null)
    await expect((Route as any).loader()).resolves.toEqual({ userId: null })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'session-user' })
      await expect((Route as any).loader()).resolves.toEqual({ userId: 'session-user' })
      mocks.getCurrentSession.mockRejectedValueOnce(new Error('down'))
      await expect((Route as any).loader()).resolves.toEqual({ userId: null })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })

  it('clears the active workspace for personal deep links', () => {
    const Page = (Route as any).component
    mocks.params = { id: 'u1' }
    const { container } = render(<Page />)
    expect(mocks.setActive).toHaveBeenCalledWith(null)
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas', replace: true })
    expect(container.querySelector('svg')).toBeInTheDocument()
  })

  it('activates a matching workspace or falls back to the workspace list', () => {
    const Page = (Route as any).component
    const first = render(<Page />)
    expect(mocks.setActive).toHaveBeenCalledWith('w1')
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas', replace: true })
    first.unmount()

    mocks.setActive.mockClear()
    mocks.navigate.mockClear()
    mocks.params = { id: 'missing' }
    const second = render(<Page />)
    expect(mocks.setActive).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/workspaces', replace: true })
    second.unmount()

    mocks.navigate.mockClear()
    mocks.useWorkspace.mockReturnValue({ workspaces: [], setActive: mocks.setActive })
    render(<Page />)
    expect(mocks.setActive).not.toHaveBeenCalled()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('prefers the live shell user id and falls back to loader data', () => {
    const Page = (Route as any).component
    mocks.params = { id: 'u1' }
    mocks.loaderData = { userId: 'u1' }
    mocks.useShellSession.mockReturnValue({ user: null })
    const first = render(<Page />)
    expect(mocks.setActive).toHaveBeenCalledWith(null)
    first.unmount()

    mocks.setActive.mockClear()
    mocks.params = { id: 'u2' }
    mocks.useShellSession.mockReturnValue({ user: { id: 'u2' } })
    render(<Page />)
    expect(mocks.setActive).toHaveBeenCalledWith(null)
  })
})
