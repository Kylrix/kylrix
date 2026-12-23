// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  state: {
    loaderData: {} as Record<string, unknown>,
    params: {} as Record<string, string | undefined>,
  },
  pageHead: vi.fn((value: unknown) => value),
  ogImageUrl: vi.fn((value: unknown) => value),
  totpProps: vi.fn(),
  vaultProps: vi.fn(),
  getCurrentSession: vi.fn(),
  getPublicTotpSecret: vi.fn(),
  getPublicVaultShareView: vi.fn(),
  listObjectComments: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.state.loaderData,
    useParams: () => mocks.state.params,
  }),
}))
vi.mock('../lib/site-meta', () => ({
  pageHead: mocks.pageHead,
  ogImageUrl: mocks.ogImageUrl,
  safePublicText: (value: unknown, max: number) => {
    if (typeof value !== 'string') return ''
    const trimmed = value.trim()
    return trimmed ? trimmed.slice(0, max) : ''
  },
}))
vi.mock('../components/vault/PublicTotpView', () => ({
  PublicTotpView: (props: Record<string, unknown>) => {
    mocks.totpProps(props)
    return <div data-testid="totp-view" />
  },
}))
vi.mock('../components/vault/PublicVaultView', () => ({
  PublicVaultView: (props: Record<string, unknown>) => {
    mocks.vaultProps(props)
    return <div data-testid="vault-view" />
  },
}))
vi.mock('../server/comments', () => ({ listObjectComments: mocks.listObjectComments }))
vi.mock('../server/session', () => ({ getCurrentSession: mocks.getCurrentSession }))
vi.mock('../server/vault', () => ({
  getPublicTotpSecret: mocks.getPublicTotpSecret,
  getPublicVaultShareView: mocks.getPublicVaultShareView,
}))

import { Route as CodeRoute } from './code.$id'
import { Route as CodeLinkedRoute } from './code.$id.$'
import { Route as TotpRoute } from './totp.$id'
import { Route as TotpLinkedRoute } from './totp.$id.$'
import { Route as VaultTotpRoute } from './vault.totp.$id'
import { Route as VaultTotpLinkedRoute } from './vault.totp.$id.$'
import { Route as VaultRoute } from './vault.$id'
import { Route as VaultLinkedRoute } from './vault.$id.$'

type AnyRoute = {
  loader?: (ctx: { params: { id: string } }) => Promise<Record<string, unknown>>
  head?: (ctx: { loaderData?: Record<string, unknown>; params: { id: string } }) => unknown
  component?: () => React.ReactNode
  useLoaderData?: () => Record<string, unknown>
}

const secret = {
  id: 'totp-1',
  issuer: 'Issuer',
  accountName: 'alice@example.com',
  account: 'alice',
}
const comments = [{ id: 'c1' }]

const totpRoutes: Array<[string, AnyRoute, string, boolean]> = [
  ['code', CodeRoute as AnyRoute, '/code/t1', false],
  ['code-linked', CodeLinkedRoute as AnyRoute, '/code/t1', true],
  ['totp', TotpRoute as AnyRoute, '/totp/t1', false],
  ['totp-linked', TotpLinkedRoute as AnyRoute, '/totp/t1', true],
  ['vault-totp', VaultTotpRoute as AnyRoute, '/vault/totp/t1', false],
  ['vault-totp-linked', VaultTotpLinkedRoute as AnyRoute, '/vault/totp/t1', true],
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.loaderData = {}
  mocks.state.params = {}
  mocks.getCurrentSession.mockReset().mockResolvedValue({ id: 'u1' })
  mocks.getPublicTotpSecret.mockReset().mockResolvedValue(secret)
  mocks.getPublicVaultShareView.mockReset().mockResolvedValue({
    state: 'active',
    secret: { id: 'v1', name: 'My Vault', itemType: 'login', updatedAt: 'v2026' },
  })
  mocks.listObjectComments.mockReset().mockResolvedValue(comments)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe.each(totpRoutes)('TOTP share route %s', (_name, route, path, linked) => {
  it('loads session, secret, and comments with error fallbacks', async () => {
    await expect(route.loader!({ params: { id: 't1' } })).resolves.toEqual({
      signedIn: true,
      secret,
      comments,
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'totp', targetId: 'totp-1' },
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('signed out'))
    mocks.getPublicTotpSecret.mockRejectedValueOnce(new Error('missing'))
    await expect(route.loader!({ params: { id: 't2' } })).resolves.toEqual({
      signedIn: false,
      secret: null,
      comments: [],
    })
    expect(mocks.listObjectComments).toHaveBeenCalledTimes(1)

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments down'))
    await expect(route.loader!({ params: { id: 't3' } })).resolves.toEqual({
      signedIn: false,
      secret,
      comments: [],
    })
  })

  it('builds head metadata for every title and description fallback', () => {
    mocks.pageHead.mockClear()
    route.head!({ loaderData: { secret }, params: { id: 't1' } })
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Issuer · Kylrix',
      description: 'alice@example.com · a live one-time code shared through Kylrix.',
      path,
      image: { kind: 'code', id: 't1' },
      imageAlt: 'Issuer',
      type: 'article',
    })
    expect(mocks.ogImageUrl).toHaveBeenLastCalledWith({ kind: 'code', id: 't1' })

    route.head!({
      loaderData: { secret: { accountName: 'Account Name' } },
      params: { id: 't2' },
    })
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Account Name · Kylrix',
        description: 'Account Name · a live one-time code shared through Kylrix.',
        imageAlt: 'Account Name',
      }),
    )

    route.head!({
      loaderData: { secret: { account: 'legacy-account' } },
      params: { id: 't3' },
    })
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'legacy-account · Kylrix',
        description: 'legacy-account · a live one-time code shared through Kylrix.',
        imageAlt: 'legacy-account',
      }),
    )

    route.head!({ loaderData: undefined, params: { id: 't4' } })
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared auth code · Kylrix',
      description: 'A live one-time code shared through Kylrix.',
      path: path.replace(/t1$/, 't4'),
      image: { kind: 'code', id: 't4' },
      imageAlt: 'Shared auth code',
      type: 'article',
    })
  })

  it('renders the public view including optional linked key segments', () => {
    const Component = route.component!
    mocks.state.loaderData = { signedIn: true, secret, comments }
    if (linked) {
      mocks.state.params = { _splat: '/a//b/' }
      render(<Component />)
      expect(mocks.totpProps).toHaveBeenLastCalledWith({
        secret,
        keySegments: ['a', 'b'],
        signedIn: true,
        comments,
      })

      mocks.state.params = {}
      render(<Component />)
      expect(mocks.totpProps).toHaveBeenLastCalledWith({
        secret,
        keySegments: [],
        signedIn: true,
        comments,
      })
    } else {
      render(<Component />)
      expect(mocks.totpProps).toHaveBeenLastCalledWith({
        secret,
        signedIn: true,
        comments,
      })
    }
  })
})

