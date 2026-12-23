// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: true },
  search: {} as { code?: string },
  verifyPairing: vi.fn(),
  approvePairing: vi.fn(),
  getAuthorizeGateStatus: vi.fn(),
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ head: key })),
  gateProps: null as null | {
    open: boolean
    clientName?: string
    onClose: () => void
    onVerified: () => void
  },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../lib/site-meta', () => ({ staticPageHead: mocks.staticPageHead }))
vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ label, className }: { label?: string; className?: string }) => (
    <button className={className}>{label ?? 'Sign in'}</button>
  ),
}))
vi.mock('../components/auth/AuthorizeGate', () => ({
  AuthorizeGate: (props: any) => {
    mocks.gateProps = props
    return props.open ? (
      <div data-testid="gate" data-client={props.clientName ?? ''}>
        <button type="button" onClick={props.onClose}>gate close</button>
        <button type="button" onClick={props.onVerified}>gate verify</button>
      </div>
    ) : null
  },
}))
vi.mock('../server/pairing', () => ({
  approvePairing: mocks.approvePairing,
  verifyPairing: mocks.verifyPairing,
}))
vi.mock('../server/authorize-gate', () => ({
  getAuthorizeGateStatus: mocks.getAuthorizeGateStatus,
}))
vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './pair'

const Page = (Route as any).component as () => ReactNode
const session = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  code: 'ABCD-1234',
  clientName: 'Kylrix CLI',
  clientType: 'desktop_app',
  status: 'pending',
  requestedScopes: ['ideas:read', 'goals:write'],
  ...overrides,
})

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { signedIn: true }
  mocks.search = {}
  mocks.gateProps = null
  mocks.verifyPairing.mockResolvedValue(null)
  mocks.approvePairing.mockResolvedValue(undefined)
  mocks.getAuthorizeGateStatus.mockResolvedValue({ authenticated: true, fresh: true })
  mocks.getCurrentSession.mockResolvedValue(null)
})

