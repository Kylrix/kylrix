// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((page: string) => ({ page })),
  loginPanel: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
  redirect: (options: unknown) => ({ __redirect: options }),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../components/auth/LoginPanel', () => ({
  LoginPanel: (props: { inline?: boolean; onSuccess?: () => void }) => {
    mocks.loginPanel(props)
    return (
      <button type="button" onClick={props.onSuccess}>
        login panel
      </button>
    )
  },
}))

import { Route } from './login'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getCurrentSession.mockResolvedValue(null)
})

describe('login route', () => {
  it('builds head metadata and redirects authenticated users', async () => {
    expect((Route as any).head()).toEqual({ page: 'signin' })
    expect((Route as any).beforeLoad).toBeTypeOf('function')
    await expect((Route as any).beforeLoad()).resolves.toBeUndefined()

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    let caught: unknown
    try {
      await (Route as any).beforeLoad()
    } catch (error) {
      caught = error
    }
    expect(caught).toEqual({ __redirect: { to: '/app' } })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session down'))
    await expect((Route as any).beforeLoad()).resolves.toBeUndefined()
  })

  it('renders the inline login panel and navigates on success', () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const Page = (Route as any).component
    render(<Page />)
    expect(screen.getByRole('button', { name: 'login panel' })).toBeInTheDocument()
    expect(mocks.loginPanel).toHaveBeenCalledWith(expect.objectContaining({ inline: true }))
    fireEvent.click(screen.getByRole('button', { name: 'login panel' }))
    expect(assign).toHaveBeenCalledWith('/app')
    vi.unstubAllGlobals()
  })
})
