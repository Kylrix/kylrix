// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  pathname: '/settings',
  invalidate: vi.fn(),
  purgeLocalAccountData: vi.fn(),
  getCurrentSession: vi.fn(),
  panelProps: null as null | {
    onClose: () => void
    onSuccess: () => void
    initialEmail?: string
    isAddAccount: boolean
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useLocation: () => ({ pathname: mocks.pathname }),
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('./LoginPanel', () => ({
  LoginPanel: (props: NonNullable<typeof mocks.panelProps>) => {
    mocks.panelProps = props
    return (
      <div data-testid="login-panel" data-add={String(props.isAddAccount)} data-email={props.initialEmail}>
        <button data-testid="panel-close" onClick={props.onClose}>panel-close</button>
        <button data-testid="panel-success" onClick={props.onSuccess}>panel-success</button>
      </div>
    )
  },
}))

vi.mock('../../lib/offline/store', () => ({
  purgeLocalAccountData: mocks.purgeLocalAccountData,
}))

vi.mock('../../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { LoginDrawer } from './LoginDrawer'
import { LoginDrawerProvider, useLoginDrawer } from './LoginDrawerProvider'

let mediaMatches = true
let mediaListener: (() => void) | null = null
const media = {
  get matches() {
    return mediaMatches
  },
  addEventListener: vi.fn((_event: string, listener: () => void) => {
    mediaListener = listener
  }),
  removeEventListener: vi.fn(),
}

function Host() {
  const { open } = useLoginDrawer()
  return (
    <>
      <button onClick={() => open()} data-testid="open-plain" />
      <button onClick={() => open({ email: 'user@example.com' })} data-testid="open-email" />
      <button onClick={() => open({ mode: 'add-account' })} data-testid="open-add" />
      <LoginDrawer />
    </>
  )
}

let locationValue: { search: string; assign: ReturnType<typeof vi.fn>; reload: ReturnType<typeof vi.fn> }
let originalLocation: PropertyDescriptor | undefined

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pathname = '/settings'
  mocks.purgeLocalAccountData.mockResolvedValue(undefined)
  mocks.getCurrentSession.mockResolvedValue({ locked: false })
  mocks.panelProps = null
  mediaMatches = true
  mediaListener = null
  document.body.style.overflow = ''
  locationValue = { search: '', assign: vi.fn(), reload: vi.fn() }
  originalLocation = Object.getOwnPropertyDescriptor(window, 'location')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: locationValue,
  })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => media),
  })
})

afterEach(() => {
  if (originalLocation) Object.defineProperty(window, 'location', originalLocation)
  document.body.style.overflow = ''
})

function openDrawer(id = 'open-plain') {
  fireEvent.click(screen.getByTestId(id))
}

describe('LoginDrawer', () => {
  it('renders nothing while closed and manages mobile scroll overflow', () => {
    const { container } = render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    openDrawer('open-email')
    expect(screen.getByRole('dialog', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByTestId('login-panel')).toHaveAttribute('data-email', 'user@example.com')
    expect(screen.getByTestId('login-panel')).toHaveAttribute('data-add', 'false')
    expect(document.body.style.overflow).toBe('')

    mediaMatches = false
    act(() => mediaListener?.())
    expect(document.body.style.overflow).toBe('hidden')

    mediaMatches = true
    act(() => mediaListener?.())
    expect(document.body.style.overflow).toBe('')

    mediaMatches = false
    act(() => mediaListener?.())
    fireEvent.click(screen.getByTestId('panel-close'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
    expect(media.removeEventListener).toHaveBeenCalled()
  })

  it('closes on Escape, backdrop click, and sets add-account labeling', () => {
    const { container } = render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer('open-add')
    expect(screen.getByRole('dialog', { name: 'Add another account' })).toBeInTheDocument()
    expect(screen.getByTestId('login-panel')).toHaveAttribute('data-add', 'true')

    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    openDrawer()
    const backdrop = container.querySelector('[aria-hidden]') as HTMLElement
    fireEvent.click(backdrop)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('skips post-login navigation when a sig query parameter is present', () => {
    locationValue.search = '?sig=abc'
    render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer()
    fireEvent.click(screen.getByTestId('panel-success'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mocks.purgeLocalAccountData).not.toHaveBeenCalled()
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()
  })

  it('purges local data and reloads for add-account flows', async () => {
    render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer('open-add')
    fireEvent.click(screen.getByTestId('panel-success'))
    await waitFor(() => expect(locationValue.reload).toHaveBeenCalledTimes(1))
    expect(mocks.purgeLocalAccountData).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('navigates to the app from public paths', async () => {
    mocks.pathname = '/login'
    render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer()
    fireEvent.click(screen.getByTestId('panel-success'))
    await waitFor(() => expect(locationValue.assign).toHaveBeenCalledWith('/app'))
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })

  it('invalidates the router after login on private paths', async () => {
    render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer()
    fireEvent.click(screen.getByTestId('panel-success'))
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledTimes(1))
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)
    expect(locationValue.assign).not.toHaveBeenCalled()
  })

  it('navigates to the app when the restored session is locked', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ locked: true })
    render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer()
    fireEvent.click(screen.getByTestId('panel-success'))
    await waitFor(() => expect(locationValue.assign).toHaveBeenCalledWith('/app'))
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })

  it('invalidates even when session lookup fails', async () => {
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    render(
      <LoginDrawerProvider>
        <Host />
      </LoginDrawerProvider>,
    )
    openDrawer()
    fireEvent.click(screen.getByTestId('panel-success'))
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledTimes(1))
  })
})