const vaultRoutes: Array<[string, AnyRoute, boolean]> = [
  ['vault', VaultRoute as AnyRoute, false],
  ['vault-linked', VaultLinkedRoute as AnyRoute, true],
]

const activeView = {
  state: 'active',
  secret: { id: 'v1', name: 'My Vault', itemType: 'login', updatedAt: 'v2026' },
}

describe.each(vaultRoutes)('Vault share route %s', (_name, route, linked) => {
  it('loads session, active share view, and comments with error fallbacks', async () => {
    await expect(route.loader!({ params: { id: 'v1' } })).resolves.toEqual({
      signedIn: true,
      view: activeView,
      comments,
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'vault', targetId: 'v1' },
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('signed out'))
    mocks.getPublicVaultShareView.mockRejectedValueOnce(new Error('missing'))
    await expect(route.loader!({ params: { id: 'v2' } })).resolves.toEqual({
      signedIn: false,
      view: { state: 'unavailable' },
      comments: [],
    })
    expect(mocks.listObjectComments).toHaveBeenCalledTimes(1)

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments down'))
    await expect(route.loader!({ params: { id: 'v3' } })).resolves.toEqual({
      signedIn: false,
      view: activeView,
      comments: [],
    })

    mocks.getPublicVaultShareView.mockResolvedValueOnce({ state: 'expired' })
    await expect(route.loader!({ params: { id: 'v4' } })).resolves.toEqual({
      signedIn: true,
      view: { state: 'expired' },
      comments: [],
    })
  })

  it('builds head metadata for active and unavailable vault shares', () => {
    mocks.pageHead.mockClear()
    route.head!({ loaderData: { view: activeView }, params: { id: 'v1' } })
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'My Vault · Kylrix',
      description: 'login shared through Kylrix. Decrypts in memory only.',
      path: '/vault/v1',
      image: { kind: 'vault', id: 'v1', version: 'v2026' },
      imageAlt: 'My Vault',
      type: 'article',
    })
    expect(mocks.ogImageUrl).toHaveBeenLastCalledWith({
      kind: 'vault',
      id: 'v1',
      version: 'v2026',
    })

    route.head!({
      loaderData: { view: { state: 'active', secret: { itemType: 'note' } } },
      params: { id: 'v2' },
    })
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared vault item · Kylrix',
      description: 'note shared through Kylrix. Decrypts in memory only.',
      path: '/vault/v2',
      image: { kind: 'vault', id: 'v2', version: undefined },
      imageAlt: 'Shared vault item',
      type: 'article',
    })

    route.head!({ loaderData: { view: { state: 'unavailable' } }, params: { id: 'v3' } })
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared vault item · Kylrix',
      description: 'An encrypted secret shared through Kylrix.',
      path: '/vault/v3',
      image: { kind: 'vault', id: 'v3', version: undefined },
      imageAlt: 'Shared vault item',
      type: 'article',
    })

    route.head!({ loaderData: undefined, params: { id: 'v4' } })
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({ description: 'An encrypted secret shared through Kylrix.' }),
    )
  })

  it('renders the public vault view', () => {
    const Component = route.component!
    mocks.state.loaderData = { signedIn: true, view: activeView, comments }
    render(<Component />)
    expect(mocks.vaultProps).toHaveBeenLastCalledWith({
      view: activeView,
      signedIn: true,
      comments,
    })
  })
})
