// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  getPublicVaultShareView: vi.fn(),
  getPublicTotpSecret: vi.fn(),
  listObjectComments: vi.fn(),
  pageHead: vi.fn((options: any) => ({ __head: options })),
  ogImageUrl: vi.fn(
    (options: any) => `https://img.example/${options.kind}/${options.id}/${options.version ?? 'none'}`,
  ),
  safePublicText: vi.fn((value: unknown, max: number) =>
    typeof value === 'string' ? value.slice(0, max).trim() : '',
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
  }),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  safePublicText: mocks.safePublicText,
}))

vi.mock('../components/vault/PublicVaultView', () => ({
  PublicVaultView: (props: any) => (
    <div data-testid="vault-view">
      {String(props.signedIn)}|{props.comments.length}|{props.view.state}
    </div>
  ),
}))

vi.mock('../components/vault/PublicTotpView', () => ({
  PublicTotpView: (props: any) => (
    <div data-testid="totp-view">
      {String(props.signedIn)}|{props.comments.length}|
      {props.secret ? props.secret.id : 'none'}|{JSON.stringify(props.keySegments ?? null)}
    </div>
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
import { Route as VaultLinkedRoute } from './vault.$id.$'
import { Route as CodeRoute } from './code.$id'
import { Route as CodeLinkedRoute } from './code.$id.$'
import { Route as TotpRoute } from './totp.$id'
import { Route as TotpLinkedRoute } from './totp.$id.$'
import { Route as LegacyTotpRoute } from './vault.totp.$id'
import { Route as LegacyTotpLinkedRoute } from './vault.totp.$id.$'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getCurrentSession.mockReset().mockResolvedValue({ id: 'u1' })
  mocks.getPublicVaultShareView.mockReset().mockResolvedValue({
    state: 'unavailable',
  })
  mocks.getPublicTotpSecret.mockReset().mockResolvedValue(null)
  mocks.listObjectComments.mockReset().mockResolvedValue([{ id: 'c1' }])
  mocks.safePublicText.mockImplementation((value: unknown, max: number) =>
    typeof value === 'string' ? value.slice(0, max).trim() : '',
  )
})

const renderComponent = (Route: any, loaderData: any, params: any = {}) => {
  Route.useLoaderData = () => loaderData
  Route.useParams = () => params
  return render(<Route.component />)
}

const vaultHeadCases = (Route: any, id: string) => {
  const activeSecret = {
    id,
    name: 'My Secret',
    itemType: 'login',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
  Route.head({
    loaderData: { view: { state: 'active', secret: activeSecret } },
    params: { id },
  })
  expect(mocks.pageHead).toHaveBeenLastCalledWith(
    expect.objectContaining({
      title: 'My Secret · Kylrix',
      description: 'login shared through Kylrix. Decrypts in memory only.',
      path: `/vault/${id}`,
      image: `https://img.example/vault/${id}/2026-01-01T00:00:00.000Z`,
      imageAlt: 'My Secret',
      type: 'article',
    }),
  )

  mocks.pageHead.mockClear()
  Route.head({
    loaderData: { view: { state: 'active', secret: { ...activeSecret, name: '' } } },
    params: { id },
  })
  expect(mocks.pageHead).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'Shared vault item · Kylrix', imageAlt: 'Shared vault item' }),
  )

  mocks.pageHead.mockClear()
  Route.head({ loaderData: undefined, params: { id } })
  expect(mocks.pageHead).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Shared vault item · Kylrix',
      description: 'An encrypted secret shared through Kylrix.',
      image: `https://img.example/vault/${id}/none`,
    }),
  )
}

const vaultLoaderCases = async (Route: any, id: string) => {
  mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
  mocks.getPublicVaultShareView.mockResolvedValueOnce({
    state: 'active',
    secret: { id, name: 'Secret' },
  })
  mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: true,
    view: { state: 'active', secret: { id, name: 'Secret' } },
    comments: [{ id: 'c1' }],
  })
  expect(mocks.getPublicVaultShareView).toHaveBeenCalledWith({ data: { id } })
  expect(mocks.listObjectComments).toHaveBeenCalledWith({
    data: { targetType: 'vault', targetId: id },
  })

  // signed-out user, active view, comments failure falls back to empty list
  mocks.getCurrentSession.mockResolvedValueOnce(null)
  mocks.getPublicVaultShareView.mockResolvedValueOnce({
    state: 'active',
    secret: { id },
  })
  mocks.listObjectComments.mockRejectedValueOnce(new Error('comments down'))
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: false,
    view: { state: 'active', secret: { id } },
    comments: [],
  })

  // unavailable view skips comments and tolerates load errors
  mocks.getCurrentSession.mockRejectedValueOnce(new Error('session down'))
  mocks.getPublicVaultShareView.mockResolvedValueOnce({ state: 'unavailable' })
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: false,
    view: { state: 'unavailable' },
    comments: [],
  })

  mocks.getCurrentSession.mockRejectedValueOnce(new Error('session down'))
  mocks.getPublicVaultShareView.mockRejectedValueOnce(new Error('vault down'))
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: false,
    view: { state: 'unavailable' },
    comments: [],
  })
}

