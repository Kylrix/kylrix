// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: {} as Record<string, unknown>,
  params: { id: 'share-1' } as Record<string, string | undefined>,
  listObjectComments: vi.fn(),
  getCurrentSession: vi.fn(),
  getPublicVaultShareView: vi.fn(),
  getPublicTotpSecret: vi.fn(),
  safePublicText: vi.fn((value: string | null | undefined, max: number) =>
    value ? String(value).slice(0, max) : '',
  ),
  pageHead: vi.fn((args: Record<string, unknown>) => ({ kind: 'head', ...args })),
  ogImageUrl: vi.fn(
    (args: { kind: string; id: string; version?: string }) =>
      `og:${args.kind}:${args.id}:${args.version ?? 'none'}`,
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useParams: () => mocks.params,
  }),
}))

vi.mock('../lib/site-meta', () => ({
  safePublicText: mocks.safePublicText,
  pageHead: mocks.pageHead,
  ogImageUrl: mocks.ogImageUrl,
}))

vi.mock('../components/vault/PublicVaultView', () => ({
  PublicVaultView: (props: Record<string, unknown>) => (
    <div data-testid="public-vault-view" data-props={JSON.stringify(props)} />
  ),
}))

vi.mock('../components/vault/PublicTotpView', () => ({
  PublicTotpView: (props: Record<string, unknown>) => (
    <div data-testid="public-totp-view" data-props={JSON.stringify(props)} />
  ),
}))

vi.mock('../server/comments', () => ({
  listObjectComments: mocks.listObjectComments,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/vault', () => ({
  getPublicVaultShareView: mocks.getPublicVaultShareView,
  getPublicTotpSecret: mocks.getPublicTotpSecret,
}))

import { Route as VaultRoute } from './vault.$id'
import { Route as VaultSplatRoute } from './vault.$id.$'
import { Route as CodeRoute } from './code.$id'
import { Route as CodeSplatRoute } from './code.$id.$'
import { Route as TotpRoute } from './totp.$id'
import { Route as TotpSplatRoute } from './totp.$id.$'
import { Route as VaultTotpRoute } from './vault.totp.$id'
import { Route as VaultTotpSplatRoute } from './vault.totp.$id.$'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.params = { id: 'share-1' }
  mocks.loaderData = {}
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.listObjectComments.mockResolvedValue([{ id: 'c1' }])
})

const vaultRoutes = [VaultRoute, VaultSplatRoute] as any[]
const totpRoutes = [
  { route: CodeRoute, base: '/code/share-1' },
  { route: CodeSplatRoute, base: '/code/share-1', splat: true },
  { route: TotpRoute, base: '/totp/share-1' },
  { route: TotpSplatRoute, base: '/totp/share-1', splat: true },
  { route: VaultTotpRoute, base: '/vault/totp/share-1' },
  { route: VaultTotpSplatRoute, base: '/vault/totp/share-1', splat: true },
]

describe('public vault share routes', () => {
  it('loads active shares, signed-out visitors, unavailable shares, and comment failures', async () => {
    for (const route of vaultRoutes) {
      mocks.getPublicVaultShareView.mockResolvedValueOnce({
        state: 'active',
        secret: { id: 'v1' },
      })
      await expect(route.loader({ params: { id: 'share-1' } })).resolves.toEqual({
        signedIn: true,
        view: { state: 'active', secret: { id: 'v1' } },
        comments: [{ id: 'c1' }],
      })
      expect(mocks.listObjectComments).toHaveBeenCalledWith({
        data: { targetType: 'vault', targetId: 'v1' },
      })

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
      mocks.getPublicVaultShareView.mockRejectedValueOnce(new Error('share'))
      await expect(route.loader({ params: { id: 'share-2' } })).resolves.toEqual({
        signedIn: false,
        view: { state: 'unavailable' },
        comments: [],
      })

      mocks.getPublicVaultShareView.mockResolvedValueOnce({ state: 'expired' })
      await expect(route.loader({ params: { id: 'share-3' } })).resolves.toEqual({
        signedIn: true,
        view: { state: 'expired' },
        comments: [],
      })

      mocks.getPublicVaultShareView.mockResolvedValueOnce({
        state: 'active',
        secret: { id: 'v2' },
      })
      mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
      await expect(route.loader({ params: { id: 'share-4' } })).resolves.toEqual({
        signedIn: true,
        view: { state: 'active', secret: { id: 'v2' } },
        comments: [],
      })
    }
  })

  it('builds vault metadata heads with and without active secrets', () => {
    for (const route of vaultRoutes) {
      const active = route.head({
        loaderData: {
          view: {
            state: 'active',
            secret: { name: 'WiFi password', itemType: 'login', updatedAt: '2024-01-01' },
          },
        },
        params: { id: 'share-1' },
      })
      expect(active).toEqual({
        kind: 'head',
        title: 'WiFi password · Kylrix',
        description: 'login shared through Kylrix. Decrypts in memory only.',
        path: '/vault/share-1',
        image: 'og:vault:share-1:2024-01-01',
        imageAlt: 'WiFi password',
        type: 'article',
      })

      const unavailable = route.head({
        loaderData: undefined,
        params: { id: 'share-2' },
      })
      expect(unavailable).toEqual({
        kind: 'head',
        title: 'Shared vault item · Kylrix',
        description: 'An encrypted secret shared through Kylrix.',
        path: '/vault/share-2',
        image: 'og:vault:share-2:none',
        imageAlt: 'Shared vault item',
        type: 'article',
      })
    }
  })

  it('renders the public vault view with loader data', () => {
    for (const route of vaultRoutes) {
      mocks.loaderData = { signedIn: true, view: { state: 'active' }, comments: [{ id: 'c1' }] }
      const { unmount } = render(<route.component />)
      const node = screen.getByTestId('public-vault-view')
      expect(JSON.parse(node.getAttribute('data-props')!)).toEqual({
        signedIn: true,
        view: { state: 'active' },
        comments: [{ id: 'c1' }],
      })
      unmount()
    }
  })
})

