// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  session: {
    data: null as null | { user: { id: string; name?: string; email?: string } },
    isPending: false,
  },
  getAuthorizeGateStatus: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  fetch: vi.fn(),
  metadataHandler: vi.fn(),
  consentHandler: vi.fn(),
  continueHandler: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useSearch: () => mocks.search,
  }),
}))

vi.mock('../../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../../components/brand/Logo', () => ({
  Logo: ({ size, to }: { size: number; to: string }) => (
    <a data-testid="logo" data-size={size} href={to}>
      Kylrix
    </a>
  ),
}))

vi.mock('../../components/auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button type="button" className={className}>
      Sign in
    </button>
  ),
}))

vi.mock('../../components/auth/AuthorizeGate', () => ({
  AuthorizeGate: ({
    open,
    clientName,
    onClose,
    onVerified,
  }: {
    open: boolean
    clientName?: string
    onClose: () => void
    onVerified: () => void
  }) =>
    open ? (
      <div data-testid="authorize-gate" data-client={clientName ?? ''}>
        <button type="button" onClick={onVerified}>
          verify-gate
        </button>
        <button type="button" onClick={onClose}>
          close-gate
        </button>
      </div>
    ) : (
      <div data-testid="authorize-gate-closed" />
    ),
}))

vi.mock('../../lib/auth-client', () => ({
  authClient: {
    useSession: () => mocks.session,
  },
}))

vi.mock('../../server/authorize-gate', () => ({
  getAuthorizeGateStatus: mocks.getAuthorizeGateStatus,
}))

import { Route } from './consent'

const location = {
  search: '?client_id=client-1&scope=notes%3Aread',
  assign: vi.fn(),
}

const response = (data: unknown, ok = true) => ({
  ok,
  json: vi.fn().mockResolvedValue(data),
})

const okJson = (data: unknown) => response(data, true)
const badJson = (data: unknown) => response(data, false)

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const waitForConsentRequest = async () =>
  waitFor(() => expect(screen.queryByText('Loading request…')).not.toBeInTheDocument())

const consentBody = () => {
  const call = mocks.fetch.mock.calls.find(([url]) => url === '/api/auth/oauth2/consent')
  return call ? JSON.parse((call[1] as { body: string }).body) : null
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.search = { client_id: 'client-1', scope: 'openid profile email notes:read' }
  mocks.session = { data: { user: { id: 'u1', name: 'Ada', email: 'ada@example.com' } }, isPending: false }
  mocks.getAuthorizeGateStatus.mockResolvedValue({ authenticated: true, fresh: true })
  mocks.metadataHandler.mockImplementation(async () =>
    okJson({ client_name: 'Acme', client_uri: 'acme.example', logo_uri: 'https://acme.test/logo.png' }),
  )
  mocks.consentHandler.mockImplementation(async () => okJson({ redirect_uri: '/done' }))
  mocks.continueHandler.mockImplementation(async () => okJson({ url: '/continued' }))
  mocks.fetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/auth/oauth2/public-client')) {
      return await mocks.metadataHandler(url, init)
    }
    if (url === '/api/auth/oauth2/consent') return await mocks.consentHandler(url, init)
    if (url === '/api/auth/oauth2/continue') return await mocks.continueHandler(url, init)
    return badJson({})
  })
  vi.stubGlobal('fetch', mocks.fetch)
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: location,
  })
  location.search = '?client_id=client-1&scope=notes%3Aread'
  location.assign.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('oauth consent route metadata', () => {
  it('builds head and validates search fields', () => {
    expect(Route.head()).toEqual({ kind: 'head', key: 'consent' })
    expect(
      Route.validateSearch({
        client_id: 'a',
        clientId: 'b',
        scope: 'openid',
        prompt: 'consent',
      }),
    ).toEqual({ client_id: 'a', clientId: 'b', scope: 'openid', prompt: 'consent' })
    expect(Route.validateSearch({ client_id: 1, clientId: null, scope: [], prompt: {} })).toEqual({
      client_id: undefined,
      clientId: undefined,
      scope: undefined,
      prompt: undefined,
    })
  })
})

