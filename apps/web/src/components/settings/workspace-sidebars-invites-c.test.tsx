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

const reactProps = (element: Element) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  if (!key) throw new Error('React props missing')
  return (element as any)[key]
}

const invokeDisabledClick = (element: HTMLElement) => {
  const props = reactProps(element)
  if (!props?.onClick) throw new Error('missing onClick')
  act(() => {
    props.onClick({ preventDefault() {} })
  })
}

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

const inviteUse = (overrides: Record<string, unknown> = {}) => ({
  id: 'use-1',
  userId: 'user-1',
  name: 'Jane Doe',
  username: 'jane',
  email: 'jane@example.com',
  anonymous: false,
  firstViewedAt: '2025-02-01T10:00:00.000Z',
  lastViewedAt: '2025-02-02T10:00:00.000Z',
  joinedAt: '2025-02-03T10:00:00.000Z',
  viewCount: 1,
  ...overrides,
})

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

const manageCard = () => {
  const element = screen.getByText(/Leave empty or choose Forever/)
  const container = element.closest('div.rounded-xl')
  if (!container) throw new Error('No manage card')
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
  it('renders usage panels with anonymous and signed-in visitors', async () => {
    await renderInvites({
      defaultRaw: defaultInvite({ uses: [] }),
      rows: [
        scopedInvite({
          id: 'usage',
          code: 'u',
          label: 'Usage link',
          uses: [
            inviteUse({ id: 'anon', anonymous: true, name: 'Anon', joinedAt: '2025-03-01T12:00:00.000Z', viewCount: 1 }),
            inviteUse({ id: 'viewer', anonymous: false, name: 'Viewer', username: 'viewer', email: 'viewer@example.com', joinedAt: null, viewCount: 2, lastViewedAt: 'bad-date' }),
            inviteUse({ id: 'joined', anonymous: false, name: 'Joined User', username: null, email: null, joinedAt: '2025-03-01T12:00:00.000Z', lastViewedAt: null, viewCount: 1 }),
          ],
        }),
      ],
    })
    const defaultUsage = within(card('Default invite')).getByRole('button', { name: /Views & joins/ })
    fireEvent.click(defaultUsage)
    expect(screen.getByText('No one has opened this invite link yet.')).toBeInTheDocument()
    fireEvent.click(defaultUsage)
    expect(screen.queryByText('No one has opened this invite link yet.')).not.toBeInTheDocument()

    const usageCard = card('Usage link')
    const toggle = within(usageCard).getByRole('button', { name: /Views & joins/ })
    expect(within(usageCard).getByText('3 unique')).toBeInTheDocument()
    expect(within(usageCard).getByText('2 joined')).toBeInTheDocument()
    fireEvent.click(toggle)
    expect(screen.getByText('Anonymous')).toBeInTheDocument()
    expect(screen.getByText('@viewer')).toBeInTheDocument()
    expect(screen.getByText('viewer@example.com')).toBeInTheDocument()
    expect(screen.getByText('Joined User')).toBeInTheDocument()
    expect(screen.getAllByText('Joined').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Viewed')).toBeInTheDocument()
    expect(screen.getAllByText(/Joined .* · 1 view · Last/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Viewed only · 2 views · Last —/)).toBeInTheDocument()
    fireEvent.click(toggle)
    expect(screen.queryByText('Anonymous')).not.toBeInTheDocument()
  })

  it('revokes invites with confirmation, active fallback, error handling, and busy guards', async () => {
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [
        scopedInvite({ id: 'rev-1', code: 'r1', label: 'First', scope: 'write', keychainScope: false }),
        scopedInvite({ id: 'rev-2', code: 'r2', label: 'Second', scope: 'admin', keychainScope: false }),
      ],
    })
    const firstCard = card('First')
    fireEvent.click(within(firstCard).getByRole('button', { name: 'Manage' }))
    const revokeButton = within(firstCard).getByRole('button', { name: 'Revoke invite' })
    fireEvent.click(revokeButton)
    const confirmText = screen.getByText('Revoke this invite link? Anyone using it will lose access.')
    expect(confirmText).toBeInTheDocument()
    const confirmPanel = confirmText.parentElement!
    expect(within(firstCard).queryByRole('button', { name: 'Revoke invite' })).not.toBeInTheDocument()
    fireEvent.click(within(confirmPanel).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Revoke this invite link? Anyone using it will lose access.')).not.toBeInTheDocument()

    fireEvent.click(within(firstCard).getByRole('button', { name: 'Revoke invite' }))
    const pending = deferred<void>()
    mocks.revokeWorkspaceScopedInvite.mockReturnValueOnce(pending.promise)
    fireEvent.click(within(firstCard).getByRole('button', { name: 'Revoke' }))
    expect(screen.getByRole('button', { name: 'Revoking…' })).toBeDisabled()
    invokeDisabledClick(screen.getByRole('button', { name: 'Revoking…' }))
    expect(mocks.revokeWorkspaceScopedInvite).toHaveBeenCalledTimes(1)
    expect(mocks.revokeWorkspaceScopedInvite).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', id: 'rev-1' },
    })
    await act(async () => {
      pending.resolve()
      await pending.promise
    })
    await flush()
    expect(screen.queryByText('First')).not.toBeInTheDocument()
    expect(within(activeCard()).getByText('Default invite link')).toBeInTheDocument()
    expect(within(topCard()).getByText('Read-only')).toBeInTheDocument()

    const secondCard = card('Second')
    fireEvent.click(within(secondCard).getByRole('button', { name: 'Revoke invite' }))
    mocks.revokeWorkspaceScopedInvite.mockRejectedValueOnce(new Error('cannot revoke'))
    fireEvent.click(within(secondCard).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('cannot revoke')).toBeInTheDocument()
    expect(card('Second')).toBeInTheDocument()

    mocks.revokeWorkspaceScopedInvite.mockRejectedValueOnce('raw')
    fireEvent.click(within(secondCard).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Could not revoke invite')).toBeInTheDocument()

    mocks.revokeWorkspaceScopedInvite.mockResolvedValueOnce(undefined)
    fireEvent.click(within(card('Second')).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.queryByText('Second')).not.toBeInTheDocument()
    expect(screen.getByText('Pick a permission combination above and its link will appear here automatically.')).toBeInTheDocument()
  })

  it('clears active selection when revoking without a default invite and cancels editing on that card', async () => {
    await renderInvites({
      defaultRaw: null,
      rows: [
        scopedInvite({ id: 'only', code: 'o', label: 'Only link', scope: 'read', keychainScope: false }),
      ],
    })
    const onlyCard = card('Only link')
    expect(within(activeCard()).getByText('Only link')).toBeInTheDocument()
    fireEvent.click(within(onlyCard).getByRole('button', { name: 'Manage' }))
    fireEvent.click(within(onlyCard).getByRole('button', { name: 'Revoke invite' }))
    mocks.revokeWorkspaceScopedInvite.mockResolvedValueOnce(undefined)
    fireEvent.click(within(onlyCard).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.queryByText('Active invite link')).not.toBeInTheDocument()
    expect(screen.getByText('Default invite link is unavailable right now.')).toBeInTheDocument()
    expect(screen.getByText('Select permissions to find or create an invite link.')).toBeInTheDocument()
    expect(screen.queryByText('Only link')).not.toBeInTheDocument()
  })

  it('handles cache write rejections without surfacing unhandled errors', async () => {
    vi.useFakeTimers()
    mocks.writeCache.mockRejectedValue(new Error('cache fail'))
    await renderInvites({
      defaultRaw: defaultInvite({ code: 'def' }),
      rows: [],
    })
    const top = topCard()
    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: false,
      invite: defaultInvite({ code: 'def2', scope: 'write', keychainScope: false }),
    })
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: false,
      invite: scopedInvite({ id: 'new-scoped', code: 'ns', label: 'New', scope: 'admin', keychainScope: false }),
    })
    fireEvent.click(within(top).getByRole('checkbox'))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    fireEvent.click(within(card('New')).getByRole('button', { name: 'Revoke invite' }))
    mocks.revokeWorkspaceScopedInvite.mockResolvedValueOnce(undefined)
    fireEvent.click(within(card('New')).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.queryByText('New')).not.toBeInTheDocument()
  })

  it('clears pending ensure timers on unmount and covers scope switch semantics', async () => {
    vi.useFakeTimers()
    const { view } = await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [],
    })
    const top = topCard()
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    view.unmount()
    await act(async () => {
      vi.advanceTimersByTime(300)
    })
    expect(mocks.ensureWorkspaceInviteForPermissions).not.toHaveBeenCalled()
  })

  it('rejects default invites without codes from cache and server payloads', async () => {
    const cache = {
      'default:ws-1': { items: [{ kind: 'default', code: '' }] },
      'scoped:ws-1': {
        items: [scopedInvite({ id: 'cached-only', code: 'c1', label: 'Cached only' })],
      },
    }
    await renderInvites({
      cache,
      defaultRaw: { kind: 'default', code: 123 },
      rows: [],
    })
    expect(screen.getByText('Default invite link is unavailable right now.')).toBeInTheDocument()
    expect(screen.queryByText('Cached only')).not.toBeInTheDocument()
  })

  it('cancels pending ensure timers on focus and toggles editing from cards', async () => {
    vi.useFakeTimers()
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [
        scopedInvite({
          id: 'other',
          code: 'o',
          label: 'Other',
          scope: 'write',
          keychainScope: false,
        }),
      ],
    })
    const top = topCard()
    fireEvent.click(within(top).getByRole('button', { name: 'Admin' }))
    expect(screen.getByText('Preparing…')).toBeInTheDocument()
    fireEvent.click(within(card('Other')).getByRole('button', { name: 'Manage' }))
    await act(async () => {
      vi.advanceTimersByTime(300)
    })
    expect(mocks.ensureWorkspaceInviteForPermissions).not.toHaveBeenCalled()

    fireEvent.click(within(card('Other')).getByRole('button', { name: 'Close' }))
    expect(within(card('Other')).getByRole('button', { name: 'Manage' })).toBeInTheDocument()

    fireEvent.click(within(activeCard()).getByRole('button', { name: 'Manage' }))
    expect(within(activeCard()).getByRole('button', { name: 'Close' })).toBeInTheDocument()
    fireEvent.click(within(activeCard()).getByRole('button', { name: 'Close' }))
    expect(within(activeCard()).getByRole('button', { name: 'Manage' })).toBeInTheDocument()

    const defaultCard = card('Default invite')
    fireEvent.click(within(defaultCard).getByRole('button', { name: 'Manage' }))
    fireEvent.click(within(card('Default invite')).getByRole('button', { name: 'Close' }))
    expect(within(card('Default invite')).getByRole('button', { name: 'Manage' })).toBeInTheDocument()
  })

  it('keeps local default mutations over a stale initial load', async () => {
    vi.useFakeTimers()
    const defaultPending = deferred<unknown>()
    const rowsPending = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockReturnValueOnce(defaultPending.promise)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsPending.promise)
    await renderInvites({ pending: true })
    const top = topCard()
    mocks.ensureWorkspaceInviteForPermissions.mockResolvedValueOnce({
      reused: false,
      invite: defaultInvite({ code: 'local-code', scope: 'write', keychainScope: false }),
    })
    fireEvent.click(within(top).getByRole('button', { name: 'Write' }))
    await act(async () => {
      vi.advanceTimersByTime(220)
      await Promise.resolve()
    })
    await flush()
    await act(async () => {
      defaultPending.resolve(
        defaultInvite({ code: 'remote-code', scope: 'admin', keychainScope: false }),
      )
      rowsPending.resolve([])
      await Promise.all([defaultPending.promise, rowsPending.promise])
    })
    await flush()
    expect(within(activeCard()).getByText('Write')).toBeInTheDocument()
    expect(within(activeCard()).queryByText('Admin')).not.toBeInTheDocument()
    const defaultWrites = mocks.writeCache.mock.calls.filter((call) => call[0] === 'default:ws-1')
    expect(defaultWrites.at(-1)?.[1][0].code).toBe('local-code')
  })

  it('handles invalid validity update payloads and non-edited active links', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    await renderInvites({
      defaultRaw: defaultInvite({ code: 'def', scope: 'read', keychainScope: false }),
      rows: [
        scopedInvite({
          id: 'inv-a',
          code: 'ca',
          label: 'Alpha',
          scope: 'write',
          keychainScope: false,
        }),
      ],
    })
    fireEvent.click(within(card('Default invite')).getByRole('button', { name: 'Manage' }))
    mocks.updateWorkspaceDefaultInvite.mockResolvedValueOnce(null)
    fireEvent.click(within(activeCard()).getByRole('button', { name: '7 days' }))
    await flush()
    const dateInput = manageCard().querySelector('input[type="datetime-local"]') as HTMLInputElement
    const editValue = dateInput.value
    expect(editValue).not.toBe('')

    fireEvent.click(within(topCard()).getByRole('button', { name: 'Write' }))
    expect(within(activeCard()).getByText('Alpha')).toBeInTheDocument()
    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(null)
    fireEvent.click(within(activeCard()).getByRole('button', { name: '30 days' }))
    await flush()
    expect(
      (manageCard().querySelector('input[type="datetime-local"]') as HTMLInputElement).value,
    ).toBe(editValue)
  })

  it('omits unchanged expired default expiry and handles invalid scoped save responses', async () => {
    vi.useFakeTimers()
    const oldExpiry = '2026-01-01T00:00:00.000Z'
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    await renderInvites({
      defaultRaw: defaultInvite({
        code: 'def',
        scope: 'read',
        keychainScope: false,
        expiresAt: oldExpiry,
        expired: true,
      }),
      rows: [
        scopedInvite({
          id: 'inv-x',
          code: 'cx',
          label: 'Target',
          scope: 'write',
          keychainScope: false,
        }),
      ],
    })
    fireEvent.click(within(card('Default invite')).getByRole('button', { name: 'Manage' }))
    mocks.updateWorkspaceDefaultInvite.mockResolvedValueOnce(
      defaultInvite({ code: 'def', expiresAt: oldExpiry, expired: true }),
    )
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(mocks.updateWorkspaceDefaultInvite).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', scope: 'read', keychainScope: false },
    })

    fireEvent.click(within(card('Target')).getByRole('button', { name: 'Manage' }))
    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(null)
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    expect(within(card('Target')).getByRole('button', { name: 'Manage' })).toBeInTheDocument()
  })

  it('closes the invite sidebar from the header and footer controls', async () => {
    await renderInvites({ defaultRaw: null, rows: [] })
    mocks.api.close.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })

  it('clears the active link when a refreshed list drops the selected scoped invite', async () => {
    const cached = scopedInvite({
      id: 'cached-scoped',
      code: 'cs',
      label: 'Cached card',
      scope: 'write',
      keychainScope: false,
    })
    const rowsDeferred = deferred<unknown[]>()
    mocks.getWorkspaceInvite.mockResolvedValueOnce(null)
    mocks.listWorkspaceScopedInvites.mockReturnValueOnce(rowsDeferred.promise)
    await renderInvites({
      pending: true,
      cache: {
        'default:ws-1': { items: [] },
        'scoped:ws-1': { items: [cached] },
      },
    })
    fireEvent.click(within(card('Cached card')).getByRole('button', { name: 'Manage' }))
    expect(within(activeCard()).getByText('Cached card')).toBeInTheDocument()
    await act(async () => {
      rowsDeferred.resolve([])
      await rowsDeferred.promise
    })
    await flush()
    expect(screen.queryByText('Active invite link')).not.toBeInTheDocument()
    expect(screen.getByText('Default invite link is unavailable right now.')).toBeInTheDocument()
  })
})
