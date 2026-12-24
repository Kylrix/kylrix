import { act, fireEvent, render, screen, within } from '@testing-library/react'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReactNode } from 'react'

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
  cache: {} as Record<string, unknown>,
  readCacheSync: vi.fn(),
  writeCache: vi.fn(),
  updateWorkspace: vi.fn(),
  invalidate: vi.fn(),
  addWorkspaceMember: vi.fn(),
  updateWorkspaceMember: vi.fn(),
  ensureWorkspaceInviteForPermissions: vi.fn(),
  getWorkspaceInvite: vi.fn(),
  listWorkspaceScopedInvites: vi.fn(),
  revokeWorkspaceScopedInvite: vi.fn(),
  updateWorkspaceDefaultInvite: vi.fn(),
  updateWorkspaceScopedInvite: vi.fn(),
  writeText: vi.fn(),
  vault: {
    prepareWorkspaceKeyForAction: vi.fn(),
    ensureWorkspaceKey: vi.fn(),
    unlockVaultForAction: vi.fn(),
  },
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../common/LiveUserSearchInput', () => ({
  LiveUserSearchInput: (props: {
    id?: string
    value: string
    placeholder?: string
    onChange: (value: string) => void
    onSelect: (user: { id: string; username?: string; name: string }) => void
    disabled?: boolean
  }) => (
    <div>
      <input
        id={props.id}
        value={props.value}
        placeholder={props.placeholder}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.target.value)}
      />
      <button
        type="button"
        data-testid="select-username"
        onClick={() => props.onSelect({ id: 'user-9', username: 'alice', name: 'Alice' })}
      >
        select username
      </button>
      <button
        type="button"
        data-testid="select-id"
        onClick={() => props.onSelect({ id: 'user-8', username: '', name: 'Bob' })}
      >
        select id
      </button>
    </div>
  ),
}))

vi.mock('../../server/workspaces', () => ({
  updateWorkspace: mocks.updateWorkspace,
  addWorkspaceMember: mocks.addWorkspaceMember,
  updateWorkspaceMember: mocks.updateWorkspaceMember,
  ensureWorkspaceInviteForPermissions: mocks.ensureWorkspaceInviteForPermissions,
  getWorkspaceInvite: mocks.getWorkspaceInvite,
  listWorkspaceScopedInvites: mocks.listWorkspaceScopedInvites,
  revokeWorkspaceScopedInvite: mocks.revokeWorkspaceScopedInvite,
  updateWorkspaceDefaultInvite: mocks.updateWorkspaceDefaultInvite,
  updateWorkspaceScopedInvite: mocks.updateWorkspaceScopedInvite,
}))

vi.mock('../../lib/local-first/connection-cache', () => ({
  workspaceDefaultInviteCacheKey: (workspaceId: string) => `default:${workspaceId}`,
  workspaceScopedInvitesCacheKey: (workspaceId: string) => `scoped:${workspaceId}`,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../vault/VaultSession', () => ({
  useVaultSession: () => mocks.vault,
}))

import { ScopedInvitesSidebar } from './WorkspaceSidebars'

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const workspace = (overrides: Record<string, unknown> = {}) => ({
  id: 'ws-1',
  name: 'Alpha',
  description: 'Workspace description',
  isAgentic: false,
  isPersonal: false,
  role: 'owner',
  scope: 'admin',
  keychainScope: true,
  ...overrides,
}) as any

const member = (overrides: Record<string, unknown> = {}) =>

({
    userId: 'user-1',
    name: 'Alice Member',
    email: 'alice@example.com',
    username: 'alice',
    role: 'member',
    scope: 'read',
    keychainScope: false,
    ...overrides,
  }) as any

const defaultInvite = (overrides: Record<string, unknown> = {}) =>

({
    kind: 'default',
    id: 'default',
    workspaceId: 'ws-1',
    name: 'Alpha',
    code: 'def-code',
    label: null,
    scope: 'read',
    keychainScope: false,
    expiresAt: null,
    expired: false,
    createdAt: '2025-01-01T00:00:00.000Z',
    createdByYou: true,
    uses: [],
    ...overrides,
  }) as any

