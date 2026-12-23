import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  getOAuthClients: vi.fn(),
  createOAuthClient: vi.fn(),
  updateOAuthClient: vi.fn(),
  rotateClientSecret: vi.fn(),
  deleteOAuthClient: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
      getOAuthClients: mocks.getOAuthClients,
      createOAuthClient: mocks.createOAuthClient,
      updateOAuthClient: mocks.updateOAuthClient,
      rotateClientSecret: mocks.rotateClientSecret,
      deleteOAuthClient: mocks.deleteOAuthClient,
    },
  },
}))

import {
  createOAuthClient,
  deleteOAuthClient,
  listOAuthClients,
  rotateOAuthClientSecret,
  updateOAuthClient,
} from './oauth-clients'

const call = (fn: unknown, input?: unknown) =>
  Promise.resolve().then(() =>
    input === undefined
      ? (fn as () => unknown)()
      : (fn as (options: { data: unknown }) => unknown)({ data: input }),
  )

const mutation = {
  name: ' My App ',
  kind: 'web' as const,
  homepageUrl: ' https://app.example ',
  redirectUris: [' https://app.example/cb ', 'https://app.example/cb', ''],
  scopes: ['openid', ' profile ', 'openid'],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.getOAuthClients.mockResolvedValue([])
  mocks.createOAuthClient.mockResolvedValue({})
  mocks.updateOAuthClient.mockResolvedValue({})
  mocks.rotateClientSecret.mockResolvedValue({})
  mocks.deleteOAuthClient.mockResolvedValue(undefined)
})

describe('listOAuthClients', () => {
  it('returns empty without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(listOAuthClients)).resolves.toEqual([])
    expect(mocks.getOAuthClients).not.toHaveBeenCalled()
  })

  it('returns empty when the API yields no client list', async () => {
    mocks.getOAuthClients.mockResolvedValueOnce(null)
    await expect(call(listOAuthClients)).resolves.toEqual([])
  })

  it('maps raw Better Auth fields into summaries', async () => {
    mocks.getOAuthClients.mockResolvedValue([
      {
        client_id: 'c1',
        client_name: ' Web App ',
        client_uri: ' https://app.example ',
        redirect_uris: ['https://app.example/cb'],
        scope: ' openid profile openid ',
        application_type: 'web',
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code'],
        client_id_issued_at: 1772323200,
      },
      {
        client_id: 'c2',
        client_name: '',
        application_type: 'native',
        token_endpoint_auth_method: 'client_secret_basic',
      },
      {
        client_id: 'c3',
        application_type: null,
        redirect_uris: null,
        grant_types: null,
      },
    ])

    await expect(call(listOAuthClients)).resolves.toEqual([
      {
        clientId: 'c1',
        name: 'Web App',
        uri: 'https://app.example',
        redirectUris: ['https://app.example/cb'],
        scopes: ['openid', 'profile'],
        applicationType: 'web',
        tokenEndpointAuthMethod: 'none',
        kind: 'spa',
        isPublic: true,
        grantTypes: ['authorization_code'],
        createdAt: '2026-03-01T00:00:00.000Z',
      },
      {
        clientId: 'c2',
        name: 'Unnamed app',
        uri: null,
        redirectUris: [],
        scopes: [],
        applicationType: 'native',
        tokenEndpointAuthMethod: 'client_secret_basic',
        kind: 'native',
        isPublic: false,
        grantTypes: [],
        createdAt: null,
      },
      {
        clientId: 'c3',
        name: 'Unnamed app',
        uri: null,
        redirectUris: [],
        scopes: [],
        applicationType: 'web',
        tokenEndpointAuthMethod: 'client_secret_basic',
        kind: 'web',
        isPublic: false,
        grantTypes: [],
        createdAt: null,
      },
    ])
  })

  it('extracts error messages from common shapes', async () => {
    const cases: Array<[unknown, string]> = [
      [' Plain error ', ' Plain error '],
      [{ body: { error_description: 'body description' } }, 'body description'],
      [{ body: { message: 'body message' } }, 'body message'],
      [{ data: { error: 'data error' } }, 'data error'],
      [{ data: { code: 'data code' } }, 'data code'],
      [{ message: 'top level message' }, 'top level message'],
      [{ body: { message: '   ' }, message: '' }, 'Could not load OAuth clients'],
      [new Error('instance message'), 'instance message'],
      [{}, 'Could not load OAuth clients'],
    ]
    for (const [error, message] of cases) {
      mocks.getOAuthClients.mockRejectedValueOnce(error)
      await expect(call(listOAuthClients)).rejects.toThrow(message)
    }
  })
})

