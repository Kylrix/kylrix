// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  staticPageHead: vi.fn((...args: unknown[]) => ({ head: args })),
  redirect: vi.fn((options: unknown) => ({ redirect: options })),
  navigate: vi.fn(),
  useSearch: vi.fn(() => ({})),
  loaderData: undefined as unknown,
  getCurrentSession: vi.fn(),
  getAdminGate: vi.fn(),
  isAdminSection: vi.fn((value: unknown) => value === 'dashboard' || value === 'security'),
  assign: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.useSearch(),
  }),
  redirect: mocks.redirect,
  useNavigate: () => mocks.navigate,
  Link: ({ to, children, ...rest }: { to: string; children: unknown }) => (
    <a href={to} {...rest}>
      {children as never}
    </a>
  ),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/admin', () => ({
  getAdminGate: mocks.getAdminGate,
}))

vi.mock('../components/auth/LoginPanel', () => ({
  LoginPanel: ({ inline, onSuccess }: { inline?: boolean; onSuccess?: () => void }) => (
    <button data-inline={String(inline)} onClick={onSuccess}>
      login-panel
    </button>
  ),
}))

vi.mock('../components/admin/AdminConsole', () => ({
  AdminConsole: ({
    admin,
    section,
    onSectionChange,
  }: {
    admin: unknown
    section: string
    onSectionChange: (next: string) => void
  }) => (
    <div data-testid="admin-console">
      <span data-admin={String(admin)} data-section={section} />
      <button onClick={() => onSectionChange('security')}>switch-section</button>
    </div>
  ),
  isAdminSection: mocks.isAdminSection,
}))

vi.mock('../components/shell/Topbar', () => ({
  Topbar: ({ signedIn }: { signedIn: boolean }) => (
    <div data-testid="topbar" data-signed-in={String(signedIn)} />
  ),
}))

import { Route as LoginRoute } from './login'
import { Route as SignInRoute } from './sign-in'
import { Route as AdminRoute } from './admin'
import { Route as DocsRoute } from './docs'

function thrownRedirect(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('Expected a redirect to be thrown')
}

const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useSearch.mockReturnValue({})
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getAdminGate.mockResolvedValue({
    state: 'authorized',
    admin: { role: 'admin' },
  })
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { assign: mocks.assign },
  })
})

afterEach(() => {
  if (originalLocationDescriptor) {
    Object.defineProperty(window, 'location', originalLocationDescriptor)
  }
})

describe('login and sign-in routes', () => {
  it.each([
    ['login', LoginRoute, 'signin'],
    ['sign-in', SignInRoute, 'signup'],
  ] as const)('%s route handles head, sessions, and rendering', async (_name, route, headKey) => {
    expect(route.head()).toEqual({ head: [headKey] })
    expect(mocks.staticPageHead).toHaveBeenCalledWith(headKey)

    await expect(route.beforeLoad()).resolves.toBeUndefined()

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('network'))
    await expect(route.beforeLoad()).resolves.toBeUndefined()

    mocks.getCurrentSession.mockResolvedValueOnce({ user: { id: 'u1' } })
    await expect(route.beforeLoad()).rejects.toEqual({ redirect: { to: '/app' } })

    const Component = route.component as () => ReactNode
    const { unmount } = render(Component())
    const panel = screen.getByRole('button', { name: 'login-panel' })
    expect(panel).toHaveAttribute('data-inline', 'true')
    fireEvent.click(panel)
    expect(mocks.assign).toHaveBeenCalledWith('/app')
    unmount()
  })
})

describe('admin route', () => {
  it('validates search, builds head, and gates access', async () => {
    expect(AdminRoute.validateSearch({ section: 'security' })).toEqual({ section: 'security' })
    expect(AdminRoute.validateSearch({ section: 'unknown' })).toEqual({ section: undefined })
    expect(AdminRoute.validateSearch({})).toEqual({ section: undefined })
    expect(AdminRoute.head()).toEqual({ head: ['admin'] })
    expect(mocks.staticPageHead).toHaveBeenCalledWith('admin')

    mocks.getAdminGate.mockResolvedValueOnce({ state: 'unauthenticated' })
    await expect(AdminRoute.loader()).rejects.toEqual({ redirect: { to: '/login' } })

    mocks.getAdminGate.mockResolvedValueOnce({ state: 'forbidden' })
    await expect(AdminRoute.loader()).rejects.toEqual({ redirect: { to: '/' } })

    mocks.getAdminGate.mockResolvedValueOnce({
      state: 'authorized',
      admin: { role: 'owner' },
    })
    await expect(AdminRoute.loader()).resolves.toEqual({ admin: { role: 'owner' } })
  })

  it('renders the admin console and handles section changes', () => {
    mocks.loaderData = { admin: { role: 'admin' } }
    const Component = AdminRoute.component as () => ReactNode
    const { container, unmount } = render(Component())
    expect(screen.getByTestId('admin-console')).toBeInTheDocument()
    expect(container.querySelector('[data-section="dashboard"]')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'switch-section' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/admin',
      search: { section: 'security' },
    })
    unmount()

    mocks.useSearch.mockReturnValueOnce({ section: 'security' })
    const second = render(Component())
    expect(second.container.querySelector('[data-section="security"]')).toBeInTheDocument()
  })
})

describe('docs route', () => {
  it('loads session state and renders documentation for both auth states', async () => {
    expect(DocsRoute.head()).toEqual({ head: ['docs'] })
    expect(mocks.staticPageHead).toHaveBeenCalledWith('docs')

    mocks.getCurrentSession.mockResolvedValueOnce({ user: { id: 'u1' } })
    await expect(DocsRoute.loader()).resolves.toEqual({ user: { id: 'u1' } })

    mocks.loaderData = { user: { id: 'u1' } }
    const Component = DocsRoute.component as () => ReactNode
    const { unmount } = render(Component())
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'true')
    expect(screen.getByRole('heading', { name: 'Build on Kylrix' })).toBeInTheDocument()
    unmount()

    mocks.loaderData = null
    render(Component())
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'false')
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
    })
  })
})
