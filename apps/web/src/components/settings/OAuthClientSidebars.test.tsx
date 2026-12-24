// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { CreatedOAuthClient, OAuthClientSummary } from '../../server/oauth-clients'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  api: { close: vi.fn() },
  createOAuthClient: vi.fn(),
  deleteOAuthClient: vi.fn(),
  rotateOAuthClientSecret: vi.fn(),
  updateOAuthClient: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../../server/oauth-clients', () => ({
  createOAuthClient: mocks.createOAuthClient,
  deleteOAuthClient: mocks.deleteOAuthClient,
  rotateOAuthClientSecret: mocks.rotateOAuthClientSecret,
  updateOAuthClient: mocks.updateOAuthClient,
}))

import {
  CreateOAuthClientSidebar,
  ManageOAuthClientSidebar,
} from './OAuthClientSidebars'

const invokeOnClick = (element: HTMLElement) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  if (!props?.onClick) throw new Error('missing onClick')
  act(() => {
    props.onClick({ preventDefault() {} })
  })
}

const client = (overrides: Partial<OAuthClientSummary> = {}): OAuthClientSummary => ({
  clientId: 'client-1',
  name: 'App One',
  uri: 'https://example.com',
  redirectUris: ['https://example.com/callback'],
  scopes: ['openid', 'email'],
  applicationType: 'web',
  tokenEndpointAuthMethod: 'client_secret_basic',
  kind: 'web',
  isPublic: false,
  grantTypes: ['authorization_code'],
  createdAt: '2025-01-02T00:00:00.000Z',
  ...overrides,
})

const created = (overrides: Partial<CreatedOAuthClient> = {}): CreatedOAuthClient => ({
  ...client({ clientId: 'created-id', name: 'Created App' }),
  clientSecret: 'secret-value',
  ...overrides,
})

