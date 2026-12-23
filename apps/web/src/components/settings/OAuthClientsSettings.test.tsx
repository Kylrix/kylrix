// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OAuthClientSummary } from '../../server/oauth-clients'

const mocks = vi.hoisted(() => ({
  createProps: null as null | {
    open: boolean
    onClose: () => void
    onCreated: (client: OAuthClientSummary & { clientSecret: string | null }) => void
  },
  manageProps: null as null | {
    client: OAuthClientSummary | null
    onClose: () => void
    onUpdated: (client: OAuthClientSummary) => void
    onDeleted: (clientId: string) => void
  },
}))

vi.mock('./OAuthClientSidebars', () => ({
  CreateOAuthClientSidebar: (props: {
    open: boolean
    onClose: () => void
    onCreated: (client: OAuthClientSummary & { clientSecret: string | null }) => void
  }) => {
    mocks.createProps = props
    return props.open ? <div data-testid="create-open" /> : null
  },
  ManageOAuthClientSidebar: (props: {
    client: OAuthClientSummary | null
    onClose: () => void
    onUpdated: (client: OAuthClientSummary) => void
    onDeleted: (clientId: string) => void
  }) => {
    mocks.manageProps = props
    return props.client ? <div data-testid="manage-open">{props.client.name}</div> : null
  },
}))

import { OAuthClientsSettings } from './OAuthClientsSettings'

const client = (overrides: Partial<OAuthClientSummary> = {}): OAuthClientSummary => ({
  clientId: 'client-1',
  name: 'App One',
  uri: null,
  redirectUris: ['https://example.com/callback'],
  scopes: ['openid'],
  applicationType: 'web',
  tokenEndpointAuthMethod: 'client_secret_basic',
  kind: 'web',
  isPublic: false,
  grantTypes: ['authorization_code'],
  createdAt: '2025-01-02T00:00:00.000Z',
  ...overrides,
})

beforeEach(() => {
  mocks.createProps = null
  mocks.manageProps = null
})

describe('OAuthClientsSettings', () => {
  it('creates clients, updates lists, manages, and deletes clients', () => {
    const onClientsChange = vi.fn()
    const { rerender } = render(
      <OAuthClientsSettings initialClients={[]} onClientsChange={onClientsChange} />,
    )

    expect(screen.getByText('No OAuth clients yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Create your first OAuth client/ }))
    expect(mocks.createProps?.open).toBe(true)
    expect(screen.getByTestId('create-open')).toBeInTheDocument()

    act(() => {
      mocks.createProps?.onClose()
    })
    expect(mocks.createProps?.open).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /New OAuth client/ }))
    expect(mocks.createProps?.open).toBe(true)

    const created = {
      ...client({ clientId: 'new-client', name: 'Created' }),
      clientSecret: 'secret-value',
    }
    act(() => {
      mocks.createProps?.onCreated(created)
    })
    expect(onClientsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ clientId: 'new-client', name: 'Created' }),
    ])
    expect(onClientsChange.mock.calls.at(-1)![0][0]).not.toHaveProperty('clientSecret')
    expect(screen.getByText('Created')).toBeInTheDocument()
    expect(mocks.manageProps?.client).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Manage' }))
    expect(mocks.manageProps?.client?.clientId).toBe('new-client')

    act(() => {
      mocks.manageProps?.onUpdated(client({ clientId: 'new-client', name: 'Updated' }))
    })
    expect(screen.getAllByText('Updated').length).toBeGreaterThan(0)
    expect(onClientsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ clientId: 'new-client', name: 'Updated' }),
    ])

    act(() => {
      mocks.manageProps?.onDeleted('new-client')
    })
    expect(screen.getByText('No OAuth clients yet')).toBeInTheDocument()
    expect(mocks.manageProps?.client).toBeNull()
    expect(onClientsChange).toHaveBeenLastCalledWith([])
  })

  it('renders client metadata variants and syncs initial client changes', () => {
    const clients = [
      client({ clientId: 'native', name: 'Native App', kind: 'native', isPublic: true, createdAt: null }),
      client({
        clientId: 'spa',
        name: 'SPA App',
        kind: 'spa',
        redirectUris: ['https://a.example/cb', 'https://b.example/cb'],
        scopes: ['openid', 'email'],
        createdAt: 'invalid-date',
      }),
      client({ clientId: 'web', name: 'Web App', createdAt: '2025-05-06T00:00:00.000Z' }),
    ]
    const { rerender } = render(<OAuthClientsSettings initialClients={clients} />)

    expect(screen.getByText('Public · PKCE')).toBeInTheDocument()
    expect(screen.getAllByText('Confidential').length).toBe(2)
    expect(screen.getByText('1 redirect URI · 1 scope · Issued May 6, 2025')).toBeInTheDocument()
    expect(screen.getByText('2 redirect URIs · 2 scopes')).toBeInTheDocument()
    expect(screen.getAllByText('Single-page app').length).toBe(2)
    expect(screen.getAllByText('Mobile, desktop or CLI app').length).toBe(2)

    const updated = [
      client({ clientId: 'next', name: 'Next App' }),
      client({ clientId: 'other', name: 'Other App' }),
    ]
    rerender(<OAuthClientsSettings initialClients={updated} />)
    expect(screen.getByText('Next App')).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Manage' })[0])
    expect(screen.getByTestId('manage-open')).toHaveTextContent('Next App')
    act(() => {
      mocks.manageProps?.onUpdated(client({ clientId: 'next', name: 'Renamed' }))
    })
    expect(screen.getByText('Other App')).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Manage' })[0])
    expect(screen.getByTestId('manage-open')).toHaveTextContent('Renamed')
    act(() => {
      mocks.manageProps?.onClose()
    })
    expect(mocks.manageProps?.client).toBeNull()
  })
})
