// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAdminGate: vi.fn(),
  staticPageHead: vi.fn((page: string) => ({ page })),
  navigate: vi.fn(),
  loaderData: { admin: { id: 'admin-1' } } as { admin: { id: string } },
  search: {} as { section?: string },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
  }),
  redirect: (options: unknown) => ({ __redirect: options }),
  useNavigate: () => mocks.navigate,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../server/admin', () => ({
  getAdminGate: mocks.getAdminGate,
}))

vi.mock('../components/admin/AdminConsole', () => ({
  isAdminSection: (value: unknown) => value === 'dashboard' || value === 'users',
  AdminConsole: ({
    admin,
    section,
    onSectionChange,
  }: {
    admin: { id: string }
    section: string
    onSectionChange: (next: string) => void
  }) => (
    <div>
      <span data-testid="admin">{admin.id}</span>
      <span data-testid="section">{section}</span>
      <button type="button" onClick={() => onSectionChange('users')}>
        change section
      </button>
    </div>
  ),
}))

import { Route } from './admin'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { admin: { id: 'admin-1' } }
  mocks.search = {}
  mocks.navigate.mockResolvedValue(undefined)
})

describe('admin route', () => {
  it('validates the section search parameter', () => {
    const validateSearch = (Route as any).validateSearch
    expect(validateSearch({ section: 'users' })).toEqual({ section: 'users' })
    expect(validateSearch({ section: 'invalid' })).toEqual({ section: undefined })
    expect(validateSearch({})).toEqual({ section: undefined })
    expect((Route as any).head()).toEqual({ page: 'admin' })
  })

  it('redirects according to the admin gate and returns allowed admins', async () => {
    mocks.getAdminGate.mockResolvedValueOnce({ state: 'unauthenticated' })
    let caught: unknown
    try {
      await (Route as any).loader()
    } catch (error) {
      caught = error
    }
    expect(caught).toEqual({ __redirect: { to: '/login' } })

    mocks.getAdminGate.mockResolvedValueOnce({ state: 'forbidden' })
    caught = undefined
    try {
      await (Route as any).loader()
    } catch (error) {
      caught = error
    }
    expect(caught).toEqual({ __redirect: { to: '/' } })

    mocks.getAdminGate.mockResolvedValueOnce({ state: 'allowed', admin: { id: 'a1' } })
    await expect((Route as any).loader()).resolves.toEqual({ admin: { id: 'a1' } })
  })

  it('renders the admin console and updates the section', () => {
    const Page = (Route as any).component
    const first = render(<Page />)
    expect(screen.getByTestId('admin')).toHaveTextContent('admin-1')
    expect(screen.getByTestId('section')).toHaveTextContent('dashboard')
    fireEvent.click(screen.getByRole('button', { name: 'change section' }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/admin', search: { section: 'users' } })
    first.unmount()

    mocks.search = { section: 'users' }
    render(<Page />)
    expect(screen.getByTestId('section')).toHaveTextContent('users')
  })
})