const renderCreate = (props: {
  defaultKind?: 'web' | 'spa' | 'native'
  onCreated?: (value: CreatedOAuthClient) => void | Promise<void>
} = {}) => {
  const onClose = vi.fn()
  const onCreated = props.onCreated ?? vi.fn().mockResolvedValue(undefined)
  render(
    <CreateOAuthClientSidebar
      open
      defaultKind={props.defaultKind}
      onClose={onClose}
      onCreated={onCreated}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { view, onClose, onCreated, panel }
}

const renderManage = (
  value: OAuthClientSummary | null,
  overrides: {
    onUpdated?: (value: OAuthClientSummary) => void | Promise<void>
    onDeleted?: (clientId: string) => void | Promise<void>
  } = {},
) => {
  const onClose = vi.fn()
  const onUpdated = overrides.onUpdated ?? vi.fn().mockResolvedValue(undefined)
  const onDeleted = overrides.onDeleted ?? vi.fn().mockResolvedValue(undefined)
  render(
    <ManageOAuthClientSidebar
      client={value}
      onClose={onClose}
      onUpdated={onUpdated}
      onDeleted={onDeleted}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { view, onClose, onUpdated, onDeleted, panel }
}

const fillCreateDetails = (options: {
  name?: string
  homepage?: string
  redirects?: string
} = {}) => {
  fireEvent.change(screen.getByPlaceholderText('Acme Mobile'), {
    target: { value: options.name ?? 'Acme App' },
  })
  fireEvent.change(screen.getByPlaceholderText('https://yourapp.example.com'), {
    target: { value: options.homepage ?? '' },
  })
  fireEvent.change(document.querySelector('textarea')!, {
    target: { value: options.redirects ?? 'https://acme.example/callback' },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.createOAuthClient.mockReset()
  mocks.deleteOAuthClient.mockReset()
  mocks.rotateOAuthClientSecret.mockReset()
  mocks.updateOAuthClient.mockReset()
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

describe('CreateOAuthClientSidebar', () => {
  it('registers the panel and validates every field combination', () => {
    renderCreate()
    expect(mocks.panelConfig).toMatchObject({
      key: 'create-oauth-client',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 84,
    })
    expect(screen.getByRole('button', { name: 'Review and confirm' })).toBeDisabled()

    const form = document.querySelector('form')!
    fireEvent.submit(form)
    expect(screen.getByText('Add an app name')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Acme Mobile'), {
      target: { value: 'Acme App' },
    })
    fireEvent.change(screen.getByPlaceholderText('https://yourapp.example.com'), {
      target: { value: 'not a url' },
    })
    fireEvent.submit(form)
    expect(screen.getByText('Homepage URL must be a valid absolute URL')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('https://yourapp.example.com'), {
      target: { value: '' },
    })
    fireEvent.submit(form)
    expect(screen.getByText('Add at least one redirect URI')).toBeInTheDocument()

    const textarea = document.querySelector('textarea')!
    fireEvent.change(textarea, { target: { value: 'not a url' } })
    fireEvent.submit(form)
    expect(screen.getByText('Every redirect URI must be a valid absolute URI')).toBeInTheDocument()

    fireEvent.change(textarea, { target: { value: 'http://example.com/callback' } })
    fireEvent.submit(form)
    expect(screen.getByText('Web and single-page apps require HTTPS redirect URIs')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Single-page app/ }))
    fireEvent.submit(form)
    expect(screen.getByText('Web and single-page apps require HTTPS redirect URIs')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Mobile, desktop or CLI app/ }))
    expect(document.querySelector('textarea')).toHaveAttribute(
      'placeholder',
      expect.stringContaining('yourapp://auth/callback'),
    )
    fireEvent.submit(form)
    expect(
      screen.getByText('Native apps may use http only on localhost, 127.0.0.1, or [::1]'),
    ).toBeInTheDocument()

    for (const label of [
      'Sign in with Kylrix',
      'Name, username, and avatar',
      'Email address',
      'Stay connected (refresh tokens)',
    ]) {
      fireEvent.click(screen.getByRole('button', { name: label }))
    }
    fireEvent.change(document.querySelector('textarea')!, {
      target: { value: 'http://LOCALHOST:3000/cb\nhttp://127.0.0.1:4321/cb\nhttp://[::1]:4321/cb' },
    })
    fireEvent.submit(form)
    expect(screen.getByText('Select at least one scope')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Kylrix' }))
    expect(screen.getByRole('button', { name: 'Review and confirm' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Read profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Read profile' }))
    fireEvent.click(screen.getByRole('button', { name: /Mobile, desktop or CLI app/ }))
    fireEvent.click(screen.getByRole('button', { name: /Web app/ }))

    fireEvent.change(screen.getByPlaceholderText('https://yourapp.example.com'), {
      target: { value: 'https://acme.example' },
    })
    fireEvent.change(document.querySelector('textarea')!, {
      target: { value: 'https://acme.example/cb' },
    })
    fireEvent.change(screen.getByPlaceholderText('Acme Mobile'), {
      target: { value: '  Acme App  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm' }))
    expect(screen.getByText('Confirm third-party client')).toBeInTheDocument()
    expect(screen.getByText('Acme App')).toBeInTheDocument()
    expect(screen.getByText('Web app')).toBeInTheDocument()
    expect(screen.getByText('https://acme.example')).toBeInTheDocument()
    expect(screen.getByText('https://acme.example/cb')).toBeInTheDocument()
    expect(screen.getByText('Sign in with Kylrix')).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0])
    expect(screen.getByText('New OAuth client')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' }).at(-1)!)
    expect(screen.getByText('New OAuth client')).toBeInTheDocument()
    expect(screen.queryByText('not a url')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
  })

  it('shows summary variants and creates confidential and public clients', async () => {
    const { onCreated, view } = renderCreate()
    fillCreateDetails({
      name: '  Acme App  ',
      redirects: 'https://a.example/cb\nhttps://b.example/cb',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm' }))
    expect(screen.getByText('None')).toBeInTheDocument()
    expect(screen.getByText('2 URIs')).toBeInTheDocument()
    expect(screen.getByText('Sign in with Kylrix, Name, username, and avatar, Email address, Stay connected (refresh tokens)')).toBeInTheDocument()

    const createButton = screen.getByRole('button', { name: 'Create client' })
    expect(createButton).toBeDisabled()
    invokeOnClick(createButton)
    expect(mocks.createOAuthClient).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox'))
    expect(createButton).toBeEnabled()
    let resolveCreate!: (value: CreatedOAuthClient) => void
    mocks.createOAuthClient.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve
        }),
    )
    fireEvent.click(createButton)
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled()
    invokeOnClick(screen.getByRole('button', { name: 'Creating…' }))
    expect(mocks.createOAuthClient).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveCreate(created({ redirectUris: ['https://a.example/cb', 'https://b.example/cb'] }))
      await Promise.resolve()
    })
    expect(mocks.createOAuthClient).toHaveBeenCalledWith({
      data: {
        name: 'Acme App',
        kind: 'web',
        homepageUrl: '',
        redirectUris: ['https://a.example/cb', 'https://b.example/cb'],
        scopes: ['openid', 'profile', 'email', 'offline_access'],
      },
    })
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(screen.getByText('OAuth client created')).toBeInTheDocument()
    expect(screen.getByText('Created App')).toBeInTheDocument()
    expect(screen.getByText(/The client secret is shown once/)).toBeInTheDocument()
    expect(screen.getByText('secret-value')).toBeInTheDocument()
    expect(screen.getByText('https://a.example/cb')).toBeInTheDocument()
    expect(screen.getByText('https://b.example/cb')).toBeInTheDocument()
    expect(
      screen.getByText(`${window.location.origin}/.well-known/openid-configuration`),
    ).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0])
      await Promise.resolve()
    })
    expect(screen.getAllByRole('button', { name: 'Copy' })[0]).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    mocks.writeText.mockRejectedValueOnce(new Error('blocked'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy secret/ }))
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: /Copy secret/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    view.unmount()

    const second = renderCreate({ defaultKind: 'native' })
    mocks.createOAuthClient.mockResolvedValueOnce(
      created({
        clientId: 'public-id',
        name: 'Public App',
        kind: 'spa',
        isPublic: true,
        clientSecret: null,
        redirectUris: [],
      }),
    )
    fireEvent.change(screen.getByPlaceholderText('Acme Mobile'), {
      target: { value: 'Public App' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Mobile, desktop or CLI app/ }))
    fireEvent.click(screen.getByRole('button', { name: /Single-page app/ }))
    fireEvent.change(document.querySelector('textarea')!, {
      target: { value: 'https://public.example/cb' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm' }))
    expect(screen.getByText('Single-page app')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create client' }))
      await Promise.resolve()
    })
    expect(second.onCreated).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/This is a public client, so there is no client secret/)).toBeInTheDocument()
    expect(screen.queryByText('Client secret')).not.toBeInTheDocument()
  })

  it('handles create errors and cancels from details and confirm steps', async () => {
    const { onCreated } = renderCreate()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)

    fillCreateDetails()
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm' }))
    fireEvent.click(screen.getByRole('checkbox'))
    mocks.createOAuthClient.mockRejectedValueOnce(new Error('already exists'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create client' }))
      await Promise.resolve()
    })
    expect(screen.getByText('already exists')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create client' })).toBeEnabled()

    mocks.createOAuthClient.mockRejectedValueOnce('nope')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create client' }))
      await Promise.resolve()
    })
    expect(screen.getByText('Could not create the OAuth client')).toBeInTheDocument()
    expect(onCreated).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })
})