describe('public auth-code share routes', () => {
  it('loads secrets, comments, signed-out visitors, and failures', async () => {
    for (const { route } of totpRoutes) {
      mocks.getPublicTotpSecret.mockResolvedValueOnce({ id: 't1' })
      await expect(route.loader({ params: { id: 'share-1' } })).resolves.toEqual({
        signedIn: true,
        secret: { id: 't1' },
        comments: [{ id: 'c1' }],
      })
      expect(mocks.listObjectComments).toHaveBeenCalledWith({
        data: { targetType: 'totp', targetId: 't1' },
      })

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
      mocks.getPublicTotpSecret.mockRejectedValueOnce(new Error('missing'))
      await expect(route.loader({ params: { id: 'share-2' } })).resolves.toEqual({
        signedIn: false,
        secret: null,
        comments: [],
      })

      mocks.getPublicTotpSecret.mockResolvedValueOnce({ id: 't2' })
      mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
      await expect(route.loader({ params: { id: 'share-3' } })).resolves.toEqual({
        signedIn: true,
        secret: { id: 't2' },
        comments: [],
      })
    }
  })

  it('builds auth-code metadata with title and account fallbacks', () => {
    for (const { route, base } of totpRoutes) {
      const cases = [
        {
          secret: { issuer: 'GitHub', accountName: 'ada@example.com', account: '@ada' },
          title: 'GitHub',
          description: 'ada@example.com · a live one-time code shared through Kylrix.',
        },
        {
          secret: { issuer: '', accountName: 'ada@example.com', account: '@ada' },
          title: 'ada@example.com',
          description: 'ada@example.com · a live one-time code shared through Kylrix.',
        },
        {
          secret: { issuer: null, accountName: '', account: '@ada' },
          title: '@ada',
          description: '@ada · a live one-time code shared through Kylrix.',
        },
        {
          secret: {},
          title: 'Shared auth code',
          description: 'A live one-time code shared through Kylrix.',
        },
      ]
      for (const item of cases) {
        const result = route.head({
          loaderData: { secret: item.secret },
          params: { id: 'share-1' },
        })
        expect(result).toEqual({
          kind: 'head',
          title: `${item.title} · Kylrix`,
          description: item.description,
          path: base,
          image: 'og:code:share-1:none',
          imageAlt: item.title,
          type: 'article',
        })
      }
      const noSecret = route.head({ loaderData: undefined, params: { id: 'share-2' } })
      expect(noSecret.title).toBe('Shared auth code · Kylrix')
      expect(noSecret.description).toBe('A live one-time code shared through Kylrix.')
      expect(noSecret.path).toBe(base.replace('share-1', 'share-2'))
    }
  })

  it('renders public auth-code views and passes linked key segments', () => {
    for (const { route, splat } of totpRoutes) {
      mocks.loaderData = { signedIn: true, secret: { id: 't1' }, comments: [] }
      if (splat) {
        mocks.params = { id: 'share-1', _splat: 'a/b//c' }
      } else {
        mocks.params = { id: 'share-1' }
      }
      const { unmount } = render(<route.component />)
      const node = screen.getByTestId('public-totp-view')
      const props = JSON.parse(node.getAttribute('data-props')!)
      expect(props).toEqual(
        splat
          ? { secret: { id: 't1' }, keySegments: ['a', 'b', 'c'], signedIn: true, comments: [] }
          : { secret: { id: 't1' }, signedIn: true, comments: [] },
      )
      unmount()

      if (splat) {
        mocks.params = { id: 'share-1', _splat: '' }
        const { unmount: unmountEmpty } = render(<route.component />)
        expect(
          JSON.parse(
            screen.getByTestId('public-totp-view').getAttribute('data-props')!,
          ).keySegments,
        ).toEqual([])
        unmountEmpty()
      }
    }
  })
})
