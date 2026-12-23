// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false, workspace: null as any, id: 'w1', offline: false },
  params: { id: undefined as string | undefined },
  matches: [] as { params: Record<string, unknown> }[],
  readCache: vi.fn(),
  refreshShell: vi.fn(),
  getCurrentSession: vi.fn(),
  listWorkspaces: vi.fn(),
  navigate: vi.fn(),
  pageHead: vi.fn((options: unknown) => ({ head: options })),
  ogImageUrl: vi.fn((options: unknown) => ({ image: options })),
  plainExcerpt: vi.fn((text: string | undefined, fallback: string, max: number) =>
    text ? text.slice(0, max) : fallback,
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  Outlet: () => <div data-testid="outlet" />,
  useNavigate: () => mocks.navigate,
  useParams: () => mocks.params,
  useRouterState: ({ select }: { select: (state: { matches: typeof mocks.matches }) => unknown }) =>
    select({ matches: mocks.matches }),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../lib/offline/store', () => ({
  readCache: mocks.readCache,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  refreshShell: mocks.refreshShell,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/workspaces', () => ({
  listWorkspaces: mocks.listWorkspaces,
}))

vi.mock('../components/brand/Logo', () => ({
  Logo: ({ to }: { to: string }) => <a href={to}>logo</a>,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button className={className}>Sign in</button>
  ),
}))

import { Route } from './workspace.$id'

const ws = { id: 'w1', name: 'Alpha', description: 'Shared space' }

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.loaderData = { signedIn: false, workspace: null, id: 'w1', offline: false }
  mocks.params = { id: undefined }
  mocks.matches = []
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.listWorkspaces.mockResolvedValue([])
  mocks.readCache.mockResolvedValue([])
  mocks.refreshShell.mockResolvedValue(undefined)
  mocks.navigate.mockResolvedValue(undefined)
})

describe('shared workspace route', () => {
  it('loads matching workspaces for signed-in users and handles unauthenticated state', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.listWorkspaces.mockResolvedValueOnce([ws, { id: 'w2', name: 'Beta' }])
    await expect((Route as any).loader({ params: { id: 'w1' } })).resolves.toEqual({
      signedIn: true,
      workspace: ws,
      id: 'w1',
      offline: false,
    })

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.listWorkspaces.mockResolvedValueOnce([])
    await expect((Route as any).loader({ params: { id: 'missing' } })).resolves.toEqual({
      signedIn: true,
      workspace: null,
      id: 'missing',
      offline: false,
    })

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.listWorkspaces.mockClear()
    await expect((Route as any).loader({ params: { id: 'w1' } })).resolves.toEqual({
      signedIn: false,
      workspace: null,
      id: 'w1',
      offline: false,
    })
    expect(mocks.listWorkspaces).not.toHaveBeenCalled()
  })

  it('falls back to cached workspaces when offline', async () => {
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    mocks.readCache.mockResolvedValueOnce([
      { user: { id: 'u1' }, workspaces: [ws] },
    ])
    await expect((Route as any).loader({ params: { id: 'w1' } })).resolves.toEqual({
      signedIn: true,
      workspace: ws,
      id: 'w1',
      offline: true,
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    mocks.readCache.mockResolvedValueOnce([])
    await expect((Route as any).loader({ params: { id: 'w1' } })).resolves.toEqual({
      signedIn: false,
      workspace: null,
      id: 'w1',
      offline: true,
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    mocks.readCache.mockResolvedValueOnce([{ user: null, workspaces: [ws] }])
    await expect((Route as any).loader({ params: { id: 'missing' } })).resolves.toEqual({
      signedIn: false,
      workspace: null,
      id: 'missing',
      offline: true,
    })
  })

  it('builds metadata with workspace details or fallbacks', () => {
    expect((Route as any).head({ loaderData: { workspace: null }, params: { id: 'w1' } })).toEqual({
      head: {
        title: 'Shared workspace · Kylrix',
        description: 'A shared workspace on Kylrix.',
        path: '/workspace/w1',
        image: { image: { kind: 'workspace', id: 'w1' } },
        imageAlt: 'Shared workspace',
      },
    })
    expect(
      (Route as any).head({
        loaderData: { workspace: { name: '', description: 'Desc' } },
        params: { id: 'w2' },
      }).head,
    ).toEqual({
      title: 'Shared workspace · Kylrix',
      description: 'Desc',
      path: '/workspace/w2',
      image: { image: { kind: 'workspace', id: 'w2' } },
      imageAlt: 'Shared workspace',
    })
  })

  it('renders nested invite routes through the outlet', () => {
    mocks.matches = [{ params: { inviteCode: 'invite-1' } }]
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByTestId('outlet')).toBeInTheDocument()
  })

  it('renders workspace details and handles opening', async () => {
    let resolveRefresh!: () => void
    mocks.refreshShell.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveRefresh = resolve
      }),
    )
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    mocks.loaderData = { signedIn: true, workspace: ws, id: 'w1', offline: false }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Shared space')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: /Open workspace/ })
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: /Open workspace/ })).toBeDisabled()

    await act(async () => {
      resolveRefresh()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    expect(localStorage.getItem('kylrix_active_workspace')).toBe('w1')
    expect(dispatchSpy).toHaveBeenCalledWith(expect.any(CustomEvent))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
    expect(screen.getByRole('button', { name: /Open workspace/ })).not.toBeDisabled()
    dispatchSpy.mockRestore()
  })

  it('renders signed-in unavailable and signed-out unavailable states', () => {
    const Page = (Route as any).component as () => ReactNode
    mocks.loaderData = { signedIn: true, workspace: null, id: 'w1', offline: false }
    mocks.params = { id: 'param-id' }
    const signedIn = render(<Page />)
    expect(screen.getByText('This workspace is not available')).toBeInTheDocument()
    expect(screen.getByText('Workspace param-id')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
    signedIn.unmount()

    mocks.loaderData = { signedIn: false, workspace: null, id: 'fallback-id', offline: true }
    mocks.params = { id: '' }
    const signedOut = render(<Page />)
    expect(screen.getByText('Sign in to open this workspace')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(2)
    expect(screen.queryByText('Workspace fallback-id')).not.toBeInTheDocument()
    signedOut.unmount()

    mocks.loaderData = { signedIn: true, workspace: null, id: 'fallback-id', offline: false }
    mocks.params = { id: undefined }
    render(<Page />)
    expect(screen.getByText('Workspace fallback-id')).toBeInTheDocument()
  })

  it('ignores refresh failures and renders workspaces without descriptions', async () => {
    mocks.refreshShell.mockRejectedValueOnce(new Error('failed'))
    mocks.loaderData = {
      signedIn: false,
      workspace: { id: 'w1', name: 'Minimal', description: '' },
      id: 'w1',
      offline: true,
    }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByText('Minimal')).toBeInTheDocument()
    expect(screen.queryByText('Shared space')).not.toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Open workspace/ }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
  })
})