const scopedInvite = (overrides: Record<string, unknown> = {}) =>

({
    kind: 'scoped',
    id: 'inv-1',
    workspaceId: 'ws-1',
    code: 'scoped-code',
    label: 'Contractor',
    scope: 'write',
    keychainScope: true,
    expiresAt: null,
    expired: false,
    createdAt: '2025-01-01T00:00:00.000Z',
    createdByYou: true,
    uses: [],
    ...overrides,
  }) as any

const card = (text: string) => {
  const matches = screen.getAllByText(text)
  const element = matches.find((item) => item.closest('li.rounded-xl')) ?? matches[0]
  const container = element.closest('.rounded-xl')
  if (!container) throw new Error(`No card for ${text}`)
  return container as HTMLElement
}

const activeCard = () => {
  const element = screen.getByText('Active invite link')
  const container = element.closest('div.rounded-lg')
  if (!container) throw new Error('No active card')
  return container as HTMLElement
}

const topCard = () => {
  const element = screen.getByText('Share permissions')
  const container = element.closest('div.rounded-xl')
  if (!container) throw new Error('No top card')
  return container as HTMLElement
}

const renderInvites = async (options: {
  workspaceId?: string
  cache?: Record<string, unknown>
  defaultRaw?: unknown
  rows?: unknown[]
  pending?: boolean
} = {}) => {
  mocks.cache = options.cache ?? {}
  if (!options.pending) {
    mocks.getWorkspaceInvite.mockResolvedValue(options.defaultRaw ?? null)
    mocks.listWorkspaceScopedInvites.mockResolvedValue(options.rows ?? [])
  }
  const onClose = vi.fn()
  render(
    <ScopedInvitesSidebar
      open
      workspaceId={options.workspaceId ?? 'ws-1'}
      workspaceName="Alpha"
      onClose={onClose}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  if (!options.pending) await flush()
  return { panel, view, onClose }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.cache = {}
  mocks.readCacheSync.mockReset()
  mocks.readCacheSync.mockImplementation((name: string) => mocks.cache[name] ?? null)
  mocks.writeCache.mockReset()
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.updateWorkspace.mockReset()
  mocks.invalidate.mockReset()
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.addWorkspaceMember.mockReset()
  mocks.updateWorkspaceMember.mockReset()
  mocks.ensureWorkspaceInviteForPermissions.mockReset()
  mocks.getWorkspaceInvite.mockReset()
  mocks.listWorkspaceScopedInvites.mockReset()
  mocks.revokeWorkspaceScopedInvite.mockReset()
  mocks.updateWorkspaceDefaultInvite.mockReset()
  mocks.updateWorkspaceScopedInvite.mockReset()
  mocks.writeText.mockReset()
  mocks.writeText.mockResolvedValue(undefined)
  mocks.vault.prepareWorkspaceKeyForAction.mockReset()
  mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValue(true)
  mocks.vault.ensureWorkspaceKey.mockReset()
  mocks.vault.ensureWorkspaceKey.mockResolvedValue(undefined)
  mocks.vault.unlockVaultForAction.mockReset()
  mocks.vault.unlockVaultForAction.mockResolvedValue(true)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ScopedInvitesSidebar', () => {
  it('renders loading state, normalizes payloads, and caches loaded links', async () => {
    const defaultDeferred = deferred<unknown>()
    const rowsDeferred = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockReturnValueOnce(defaultDeferred.promise)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsDeferred.promise)
    const { panel } = await renderInvites({ pending: true })
    expect(panel).toMatchObject({
      key: 'workspace-scoped-invites-ws-1',
      width: 500,
      presentation: 'bottom',
      mobileHeight: 82,
    })
    expect(screen.getByText('Preparing default invite link…')).toBeInTheDocument()
    expect(screen.getAllByText('Loading invite links…').length).toBeGreaterThanOrEqual(2)

    await act(async () => {
      defaultDeferred.resolve({
        kind: 'default',
        code: 'def-code',
        workspaceId: 123,
        name: null,
        scope: 'bogus',
        expiresAt: '',
        createdAt: 456,
        uses: 'not-an-array',
      })
      rowsDeferred.resolve([
        null,
        'bad',
        {},
        { id: '', code: 'x' },
        { id: 'missing-code' },
        {
          kind: 'scoped',
          id: 'inv-valid',
          code: 'c-1',
          workspaceId: 9,
          label: '',
          scope: 'write',
          keychainScope: true,
          expiresAt: null,
          createdAt: 9,
          uses: null,
        },
        {
          kind: 'scoped',
          id: 'inv-admin',
          code: 'c-2',
          label: 'Admin link',
          scope: 'admin',
          expiresAt: 'not-a-date',
          expired: false,
          createdByYou: true,
        },
      ])
      await Promise.all([defaultDeferred.promise, rowsDeferred.promise])
    })
    await flush()

    expect(screen.getByText('Default invite link')).toBeInTheDocument()
    expect(screen.getAllByText('Never expires').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Read-only').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Keychain access')).toHaveLength(1)
    expect(screen.getAllByText('No keychain').length).toBeGreaterThan(0)
    expect(screen.getByText('Admin link')).toBeInTheDocument()
    expect(screen.getAllByText('Invite link').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Expires —').length).toBeGreaterThan(0)
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'default:ws-1',
      [
        expect.objectContaining({
          kind: 'default',
          id: 'default',
          workspaceId: '',
          name: 'Workspace',
          code: 'def-code',
          scope: 'read',
          keychainScope: false,
          expiresAt: null,
          expired: false,
          createdAt: null,
          createdByYou: false,
          uses: [],
        }),
      ],
    )
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'scoped:ws-1',
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'scoped',
          id: 'inv-valid',
          workspaceId: '',
          label: null,
          scope: 'write',
          keychainScope: true,
          createdAt: '',
          uses: [],
        }),
        expect.objectContaining({ id: 'inv-admin', label: 'Admin link', scope: 'admin' }),
      ]),
    )
    const scopedWrite = mocks.writeCache.mock.calls.find((call) => call[0] === 'scoped:ws-1')
    expect(scopedWrite?.[1]).toHaveLength(2)
  })

  it('hydrates from cache, handles malformed cache data, and keeps default active when refreshed away', async () => {
    const cachedDefault = defaultInvite({ scope: 'write', keychainScope: true, uses: [] })
    const cache = {
      'default:ws-1': { items: [cachedDefault] },
      'scoped:ws-1': {
        items: [
          'bad',
          null,
          { id: '', code: 'a' },
          { id: 'cached-missing-code' },
          scopedInvite({ id: 'cached-1', code: 'cc', label: null, workspaceId: 4, createdAt: 8, uses: 'x' }),
        ],
      },
    }
    const defaultDeferred = deferred<unknown>()
    const rowsDeferred = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockReturnValueOnce(defaultDeferred.promise)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsDeferred.promise)
    await renderInvites({ pending: true, cache })

    expect(screen.getByText('Default invite link')).toBeInTheDocument()
    expect(screen.getAllByText('Invite link').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Write').length).toBeGreaterThan(0)
    await act(async () => {
      defaultDeferred.resolve(null)
      rowsDeferred.resolve([])
      await Promise.all([defaultDeferred.promise, rowsDeferred.promise])
    })
    await flush()
    expect(screen.getByText('Default invite link is unavailable right now.')).toBeInTheDocument()
    expect(
      screen.getByText('Select permissions to find or create an invite link.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Pick a permission combination above and its link will appear here automatically.')).toBeInTheDocument()
  })

  it('shows cached default only while scoped loading and selects default from a valid invite', async () => {
    const cache = {
      'default:ws-1': { items: [defaultInvite({ scope: 'admin', keychainScope: true })] },
    }
    const rowsDeferred = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockResolvedValue(defaultInvite({ scope: 'admin', keychainScope: true }))
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsDeferred.promise)
    await renderInvites({ pending: true, cache })
    expect(screen.getByText('Default invite link')).toBeInTheDocument()
    expect(screen.getByText('Loading invite links…')).toBeInTheDocument()
    await act(async () => {
      rowsDeferred.resolve([])
      await rowsDeferred.promise
    })
    await flush()
    expect(screen.getByText('Default invite link')).toBeInTheDocument()
    expect(screen.getByText('Pick a permission combination above and its link will appear here automatically.')).toBeInTheDocument()
  })

  it('uses malformed cached default to fall back and active-key edge branches', async () => {
    const cache = {
      'default:ws-1': { items: ['bad'] },
      'scoped:ws-1': { items: [null] },
    }
    const { view } = await renderInvites({ cache, defaultRaw: null, rows: [] })
    expect(view.container.textContent).toContain('Default invite link is unavailable right now.')
    expect(screen.getByText('Select permissions to find or create an invite link.')).toBeInTheDocument()
  })

  it('picks the first non-expired scoped invite when no default invite exists', async () => {
    await renderInvites({
      defaultRaw: null,
      rows: [
        scopedInvite({ id: 'expired-1', code: 'e1', label: 'Expired link', expired: true }),
        scopedInvite({ id: 'live-1', code: 'l1', label: null, scope: 'admin', keychainScope: false }),
      ],
    })
    expect(screen.getByText('Default invite link is unavailable right now.')).toBeInTheDocument()
    expect(screen.getByText('Active invite link')).toBeInTheDocument()
    expect(screen.getAllByText('Invite link').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Admin').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Expired').length).toBeGreaterThan(0)
    const expiredCard = card('Expired link')
    const expiredButton = within(expiredCard).getByTitle(
      'This link has expired — extend validity to share it again',
    )
    expect(expiredButton).toBeDisabled()
    expect(within(expiredCard).getAllByText('Expired').length).toBeGreaterThan(1)
  })

  it('renders empty scoped list and all-expired scoped invites', async () => {
    await renderInvites({
      defaultRaw: null,
      rows: [scopedInvite({ id: 'old', code: 'o', expired: true, expiresAt: 'bad' })],
    })
    expect(screen.getByText('Expired —')).toBeInTheDocument()
    expect(screen.getByText('Select permissions to find or create an invite link.')).toBeInTheDocument()
    expect(screen.queryByText('Active invite link')).not.toBeInTheDocument()
  })

  it('reports load errors from Error and non-Error rejections and handles cancellation', async () => {
    mocks.getWorkspaceInvite.mockRejectedValueOnce(new Error('network down'))
    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([])
    await renderInvites()
    expect(screen.getByText('network down')).toBeInTheDocument()
    expect(screen.getByText('Default invite link is unavailable right now.')).toBeInTheDocument()
    expect(screen.getByText('Pick a permission combination above and its link will appear here automatically.')).toBeInTheDocument()

    vi.clearAllMocks()
    mocks.panelConfig = null
    mocks.writeCache.mockResolvedValue(undefined)
    mocks.getWorkspaceInvite.mockRejectedValueOnce('raw failure')
    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([])
    await renderInvites()
    expect(screen.getByText('Could not load invite links')).toBeInTheDocument()

    vi.clearAllMocks()
    mocks.panelConfig = null
    mocks.writeCache.mockResolvedValue(undefined)
    const cachedScoped = scopedInvite({ id: 'keep', code: 'keep' })
    const defaultPending = deferred<unknown>()
    const rowsPending = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockReturnValueOnce(defaultPending.promise)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsPending.promise)
    const first = await renderInvites({
      pending: true,
      cache: { 'scoped:ws-1': { items: [cachedScoped] }, 'default:ws-1': { items: [defaultInvite()] } },
    })
    first.view.unmount()
    await act(async () => {
      defaultPending.reject(new Error('late'))
      rowsPending.reject(new Error('late'))
      await Promise.allSettled([defaultPending.promise, rowsPending.promise])
    })
    await flush()

    vi.clearAllMocks()
    mocks.panelConfig = null
    const pendingResolve = deferred<unknown>()
    const rowsResolve = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockReturnValueOnce(pendingResolve.promise)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsResolve.promise)
    const second = await renderInvites({ pending: true })
    second.view.unmount()
    await act(async () => {
      pendingResolve.resolve(defaultInvite())
      rowsResolve.resolve([scopedInvite()])
      await Promise.all([pendingResolve.promise, rowsResolve.promise])
    })
    await flush()
  })

  it('reuses existing matches and creates links with debounce and keychain preparation', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [scopedInvite({ id: 'scoped-write', code: 'sw', label: 'Scoped Write', scope: 'write', keychainScope: true })],
    })
    const top = topCard()
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    expect(screen.getByText('Preparing…')).toBeInTheDocument()
    expect(screen.getByText('Finding or creating an invite link…')).toBeInTheDocument()
    expect(mocks.ensureWorkspaceInviteForPermissions).not.toHaveBeenCalled()

    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: false,
      invite: scopedInvite({ id: 'new-write', code: 'nw', label: '', scope: 'write', keychainScope: false }),
    })
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    expect(mocks.ensureWorkspaceInviteForPermissions).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', scope: 'write', keychainScope: false },
    })
    expect(screen.getByText('Created a new link for this permission combination.')).toBeInTheDocument()
    expect(screen.getByText('Auto-reuse')).toBeInTheDocument()
    expect(screen.getAllByText('Invite link').length).toBeGreaterThan(0)

    fireEvent.click(within(top).getByRole('button', { name: 'Read' }))
    expect(screen.getByText('Using the existing link for these permissions.')).toBeInTheDocument()
    expect(within(activeCard()).getByText('Default invite link')).toBeInTheDocument()

    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    fireEvent.click(within(top).getByRole('checkbox'))
    expect(screen.getByText('Using the existing link for these permissions.')).toBeInTheDocument()
    expect(within(activeCard()).getByText('Scoped Write')).toBeInTheDocument()

    fireEvent.click(within(top).getByRole('button', { name: 'Admin' }))
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    fireEvent.click(within(top).getByRole('button', { name: 'Admin' }))
    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: true,
      invite: defaultInvite({ scope: 'admin', keychainScope: true, code: 'admin-code' }),
    })
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    expect(mocks.ensureWorkspaceInviteForPermissions).toHaveBeenLastCalledWith({
      data: { workspaceId: 'ws-1', scope: 'admin', keychainScope: true },
    })
    expect(mocks.vault.prepareWorkspaceKeyForAction).toHaveBeenCalledWith(
      'ws-1',
      'Unlock your vault to prepare a keychain-access invite',
    )
    expect(screen.getByText('Using the existing link for these permissions.')).toBeInTheDocument()
    expect(within(activeCard()).getByText('Default invite link')).toBeInTheDocument()
  })

  it('surfaces ensure, preparation, and normalization failures', async () => {
    vi.useFakeTimers()
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [],
    })
    const top = topCard()
    const trigger = async () => {
      fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
      await act(async () => {
        vi.advanceTimersByTime(220)
        await Promise.resolve()
      })
      await flush()
    }

    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({ reused: false, invite: null })
    await trigger()
    expect(screen.getByText('Could not prepare an invite link')).toBeInTheDocument()

    mocks.ensureWorkspaceInviteForPermissions.mockRejectedValueOnce(new Error('mint failed'))
    await trigger()
    expect(screen.getByText('mint failed')).toBeInTheDocument()

    mocks.ensureWorkspaceInviteForPermissions.mockRejectedValueOnce('raw failure')
    await trigger()
    expect(screen.getAllByText('Could not prepare an invite link').length).toBeGreaterThan(0)

    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValueOnce(false)
    fireEvent.click(within(top).getByRole('checkbox'))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    expect(
      screen.getByText('Unlock your vault to prepare a keychain-access invite.'),
    ).toBeInTheDocument()

    mocks.vault.prepareWorkspaceKeyForAction.mockRejectedValueOnce(new Error('vault locked'))
    await trigger()
    expect(screen.getByText('vault locked')).toBeInTheDocument()
  })

  it('ignores stale ensure completions after selection changes', async () => {
    vi.useFakeTimers()
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [scopedInvite({ id: 'other', code: 'o', label: 'Other', scope: 'admin', keychainScope: false })],
    })
    const top = topCard()
    const ensurePending = deferred<unknown>()
    mocks.ensureWorkspaceInviteForPermissions.mockReturnValueOnce(ensurePending.promise)
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    expect(mocks.ensureWorkspaceInviteForPermissions).toHaveBeenCalledTimes(1)
    fireEvent.click(within(card('Other')).getByRole('button', { name: 'Manage' }))
    await act(async () => {
      ensurePending.resolve({
        reused: false,
        invite: scopedInvite({ id: 'stale', code: 's', scope: 'write', keychainScope: false }),
      })
      await ensurePending.promise
    })
    await flush()
    expect(within(activeCard()).getByText('Other')).toBeInTheDocument()
    expect(screen.queryByText('Created a new link for this permission combination.')).not.toBeInTheDocument()
    expect(screen.getByText('Contractor')).toBeInTheDocument()
  })

  it('ignores stale ensure failures and preparation false results', async () => {
    vi.useFakeTimers()
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [scopedInvite({ id: 'other', code: 'o', label: 'Other', scope: 'admin', keychainScope: false })],
    })
    const top = topCard()
    const preparePending = deferred<boolean>()
    mocks.vault.prepareWorkspaceKeyForAction.mockReturnValueOnce(preparePending.promise)
    fireEvent.click(within(top).getByRole('checkbox'))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    fireEvent.click(within(card('Other')).getByRole('button', { name: 'Manage' }))
    await act(async () => {
      preparePending.resolve(false)
      await preparePending.promise
    })
    await flush()
    expect(
      screen.queryByText('Unlock your vault to prepare a keychain-access invite.'),
    ).not.toBeInTheDocument()

    const rejectPending = deferred<never>()
    mocks.ensureWorkspaceInviteForPermissions.mockReturnValueOnce(rejectPending.promise)
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    fireEvent.click(within(card('Default invite')).getByRole('button', { name: 'Manage' }))
    await act(async () => {
      rejectPending.reject('late failure')
      await Promise.allSettled([rejectPending.promise])
    })
    await flush()
    expect(screen.queryByText('Could not prepare an invite link')).not.toBeInTheDocument()
  })

  it('merges initial loads with in-flight mutations and swaps cache writes safely', async () => {
    vi.useFakeTimers()
    const defaultPending = deferred<unknown>()
    const rowsPending = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockReturnValueOnce(defaultPending.promise)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsPending.promise)
    await renderInvites({ pending: true })
    const top = topCard()
    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: false,
      invite: scopedInvite({ id: 'new-1', code: 'n1', scope: 'write', keychainScope: false }),
    })
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    expect(screen.getByText('Created a new link for this permission combination.')).toBeInTheDocument()

    await act(async () => {
      defaultPending.resolve(defaultInvite({ code: 'late-default' }))
      rowsPending.resolve([
        scopedInvite({ id: 'new-1', code: 'n1', label: 'Fresh', scope: 'write', keychainScope: false }),
        scopedInvite({ id: 'remote-2', code: 'r2', label: 'Remote', scope: 'admin', keychainScope: false }),
      ])
      await Promise.all([defaultPending.promise, rowsPending.promise])
    })
    await flush()
    expect(screen.getAllByText('Contractor').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Remote').length).toBeGreaterThan(0)
    expect(screen.getByText('Default invite')).toBeInTheDocument()
  })

  it('merges remote rows while preserving local extras after mutations', async () => {
    vi.useFakeTimers()
    const rowsPending = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockResolvedValueOnce(null)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsPending.promise)
    await renderInvites({ pending: true })
    const top = topCard()
    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: false,
      invite: scopedInvite({ id: 'local-only', code: 'loc', label: 'Local', scope: 'write', keychainScope: false }),
    })
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    await act(async () => {
      rowsPending.resolve([
        scopedInvite({ id: 'remote', code: 'r', label: 'Remote', scope: 'admin', keychainScope: false }),
      ])
      await rowsPending.promise
    })
    await flush()
    expect(screen.getAllByText('Local').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Remote').length).toBeGreaterThan(0)
  })
})