describe('createOAuthClient', () => {
  it('requires authentication and normalized valid input', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(createOAuthClient, mutation)).rejects.toThrow(
      'Sign in to manage OAuth clients',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(call(createOAuthClient, { ...mutation, name: '   ' })).rejects.toThrow(
      'App name is required',
    )
    await expect(call(createOAuthClient, { ...mutation, redirectUris: [' ', ''] })).rejects.toThrow(
      'Add at least one redirect URI',
    )
    await expect(call(createOAuthClient, { ...mutation, redirectUris: 'nope' })).rejects.toThrow(
      'Add at least one redirect URI',
    )
    await expect(call(createOAuthClient, { ...mutation, scopes: [''] })).rejects.toThrow(
      'Select at least one scope',
    )
    await expect(call(createOAuthClient, { ...mutation, scopes: 'nope' })).rejects.toThrow(
      'Select at least one scope',
    )
  })

  it('creates web and public/native clients with normalized payloads', async () => {
    mocks.createOAuthClient.mockResolvedValue({
      client_id: 'new-id',
      client_secret: 'secret-value',
      client_name: 'My App',
      redirect_uris: ['https://app.example/cb'],
      scope: 'openid profile',
    })
    await expect(call(createOAuthClient, mutation)).resolves.toEqual({
      clientId: 'new-id',
      name: 'My App',
      uri: null,
      redirectUris: ['https://app.example/cb'],
      scopes: ['openid', 'profile'],
      applicationType: 'web',
      tokenEndpointAuthMethod: 'client_secret_basic',
      kind: 'web',
      isPublic: false,
      grantTypes: [],
      createdAt: null,
      clientSecret: 'secret-value',
    })
    expect(mocks.createOAuthClient).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
      body: {
        client_name: 'My App',
        client_uri: 'https://app.example',
        redirect_uris: ['https://app.example/cb'],
        scope: 'openid profile',
        application_type: 'web',
        token_endpoint_auth_method: 'client_secret_basic',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      },
    })

    mocks.createOAuthClient.mockResolvedValue({
      client_id: 'spa-id',
      client_secret: 123,
      application_type: 'web',
      token_endpoint_auth_method: 'none',
    })
    const spa = await call(createOAuthClient, {
      name: 'SPA',
      kind: 'spa',
      redirectUris: ['https://spa.example/cb'],
      scopes: ['openid'],
    })
    expect(spa).toMatchObject({
      clientId: 'spa-id',
      kind: 'spa',
      isPublic: true,
      clientSecret: null,
      uri: null,
    })
    expect(mocks.createOAuthClient).toHaveBeenLastCalledWith({
      headers: { cookie: 'session=abc' },
      body: expect.objectContaining({
        application_type: 'web',
        token_endpoint_auth_method: 'none',
      }),
    })
    expect(mocks.createOAuthClient.mock.calls[1][0].body).not.toHaveProperty('client_uri')

    mocks.createOAuthClient.mockResolvedValue({
      client_id: 'native-id',
      application_type: 'native',
    })
    await expect(
      call(createOAuthClient, {
        name: 'Native',
        kind: 'native',
        homepageUrl: '',
        redirectUris: ['myapp://callback'],
        scopes: ['openid'],
      }),
    ).resolves.toMatchObject({ kind: 'native', applicationType: 'native', clientSecret: null })
    expect(mocks.createOAuthClient.mock.calls[2][0].body).toMatchObject({
      application_type: 'native',
      token_endpoint_auth_method: 'none',
    })

    mocks.createOAuthClient.mockResolvedValue({ client_id: 'fallback-kind' })
    await expect(
      call(createOAuthClient, { ...mutation, kind: 'weird', name: 'x'.repeat(200) }),
    ).resolves.toMatchObject({ kind: 'web' })
    expect(mocks.createOAuthClient.mock.calls[3][0].body).toMatchObject({
      client_name: 'x'.repeat(120),
      application_type: 'web',
      token_endpoint_auth_method: 'client_secret_basic',
    })
  })

  it('maps creation failures', async () => {
    mocks.createOAuthClient.mockRejectedValue({ body: { error: 'invalid_client_metadata' } })
    await expect(call(createOAuthClient, mutation)).rejects.toThrow('invalid_client_metadata')
    mocks.createOAuthClient.mockRejectedValueOnce({})
    await expect(call(createOAuthClient, mutation)).rejects.toThrow(
      'Could not create the OAuth client',
    )
  })
})