describe('oauth consent page states', () => {
  it('shows loading while the session is pending', () => {
    mocks.session = { data: null, isPending: true }
    render(<Route.component />)
    expect(screen.getByText('Loading request…')).toBeInTheDocument()
    expect(screen.getByText('Allow this app?')).toBeInTheDocument()
    expect(screen.getByText('This app wants permission to use your Kylrix account.')).toBeInTheDocument()
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.getAuthorizeGateStatus).not.toHaveBeenCalled()
  })

  it('shows an incomplete-request error when no client id is present', async () => {
    mocks.search = {}
    render(<Route.component />)
    await waitFor(() =>
      expect(
        screen.getByText('This permission request is incomplete. Open it again from the app.'),
      ).toBeInTheDocument(),
    )
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(screen.getByText('Allow this app?')).toBeInTheDocument()
  })

  it('shows sign-in prompt for signed-out visitors', async () => {
    mocks.session = { data: null, isPending: false }
    render(<Route.component />)
    await waitFor(() =>
      expect(screen.getByText('Sign in to continue. You will return here to review permissions.')).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('loads client metadata and renders permission controls with show more/less and toggles', async () => {
    mocks.search = {
      clientId: 'client-2',
      scope:
        'openid profile email offline_access phone notes:read goals:write unknown:scope extra:scope',
    }
    const { container } = render(<Route.component />)
    await waitForConsentRequest()
    expect(screen.getByText('Allow Acme?')).toBeInTheDocument()
    expect(screen.getByText('acme.example')).toBeInTheDocument()
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://acme.test/logo.png')
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('9 requested')).toBeInTheDocument()
    expect(screen.getAllByText('Confirm who you are')).toHaveLength(2)
    expect(screen.getByText('Share your email address')).toBeInTheDocument()
    expect(screen.getByText('Stay connected when you are away')).toBeInTheDocument()
    expect(screen.getByText('Share your phone number')).toBeInTheDocument()
    expect(screen.getByText('Read your ideas')).toBeInTheDocument()
    expect(screen.queryByText('Create and edit goals')).not.toBeInTheDocument()
    expect(mocks.fetch.mock.calls[0][0]).toBe(
      '/api/auth/oauth2/public-client?client_id=client-2',
    )
    expect(mocks.fetch.mock.calls[0][1]).toEqual({ credentials: 'include' })

    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
    const profile = screen.getAllByRole('checkbox', { name: /Confirm who you are/ })[0]
    expect(profile).toBeDisabled()
    expect(profile).toBeChecked()
    const notes = screen.getByRole('checkbox', { name: /Read your ideas/ })
    expect(notes).not.toBeDisabled()
    fireEvent.click(notes)
    expect(notes).not.toBeChecked()
    fireEvent.click(notes)
    expect(notes).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: /Show all 9 permissions/ }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(9)
    expect(screen.getByText('Create and edit goals')).toBeInTheDocument()
    expect(screen.getByText('unknown scope')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Show fewer permissions/ }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
  })

  it('renders fallback labels, tagline, and metadata field fallbacks', async () => {
    mocks.session = { data: { user: { id: 'u1', name: '', email: 'ada@example.com' } }, isPending: false }
    mocks.metadataHandler.mockImplementation(async () =>
      okJson({ name: 'Alt App', uri: 'https://alt.example', icon: 'https://alt.example/icon.png' }),
    )
    const { container, unmount } = render(<Route.component />)
    await waitForConsentRequest()
    expect(screen.getByText('Allow Alt App?')).toBeInTheDocument()
    expect(screen.getByText('https://alt.example')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://alt.example/icon.png')
    unmount()

    mocks.session = { data: { user: { id: 'u1', name: '', email: '' } }, isPending: false }
    mocks.metadataHandler.mockImplementation(async () => badJson({}))
    const failed = render(<Route.component />)
    await waitForConsentRequest()
    expect(screen.getByText('Allow Unnamed app?')).toBeInTheDocument()
    expect(screen.getByText('Connected app')).toBeInTheDocument()
    expect(screen.getByText('Your account')).toBeInTheDocument()
    expect(failed.container.querySelector('img')).toBeNull()
    failed.unmount()

    mocks.metadataHandler.mockRejectedValueOnce(new Error('network'))
    mocks.session = { data: { user: { id: 'u1' } }, isPending: false }
    render(<Route.component />)
    await waitForConsentRequest()
    expect(screen.getByText('Allow Unnamed app?')).toBeInTheDocument()
    expect(screen.getByText('Your account')).toBeInTheDocument()
  })

  it('falls back to app name when metadata name is only whitespace and handles json failures', async () => {
    mocks.metadataHandler.mockImplementationOnce(async () =>
      okJson({ client_name: '   ', client_uri: '   ' }),
    )
    render(<Route.component />)
    await waitForConsentRequest()
    expect(screen.getByText('Allow this app?')).toBeInTheDocument()

    mocks.metadataHandler.mockImplementationOnce(async () => ({
      ok: true,
      json: vi.fn().mockRejectedValue(new Error('bad json')),
    }))
    render(<Route.component />)
    await waitForConsentRequest()
    expect(screen.getAllByText('Allow Unnamed app?').length).toBeGreaterThan(0)
  })

  it('cancels request loading after unmount', async () => {
    let resolveMeta!: (value: unknown) => void
    mocks.metadataHandler.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveMeta = resolve
      }),
    )
    const view = render(<Route.component />)
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalled())
    view.unmount()
    await act(async () => {
      resolveMeta(okJson({ client_name: 'Late' }))
      await flush()
    })
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('oauth consent responses and actions', () => {
  it('submits deny and handles redirect field variants and errors', async () => {
    const first = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/done'))
    expect(consentBody()).toEqual({
      accept: false,
      oauth_query: location.search,
    })
    expect(mocks.fetch.mock.calls.find(([url]) => url === '/api/auth/oauth2/consent')?.[1]).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
    first.unmount()

    // redirectUrl fallback
    location.assign.mockClear()
    mocks.consentHandler.mockImplementationOnce(async () => okJson({ redirectUrl: '/next' }))
    const second = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/next'))
    second.unmount()

    // url fallback
    location.assign.mockClear()
    mocks.consentHandler.mockImplementationOnce(async () => okJson({ url: '/url-next' }))
    const third = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/url-next'))
    third.unmount()

    // Successful response without a redirect throws the message.
    mocks.consentHandler.mockImplementationOnce(async () => okJson({ message: 'No redirect' }))
    const fourth = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(screen.getByText('No redirect')).toBeInTheDocument())
    fourth.unmount()

    mocks.consentHandler.mockImplementationOnce(async () =>
      okJson({ error_description: 'No redirect description' }),
    )
    const fifth = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() =>
      expect(screen.getByText('No redirect description')).toBeInTheDocument(),
    )
    fifth.unmount()

    mocks.consentHandler.mockImplementationOnce(async () => okJson({}))
    render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(screen.getByText('Consent processing failed')).toBeInTheDocument())
  })

  it('surfaces consent error variants and non-Error failures', async () => {
    mocks.consentHandler.mockImplementationOnce(async () => badJson({ error_description: 'Denied.' }))
    const first = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(screen.getByText('Denied.')).toBeInTheDocument())
    first.unmount()

    mocks.consentHandler.mockImplementationOnce(async () => ({
      ok: false,
      json: vi.fn().mockRejectedValue(new Error('bad body')),
    }))
    const second = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(screen.getByText('Consent processing failed')).toBeInTheDocument())
    second.unmount()

    mocks.consentHandler.mockImplementationOnce(async () => {
      throw 'raw failure'
    })
    render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() =>
      expect(screen.getByText('Could not process this request')).toBeInTheDocument(),
    )
  })

  it('approves with fresh gate and deduplicates locked and selected scopes', async () => {
    mocks.search = { client_id: 'client-1', scope: 'openid notes:read goals:write' }
    render(<Route.component />)
    await waitForConsentRequest()
    const notes = screen.getByRole('checkbox', { name: /Read your ideas/ })
    fireEvent.click(notes)
    expect(notes).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Acme' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/done'))
    expect(consentBody()).toEqual({
      accept: true,
      scope: 'openid goals:write',
      oauth_query: location.search,
    })
  })

  it('disables approve when no scopes remain selected and shows acting state', async () => {
    mocks.search = { client_id: 'client-1', scope: 'notes:read' }
    render(<Route.component />)
    await waitForConsentRequest()
    const notes = screen.getByRole('checkbox', { name: /Read your ideas/ })
    fireEvent.click(notes)
    expect(screen.getByRole('button', { name: 'Allow Acme' })).toBeDisabled()
    fireEvent.click(notes)
    expect(screen.getByRole('button', { name: 'Allow Acme' })).not.toBeDisabled()

    let resolveConsent!: (value: unknown) => void
    mocks.consentHandler.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveConsent = resolve
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Allow Acme' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Allow Acme' })).toBeDisabled())
    expect(screen.getByRole('checkbox', { name: /Read your ideas/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Deny' })).toBeDisabled()
    await act(async () => {
      resolveConsent(okJson({ redirect_uri: '/finally' }))
      await flush()
    })
    expect(location.assign).toHaveBeenCalledWith('/finally')
  })

  it('checks gate status on approve, handles unauthenticated, stale, and failures', async () => {
    mocks.getAuthorizeGateStatus
      .mockResolvedValueOnce({ authenticated: true, fresh: true })
      .mockResolvedValueOnce({ authenticated: false })
    const first = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Acme' }))
    await waitFor(() => expect(screen.getByText('Sign in to continue.')).toBeInTheDocument())
    // Approve after error even though request view is replaced by error state; clear via new mount.
    first.unmount()

    mocks.getAuthorizeGateStatus
      .mockResolvedValueOnce({ authenticated: true, fresh: true })
      .mockResolvedValueOnce({ authenticated: true, fresh: false })
    const second = render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Acme' }))
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    expect(screen.getByTestId('authorize-gate')).toHaveAttribute('data-client', 'Acme')
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/done'))
    expect(consentBody()).toEqual({
      accept: true,
      scope: 'openid profile email notes:read',
      oauth_query: location.search,
    })
    second.unmount()

    // Gate status failures still proceed to consent submission.
    mocks.getAuthorizeGateStatus
      .mockResolvedValueOnce({ authenticated: true, fresh: true })
      .mockRejectedValueOnce(new Error('offline'))
    render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Acme' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledTimes(2))
  })

  it('opens the gate when consent returns authorize_gate_required and exposes scope toggle truthy', async () => {
    mocks.consentHandler
      .mockImplementationOnce(async () =>
        badJson({ error: 'authorize_gate_required', message: 'gate needed' }),
      )
      .mockImplementationOnce(async () => okJson({ redirect_uri: '/retried' }))
    render(<Route.component />)
    await waitForConsentRequest()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Acme' }))
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    expect(screen.queryByText('gate needed')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deny' })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/retried'))
    expect(consentBody()).toEqual({
      accept: true,
      scope: 'openid profile email notes:read',
      oauth_query: location.search,
    })
  })

  it('closes the gate on cancel and resets pending state', async () => {
    mocks.getAuthorizeGateStatus.mockResolvedValue({ authenticated: true, fresh: false })
    render(<Route.component />)
    await waitForConsentRequest()
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'close-gate' }))
    expect(screen.getByTestId('authorize-gate-closed')).toBeInTheDocument()
  })
})