describe('public vault share routes', () => {
  it.each([
    ['primary', VaultRoute, '/vault/$id'],
    ['legacy linked', VaultLinkedRoute, '/vault/$id/$'],
  ] as const)('loads, builds head metadata, and renders the %s route', async (_name, Route, path) => {
    expect(Route.path).toBe(path)
    await vaultLoaderCases(Route, 'vault1')
    vaultHeadCases(Route, 'vault1')

    mocks.pageHead.mockClear()
    const view = { state: 'active', secret: { id: 'vault1' } }
    const rendered = renderComponent(Route, {
      signedIn: true,
      view,
      comments: [{ id: 'c1' }],
    })
    expect(screen.getByTestId('vault-view')).toHaveTextContent('true|1|active')
    rendered.unmount()
  })
})

const totpHeadCases = (Route: any, id: string, path: string) => {
  const expectHead = (secret: any, title: string, description: string) => {
    mocks.pageHead.mockClear()
    Route.head({ loaderData: secret === undefined ? undefined : { secret }, params: { id } })
    expect(mocks.pageHead).toHaveBeenCalledWith({
      title: `${title} · Kylrix`,
      description,
      path: `/${path}/${id}`,
      image: `https://img.example/code/${id}/none`,
      imageAlt: title,
      type: 'article',
    })
  }

  expectHead(undefined, 'Shared auth code', 'A live one-time code shared through Kylrix.')
  expectHead(
    { issuer: 'Issuer', accountName: 'acct', account: 'legacy' },
    'Issuer',
    'acct · a live one-time code shared through Kylrix.',
  )
  expectHead(
    { issuer: '', accountName: 'acct', account: 'legacy' },
    'acct',
    'acct · a live one-time code shared through Kylrix.',
  )
  expectHead(
    { issuer: '', accountName: '', account: 'legacy' },
    'legacy',
    'legacy · a live one-time code shared through Kylrix.',
  )
  expectHead(
    { issuer: '', accountName: '', account: '' },
    'Shared auth code',
    'A live one-time code shared through Kylrix.',
  )
}

const totpLoaderCases = async (Route: any, id: string) => {
  mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
  mocks.getPublicTotpSecret.mockResolvedValueOnce({ id, issuer: 'Issuer' })
  mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: true,
    secret: { id, issuer: 'Issuer' },
    comments: [{ id: 'c1' }],
  })
  expect(mocks.getPublicTotpSecret).toHaveBeenCalledWith({ data: { id } })
  expect(mocks.listObjectComments).toHaveBeenCalledWith({
    data: { targetType: 'totp', targetId: id },
  })

  mocks.getCurrentSession.mockResolvedValueOnce(null)
  mocks.getPublicTotpSecret.mockResolvedValueOnce({ id })
  mocks.listObjectComments.mockRejectedValueOnce(new Error('comments down'))
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: false,
    secret: { id },
    comments: [],
  })

  // no secret skips comment lookup
  mocks.getCurrentSession.mockRejectedValueOnce(new Error('session down'))
  mocks.getPublicTotpSecret.mockResolvedValueOnce(null)
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: false,
    secret: null,
    comments: [],
  })

  mocks.getCurrentSession.mockRejectedValueOnce(new Error('session down'))
  mocks.getPublicTotpSecret.mockRejectedValueOnce(new Error('totp down'))
  await expect(Route.loader({ params: { id } })).resolves.toEqual({
    signedIn: false,
    secret: null,
    comments: [],
  })
}

describe('public totp share routes', () => {
  it.each([
    ['code primary', CodeRoute, '/code/$id', 'code', false],
    ['code linked', CodeLinkedRoute, '/code/$id/$', 'code', true],
    ['totp primary', TotpRoute, '/totp/$id', 'totp', false],
    ['totp linked', TotpLinkedRoute, '/totp/$id/$', 'totp', true],
    ['legacy vault totp', LegacyTotpRoute, '/vault/totp/$id', 'vault/totp', false],
    ['legacy vault totp linked', LegacyTotpLinkedRoute, '/vault/totp/$id/$', 'vault/totp', true],
  ] as const)(
    'loads, builds head metadata, and renders the %s route',
    async (_name, Route, routePath, headPath, linked) => {
      expect(Route.path).toBe(routePath)
      await totpLoaderCases(Route, 'totp1')
      totpHeadCases(Route, 'totp1', headPath)

      const rendered = renderComponent(
        Route,
        {
          signedIn: true,
          secret: { id: 'totp1' },
          comments: [{ id: 'c1' }, { id: 'c2' }],
        },
        { _splat: 'a//b' },
      )
      if (linked) {
        expect(screen.getByTestId('totp-view')).toHaveTextContent('true|2|totp1|["a","b"]')
        rendered.unmount()

        const plain = renderComponent(
          Route,
          { signedIn: false, secret: null, comments: [] },
          { _splat: '' },
        )
        expect(screen.getByTestId('totp-view')).toHaveTextContent('false|0|none|[]')
        plain.unmount()
      } else {
        expect(screen.getByTestId('totp-view')).toHaveTextContent('true|2|totp1|null')
        rendered.unmount()
      }
    },
  )
})