describe('ManageOAuthClientSidebar', () => {
  it('registers the panel and handles null clients', () => {
    renderManage(null)
    expect(mocks.panelConfig).toMatchObject({
      key: 'manage-oauth-client',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 84,
    })
    expect(mocks.panelConfig!.render(mocks.api)).toBeNull()
    expect(screen.queryByText('App One')).not.toBeInTheDocument()
  })

  it('edits confidential clients, validates fields, saves, and copies values', async () => {
    const { onUpdated } = renderManage(client())
    expect(screen.getByText('App One')).toBeInTheDocument()
    expect(screen.getByText('Web app · Confidential client')).toBeInTheDocument()
    expect(screen.getByText(/This confidential client authenticates with a secret/)).toBeInTheDocument()
    expect(screen.getByText('Client secret')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/App name/), { target: { value: '' } })
    const saveButton = screen.getByRole('button', { name: 'Save changes' })
    expect(saveButton).toBeDisabled()
    invokeOnClick(saveButton)
    expect(screen.getByText('Add an app name')).toBeInTheDocument()
    expect(mocks.updateOAuthClient).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/App name/), { target: { value: '  Renamed App  ' } })
    fireEvent.change(screen.getByPlaceholderText('https://yourapp.example.com'), {
      target: { value: 'https://new.example' },
    })
    fireEvent.change(document.querySelector('textarea')!, {
      target: { value: 'https://new.example/cb' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Read profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Read profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Read profile' }))

    let resolveSave!: (value: OAuthClientSummary) => void
    mocks.updateOAuthClient.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve
        }),
    )
    fireEvent.click(saveButton)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    invokeOnClick(screen.getByRole('button', { name: 'Saving…' }))
    expect(mocks.updateOAuthClient).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveSave(client({ name: 'Renamed App', uri: 'https://new.example' }))
      await Promise.resolve()
    })
    expect(mocks.updateOAuthClient).toHaveBeenCalledWith({
      data: {
        clientId: 'client-1',
        name: 'Renamed App',
        kind: 'web',
        homepageUrl: 'https://new.example',
        redirectUris: ['https://new.example/cb'],
        scopes: ['openid', 'email', 'profile:read'],
      },
    })
    expect(onUpdated).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Changes saved')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: /Copied/ })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/App name/), { target: { value: 'Renamed Again' } })
    expect(screen.queryByText('Changes saved')).not.toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('https://yourapp.example.com'), {
      target: { value: 'https://other.example' },
    })
    fireEvent.change(document.querySelector('textarea')!, {
      target: { value: 'https://other.example/cb' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Email address' }))
    expect(screen.queryByText('Changes saved')).not.toBeInTheDocument()

    mocks.updateOAuthClient.mockRejectedValueOnce(new Error('duplicate name'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await Promise.resolve()
    })
    expect(screen.getByText('duplicate name')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/App name/), { target: { value: 'Fresh App' } })
    expect(screen.queryByText('duplicate name')).not.toBeInTheDocument()

    mocks.updateOAuthClient.mockRejectedValueOnce('nope')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await Promise.resolve()
    })
    expect(screen.getByText('Could not update the OAuth client')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()

    for (const close of screen.getAllByRole('button', { name: 'Close' })) {
      fireEvent.click(close)
    }
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })

  it('rotates secrets with confirmation, errors, and rotated panel states', async () => {
    const { onUpdated } = renderManage(client())
    fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Rotate secret' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))

    let resolveRotate!: (value: CreatedOAuthClient) => void
    mocks.rotateOAuthClientSecret.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRotate = resolve
        }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
    expect(screen.getByRole('button', { name: 'Rotating…' })).toBeDisabled()
    invokeOnClick(screen.getByRole('button', { name: 'Rotating…' }))
    expect(mocks.rotateOAuthClientSecret).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveRotate(created())
      await Promise.resolve()
    })
    expect(mocks.rotateOAuthClientSecret).toHaveBeenCalledWith({
      data: { clientId: 'client-1' },
    })
    expect(onUpdated).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Client secret rotated')).toBeInTheDocument()
    expect(screen.getByText('secret-value')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'I saved the new secret' }))
    expect(screen.getByText('App One')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
    mocks.rotateOAuthClientSecret.mockResolvedValueOnce(
      created({ clientSecret: null }),
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
      await Promise.resolve()
    })
    expect(screen.queryByText('Client secret rotated')).not.toBeInTheDocument()
    expect(screen.getByText('App One')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
    mocks.rotateOAuthClientSecret.mockRejectedValueOnce(new Error('rotate failed'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
      await Promise.resolve()
    })
    expect(screen.getByText('rotate failed')).toBeInTheDocument()

    mocks.rotateOAuthClientSecret.mockRejectedValueOnce('nope')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rotate secret' }))
      await Promise.resolve()
    })
    expect(screen.getByText('Could not rotate the client secret')).toBeInTheDocument()
  })

  it('shows public client layouts and delete confirmation errors', async () => {
    const publicClient = client({
      clientId: 'public-1',
      name: 'Public App',
      kind: 'native',
      isPublic: true,
      uri: null,
      redirectUris: ['myapp://cb'],
      scopes: ['openid'],
    })
    const { view } = renderManage(publicClient)
    expect(screen.getByText('Mobile, desktop or CLI app · Public client (PKCE)')).toBeInTheDocument()
    expect(screen.getByText(/This public client has no secret/)).toBeInTheDocument()
    expect(screen.queryByText('Client secret')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete client' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete client' }))

    mocks.deleteOAuthClient.mockRejectedValueOnce(new Error('delete failed'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
      await Promise.resolve()
    })
    expect(screen.getByText('delete failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete permanently' })).toBeEnabled()

    mocks.deleteOAuthClient.mockRejectedValueOnce('nope')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
      await Promise.resolve()
    })
    expect(screen.getByText('Could not delete the OAuth client')).toBeInTheDocument()
    view.unmount()
  })

  it('deletes clients after confirmation and closes the panel', async () => {
    const { onDeleted } = renderManage(client())
    fireEvent.click(screen.getByRole('button', { name: 'Delete client' }))

    let resolveDelete!: () => void
    mocks.deleteOAuthClient.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve
        }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled()
    invokeOnClick(screen.getByRole('button', { name: 'Deleting…' }))
    expect(mocks.deleteOAuthClient).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveDelete()
      await Promise.resolve()
    })
    expect(mocks.deleteOAuthClient).toHaveBeenCalledWith({ data: { clientId: 'client-1' } })
    expect(onDeleted).toHaveBeenCalledWith('client-1')
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
  })
})