describe('oauth continue flow', () => {
  it('continues authorization from initial stale gate and handles redirect variants', async () => {
    mocks.getAuthorizeGateStatus.mockResolvedValue({ authenticated: true, fresh: false })
    const first = render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/continued'))
    const continueCall = mocks.fetch.mock.calls.find(
      ([url]) => url === '/api/auth/oauth2/continue',
    )
    expect(JSON.parse(continueCall?.[1]?.body as string)).toEqual({
      postLogin: true,
      oauth_query: location.search,
    })
    expect(continueCall?.[1]).toMatchObject({ credentials: 'include' })
    first.unmount()

    location.assign.mockClear()
    mocks.continueHandler.mockImplementationOnce(async () => okJson({ redirect_uri: '/by-uri' }))
    const second = render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/by-uri'))
    second.unmount()

    location.assign.mockClear()
    mocks.continueHandler.mockImplementationOnce(async () => okJson({ redirectUrl: '/by-url' }))
    render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/by-url'))
  })

  it('handles continue failures with messages, descriptions, defaults, and non-Errors', async () => {
    mocks.getAuthorizeGateStatus.mockResolvedValue({ authenticated: true, fresh: false })

    mocks.continueHandler.mockImplementationOnce(async () => badJson({ message: 'Nope' }))
    const first = render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(screen.getByText('Nope')).toBeInTheDocument())
    first.unmount()

    mocks.continueHandler.mockImplementationOnce(async () =>
      badJson({ error_description: 'Desc failure' }),
    )
    const second = render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(screen.getByText('Desc failure')).toBeInTheDocument())
    second.unmount()

    mocks.continueHandler.mockImplementationOnce(async () => ({
      ok: true,
      json: vi.fn().mockRejectedValue(new Error('bad json')),
    }))
    const third = render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() =>
      expect(screen.getByText('Could not continue authorization.')).toBeInTheDocument(),
    )
    third.unmount()

    mocks.continueHandler.mockImplementationOnce(async () => {
      throw new Error('Network down')
    })
    const fourth = render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() => expect(screen.getByText('Network down')).toBeInTheDocument())
    fourth.unmount()

    mocks.continueHandler.mockImplementationOnce(async () => {
      throw 'bad'
    })
    render(<Route.component />)
    await waitFor(() => expect(screen.getByTestId('authorize-gate')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'verify-gate' }))
    await waitFor(() =>
      expect(screen.getByText('Could not continue authorization.')).toBeInTheDocument(),
    )
  })

  it('ignores gate status results when authenticated or fresh, errors, or unmounts', async () => {
    mocks.getAuthorizeGateStatus.mockResolvedValueOnce({ authenticated: false })
    const first = render(<Route.component />)
    await waitForConsentRequest()
    await flush()
    expect(screen.getByTestId('authorize-gate-closed')).toBeInTheDocument()
    first.unmount()

    mocks.getAuthorizeGateStatus.mockRejectedValueOnce(new Error('status down'))
    const second = render(<Route.component />)
    await waitForConsentRequest()
    await flush()
    expect(screen.getByTestId('authorize-gate-closed')).toBeInTheDocument()
    second.unmount()

    let resolveStatus!: (value: unknown) => void
    mocks.getAuthorizeGateStatus.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveStatus = resolve
      }),
    )
    const third = render(<Route.component />)
    await waitFor(() => expect(mocks.getAuthorizeGateStatus).toHaveBeenCalled())
    third.unmount()
    await act(async () => {
      resolveStatus({ authenticated: true, fresh: false })
      await flush()
    })
    expect(mocks.getAuthorizeGateStatus).toHaveBeenCalled()
  })
})