describe('pair route', () => {
  it('exposes metadata, validates search, and loads session status', async () => {
    expect((Route as any).head()).toEqual({ head: 'pair' })
    expect((Route as any).validateSearch({ code: 'abcd' })).toEqual({ code: 'abcd' })
    expect((Route as any).validateSearch({ code: 12 })).toEqual({ code: undefined })

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: true })
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: false })
  })

  it('verifies the initial code on mount for found, missing, failing, and cancelled requests', async () => {
    mocks.search = { code: 'abcd-1234' }
    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    const found = render(<Page />)
    expect(screen.getByRole('button', { name: /Verifying code/ })).toBeDisabled()
    await act(flush)
    expect(mocks.verifyPairing).toHaveBeenCalledWith({ data: { code: 'abcd-1234' } })
    expect(screen.getByText('Kylrix CLI')).toBeInTheDocument()
    expect(screen.getByText('desktop app')).toBeInTheDocument()
    expect(screen.getByText('pending')).toBeInTheDocument()
    expect(screen.getByText('Full account and workspace access')).toBeInTheDocument()
    found.unmount()

    mocks.verifyPairing.mockResolvedValueOnce(null)
    const missing = render(<Page />)
    await act(flush)
    expect(screen.getByText('Pairing code not found or expired.')).toBeInTheDocument()
    missing.unmount()

    mocks.verifyPairing.mockRejectedValueOnce(new Error('boom'))
    const failed = render(<Page />)
    await act(flush)
    expect(screen.getByText('Could not verify that pairing code.')).toBeInTheDocument()
    failed.unmount()

    let resolvePending!: (value: unknown) => void
    mocks.verifyPairing.mockReturnValueOnce(new Promise((resolve) => { resolvePending = resolve }))
    const cancelledResolve = render(<Page />)
    cancelledResolve.unmount()
    await act(async () => {
      resolvePending(session())
      await flush()
    })

    let rejectPending!: (reason: unknown) => void
    mocks.verifyPairing.mockReturnValueOnce(
      new Promise((_resolve, reject) => { rejectPending = reject }),
    )
    const cancelledReject = render(<Page />)
    cancelledReject.unmount()
    await act(async () => {
      rejectPending(new Error('late'))
      await flush()
    })
  })

  it('ignores an empty initial code and handles manual lookups', async () => {
    const initial = render(<Page />)
    expect(mocks.verifyPairing).not.toHaveBeenCalled()
    const form = initial.container.querySelector('form') as HTMLFormElement
    fireEvent.submit(form)
    expect(mocks.verifyPairing).not.toHaveBeenCalled()

    const input = screen.getByLabelText('Enter your 8-character pairing code')
    fireEvent.change(input, { target: { value: 'ab-cd' } })
    expect(input).toHaveValue('AB-CD')

    let resolveLookup!: (value: unknown) => void
    mocks.verifyPairing.mockReturnValueOnce(new Promise((resolve) => { resolveLookup = resolve }))
    fireEvent.submit(form)
    expect(screen.getByRole('button', { name: /Verifying code/ })).toBeDisabled()
    await act(async () => {
      resolveLookup(session({ requestedScopes: Array.from({ length: 20 }, (_, i) => `s${i}`) }))
      await flush()
    })
    expect(screen.getByText('Full account and workspace access')).toBeInTheDocument()
    expect(screen.getByText('You are signed in and authorizing this client.')).toBeInTheDocument()
    initial.unmount()

    mocks.search = {}
    mocks.loaderData = { signedIn: false }
    mocks.verifyPairing.mockResolvedValueOnce(null)
    const missing = render(<Page />)
    fireEvent.change(screen.getByLabelText('Enter your 8-character pairing code'), {
      target: { value: 'nope' },
    })
    await act(async () => {
      fireEvent.submit(missing.container.querySelector('form')!)
      await flush()
    })
    expect(screen.getByText('Pairing code not found or expired.')).toBeInTheDocument()
    missing.unmount()

    mocks.verifyPairing.mockRejectedValueOnce(new Error('network'))
    const errored = render(<Page />)
    fireEvent.change(screen.getByLabelText('Enter your 8-character pairing code'), {
      target: { value: 'nope' },
    })
    await act(async () => {
      fireEvent.submit(errored.container.querySelector('form')!)
      await flush()
    })
    expect(screen.getByText('Could not verify that pairing code.')).toBeInTheDocument()
    errored.unmount()
  })

  it('renders scoped capabilities and signed-out card', async () => {
    mocks.search = { code: 'ABCD' }
    mocks.loaderData = { signedIn: false }
    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: ['ideas:read'] }))
    render(<Page />)
    await act(flush)
    expect(screen.getByText('ideas:read')).toBeInTheDocument()
    expect(screen.queryByText('Full account and workspace access')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Not signed in. Sign in to authorize this client.',
      }),
    ).toBeInTheDocument()
  })

  it('denies pairings and reports deny errors', async () => {
    mocks.search = { code: 'ABCD' }
    mocks.verifyPairing.mockResolvedValueOnce(session())
    const view = render(<Page />)
    await act(flush)

    let resolveDeny!: () => void
    mocks.approvePairing.mockReturnValueOnce(new Promise<void>((resolve) => { resolveDeny = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    expect(screen.getByRole('button', { name: /Authorizing/ })).toBeDisabled()
    expect(mocks.approvePairing).toHaveBeenCalledWith({ data: { code: 'ABCD', action: 'deny' } })
    await act(async () => {
      resolveDeny()
      await flush()
    })
    expect(screen.getByText('Pairing denied')).toBeInTheDocument()
    view.unmount()

    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    const errorView = render(<Page />)
    await act(flush)
    mocks.approvePairing.mockRejectedValueOnce(new Error('Deny failed'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
      await flush()
    })
    expect(screen.getByText('Deny failed')).toBeInTheDocument()
    mocks.approvePairing.mockRejectedValueOnce('bad')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
      await flush()
    })
    expect(screen.getByText('Authorization failed.')).toBeInTheDocument()
    errorView.unmount()
  })

  it('approves with identity gate checks and handles gate errors', async () => {
    mocks.search = { code: 'ABCD' }
    mocks.verifyPairing.mockResolvedValueOnce(session())
    const view = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(mocks.getAuthorizeGateStatus).toHaveBeenCalled()
    expect(mocks.approvePairing).toHaveBeenCalledWith({ data: { code: 'ABCD', action: 'approve' } })
    expect(screen.getByText('Client authorized')).toBeInTheDocument()
    view.unmount()

    mocks.loaderData = { signedIn: false }
    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    const signedOut = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByText('Sign in on this browser first, then approve again.')).toBeInTheDocument()
    signedOut.unmount()

    mocks.loaderData = { signedIn: true }
    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.getAuthorizeGateStatus.mockResolvedValueOnce({ authenticated: false, fresh: false })
    const notAuth = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByText('Sign in on this browser first, then approve again.')).toBeInTheDocument()
    notAuth.unmount()

    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.getAuthorizeGateStatus.mockResolvedValueOnce({ authenticated: true, fresh: false })
    const stale = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByTestId('gate')).toHaveAttribute('data-client', 'Kylrix CLI')
    fireEvent.click(screen.getByRole('button', { name: 'gate close' }))
    expect(screen.queryByTestId('gate')).not.toBeInTheDocument()
    mocks.getAuthorizeGateStatus.mockResolvedValueOnce({ authenticated: true, fresh: false })
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
    await act(flush)
    fireEvent.click(screen.getByRole('button', { name: 'gate verify' }))
    await act(flush)
    expect(screen.queryByTestId('gate')).not.toBeInTheDocument()
    expect(screen.getByText('Client authorized')).toBeInTheDocument()
    stale.unmount()
  })

  it('opens the gate for confirm-identity errors and reports other approval failures', async () => {
    mocks.search = { code: 'ABCD' }
    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.getAuthorizeGateStatus.mockRejectedValueOnce(new Error('Please confirm your identity'))
    const gateView = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByTestId('gate')).toBeInTheDocument()
    gateView.unmount()

    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.getAuthorizeGateStatus.mockRejectedValueOnce(new Error('Gate exploded'))
    const errorView = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByText('Gate exploded')).toBeInTheDocument()
    errorView.unmount()

    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.getAuthorizeGateStatus.mockRejectedValueOnce('bad')
    const fallbackView = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByText('Authorization failed.')).toBeInTheDocument()
    fallbackView.unmount()

    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.approvePairing.mockRejectedValueOnce(new Error('Please confirm your identity now'))
    const approveGate = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    expect(screen.getByTestId('gate')).toBeInTheDocument()

    mocks.approvePairing.mockResolvedValueOnce(undefined)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'gate verify' }))
      await flush()
    })
    expect(screen.getByText('Client authorized')).toBeInTheDocument()
    approveGate.unmount()
  })

  it('handles submit approval errors from the verification gate', async () => {
    mocks.search = { code: 'ABCD' }
    mocks.verifyPairing.mockResolvedValueOnce(session({ requestedScopes: [] }))
    mocks.getAuthorizeGateStatus.mockResolvedValueOnce({ authenticated: true, fresh: false })
    const view = render(<Page />)
    await act(flush)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })

    mocks.approvePairing.mockRejectedValueOnce(new Error('Please confirm your identity'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'gate verify' }))
      await flush()
    })
    expect(screen.getByTestId('gate')).toBeInTheDocument()

    mocks.approvePairing.mockRejectedValueOnce(new Error('Approval failed'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'gate verify' }))
      await flush()
    })
    expect(screen.getByText('Approval failed')).toBeInTheDocument()

    mocks.getAuthorizeGateStatus.mockResolvedValueOnce({ authenticated: true, fresh: false })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
      await flush()
    })
    mocks.approvePairing.mockRejectedValueOnce('bad')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'gate verify' }))
      await flush()
    })
    expect(screen.getByText('Authorization failed.')).toBeInTheDocument()
    view.unmount()
  })
})