describe('updateOAuthClient', () => {
  it('validates client id and normalized fields', async () => {
    await expect(call(updateOAuthClient, { ...mutation, clientId: '  ' })).rejects.toThrow(
      'OAuth client is missing',
    )
    await expect(call(updateOAuthClient, { ...mutation, clientId: '' })).rejects.toThrow(
      'OAuth client is missing',
    )
    await expect(
      call(updateOAuthClient, { ...mutation, clientId: 'c1', name: '' }),
    ).rejects.toThrow('App name is required')
    await expect(
      call(updateOAuthClient, { ...mutation, clientId: 'c1', redirectUris: [] }),
    ).rejects.toThrow('Add at least one redirect URI')
    await expect(
      call(updateOAuthClient, { ...mutation, clientId: 'c1', scopes: [] }),
    ).rejects.toThrow('Select at least one scope')
  })

  it('updates clients and maps failures', async () => {
    mocks.updateOAuthClient.mockResolvedValue({
      client_id: 'c1',
      client_name: 'Updated',
      client_uri: 'https://updated.example',
      redirect_uris: ['https://updated.example/cb'],
      scope: 'openid',
      client_id_issued_at: 1772323200,
    })
    await expect(
      call(updateOAuthClient, { ...mutation, clientId: ' c1 ', name: ' Updated ' }),
    ).resolves.toMatchObject({
      clientId: 'c1',
      name: 'Updated',
      uri: 'https://updated.example',
      scopes: ['openid'],
      createdAt: '2026-03-01T00:00:00.000Z',
    })
    expect(mocks.updateOAuthClient).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
      body: {
        client_id: 'c1',
        update: {
          client_name: 'Updated',
          client_uri: 'https://app.example',
          redirect_uris: ['https://app.example/cb'],
          scope: 'openid profile',
        },
      },
    })

    mocks.updateOAuthClient.mockResolvedValueOnce({ client_id: 'c1' })
    await call(updateOAuthClient, {
      name: 'No Homepage',
      kind: 'web',
      redirectUris: ['https://app.example/cb'],
      scopes: ['openid'],
      clientId: 'c1',
    })
    expect(mocks.updateOAuthClient.mock.calls[1][0].body.update.client_uri).toBe('')

    mocks.updateOAuthClient.mockRejectedValueOnce({ data: { message: 'Denied' } })
    await expect(call(updateOAuthClient, { ...mutation, clientId: 'c1' })).rejects.toThrow(
      'Denied',
    )
    mocks.updateOAuthClient.mockRejectedValueOnce(null)
    await expect(call(updateOAuthClient, { ...mutation, clientId: 'c1' })).rejects.toThrow(
      'Could not update the OAuth client',
    )
  })
})

describe('rotate and delete OAuth clients', () => {
  it('validates auth and client ids', async () => {
    await expect(call(rotateOAuthClientSecret, { clientId: '' })).rejects.toThrow(
      'OAuth client is missing',
    )
    await expect(call(deleteOAuthClient, { clientId: ' ' })).rejects.toThrow(
      'OAuth client is missing',
    )
    await expect(call(deleteOAuthClient, { clientId: '' })).rejects.toThrow(
      'OAuth client is missing',
    )
    mocks.getSession.mockResolvedValue(null)
    await expect(call(rotateOAuthClientSecret, { clientId: 'c1' })).rejects.toThrow(
      'Sign in to manage OAuth clients',
    )
    await expect(call(deleteOAuthClient, { clientId: 'c1' })).rejects.toThrow(
      'Sign in to manage OAuth clients',
    )
  })

  it('rotates secrets, deletes clients, and maps errors', async () => {
    mocks.rotateClientSecret.mockResolvedValue({
      client_id: 'c1',
      client_secret: 'fresh-secret',
      client_name: 'App',
    })
    await expect(call(rotateOAuthClientSecret, { clientId: ' c1 ' })).resolves.toMatchObject({
      clientId: 'c1',
      clientSecret: 'fresh-secret',
    })
    expect(mocks.rotateClientSecret).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
      body: { client_id: 'c1' },
    })

    mocks.rotateClientSecret.mockResolvedValueOnce({ client_id: 'c1' })
    await expect(call(rotateOAuthClientSecret, { clientId: 'c1' })).resolves.toMatchObject({
      clientSecret: null,
    })

    mocks.rotateClientSecret.mockRejectedValueOnce('rotate failed')
    await expect(call(rotateOAuthClientSecret, { clientId: 'c1' })).rejects.toThrow(
      'rotate failed',
    )
    mocks.rotateClientSecret.mockRejectedValueOnce({})
    await expect(call(rotateOAuthClientSecret, { clientId: 'c1' })).rejects.toThrow(
      'Could not rotate the client secret',
    )

    await expect(call(deleteOAuthClient, { clientId: ' c1 ' })).resolves.toEqual({ ok: true })
    expect(mocks.deleteOAuthClient).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
      body: { client_id: 'c1' },
    })

    mocks.deleteOAuthClient.mockRejectedValueOnce({ message: 'cannot delete' })
    await expect(call(deleteOAuthClient, { clientId: 'c1' })).rejects.toThrow('cannot delete')
    mocks.deleteOAuthClient.mockRejectedValueOnce({})
    await expect(call(deleteOAuthClient, { clientId: 'c1' })).rejects.toThrow(
      'Could not delete the OAuth client',
    )
  })
})
