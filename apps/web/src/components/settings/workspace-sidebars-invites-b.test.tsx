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

const invokeChange = (element: Element, value: string) => {
  const props = reactProps(element)
  if (!props?.onChange) throw new Error('missing onChange')
  act(() => {
    props.onChange({ target: { value } })
  })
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

const configureManageScopeAndKeychain = () => {
  const manage = manageCard()
  fireEvent.click(within(manage).getByRole('button', { name: 'Admin' }))
  fireEvent.click(within(manage).getByRole('checkbox'))
}

describe('ScopedInvitesSidebar', () => {
  it('copies links with clipboard success, failure, and timeout reset', async () => {
    vi.useFakeTimers()
    await renderInvites({
      defaultRaw: defaultInvite({ code: 'def' }),
      rows: [scopedInvite({ id: 'inv-a', code: 'code-a', label: 'Alpha link' })],
    })
    const defaultCard = card('Default invite')
    const copyDefault = within(defaultCard).getByTitle('Copy invite link')
    fireEvent.click(copyDefault)
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/workspace/ws-1/def`,
    )
    expect(within(defaultCard).getByText('Copied')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(within(defaultCard).getByText('Copy')).toBeInTheDocument()

    const scopedCard = card('Alpha link')
    const copyScoped = within(scopedCard).getByTitle('Copy invite link')
    fireEvent.click(copyDefault)
    await flush()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    fireEvent.click(copyScoped)
    await flush()
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(within(copyScoped).getByText('Copied')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(within(copyScoped).getByText('Copy')).toBeInTheDocument()

    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(copyScoped)
    await flush()
    expect(within(copyScoped).getByText('Copy')).toBeInTheDocument()
  })

  it('updates validity through presets for default and scoped links with errors and saving guards', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    await renderInvites({
      defaultRaw: defaultInvite({ code: 'def', expiresAt: null }),
      rows: [scopedInvite({ id: 'inv-a', code: 'ca', label: 'Alpha link', expiresAt: null })],
    })
    fireEvent.click(within(card('Default invite')).getByRole('button', { name: 'Manage' }))
    const updatedDefault = defaultInvite({
      code: 'def',
      expiresAt: new Date('2026-01-22T12:00:00.000Z').toISOString(),
    })
    mocks.updateWorkspaceDefaultInvite.mockResolvedValueOnce(updatedDefault)
    const activeBefore = activeCard()
    fireEvent.click(within(activeBefore).getByRole('button', { name: '7 days' }))
    expect(mocks.updateWorkspaceDefaultInvite).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-1',
        expiresAt: new Date('2026-01-22T12:00:00.000Z').toISOString(),
      },
    })
    await flush()
    expect((within(manageCard()).getByRole('button', { name: '7 days' }) as HTMLElement).className).toContain('bg-[#6366F1]/15')
    const dateInput = manageCard().querySelector('input[type="datetime-local"]') as HTMLInputElement
    expect(dateInput.value).not.toBe('')

    mocks.updateWorkspaceDefaultInvite.mockResolvedValueOnce(
      defaultInvite({ code: 'def', expiresAt: null }),
    )
    fireEvent.click(within(activeCard()).getByRole('button', { name: 'Forever' }))
    await flush()
    expect(mocks.updateWorkspaceDefaultInvite).toHaveBeenLastCalledWith({
      data: { workspaceId: 'ws-1', expiresAt: null },
    })

    fireEvent.click(within(activeCard()).getByRole('button', { name: 'Forever' }))
    await flush()
    fireEvent.click(within(card('Alpha link')).getByRole('button', { name: 'Manage' }))
    const scopedUpdated = scopedInvite({
      id: 'inv-a',
      code: 'ca',
      label: 'Alpha link',
      expiresAt: new Date('2026-02-14T12:00:00.000Z').toISOString(),
    })
    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(scopedUpdated)
    fireEvent.click(within(activeCard()).getByRole('button', { name: '30 days' }))
    expect(mocks.updateWorkspaceScopedInvite).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-1',
        id: 'inv-a',
        expiresAt: new Date('2026-02-14T12:00:00.000Z').toISOString(),
      },
    })
    await flush()

    const pending = deferred<unknown>()
    mocks.updateWorkspaceScopedInvite.mockReturnValueOnce(pending.promise)
    const presetButton = within(activeCard()).getByRole('button', { name: '90 days' })
    fireEvent.click(presetButton)
    expect(mocks.updateWorkspaceScopedInvite).toHaveBeenCalledTimes(2)
    invokeDisabledClick(presetButton)
    expect(mocks.updateWorkspaceScopedInvite).toHaveBeenCalledTimes(2)
    await act(async () => {
      pending.resolve(null)
      await pending.promise
    })
    await flush()

    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(null)
    fireEvent.click(within(activeCard()).getByRole('button', { name: 'Forever' }))
    await flush()

    mocks.updateWorkspaceScopedInvite.mockRejectedValueOnce(new Error('save failed'))
    fireEvent.click(within(activeCard()).getByRole('button', { name: '7 days' }))
    await flush()
    expect(screen.getByText('save failed')).toBeInTheDocument()

    mocks.updateWorkspaceScopedInvite.mockRejectedValueOnce('raw')
    fireEvent.click(within(activeCard()).getByRole('button', { name: '7 days' }))
    await flush()
    expect(screen.getByText('Could not update invite validity')).toBeInTheDocument()
  })

  it('marks active validity presets across expiry windows and invalid dates', async () => {
    vi.useFakeTimers()
    const now = new Date('2026-01-15T12:00:00.000Z')
    vi.setSystemTime(now)
    const daysFromNow = (days: number) =>
      new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
    await renderInvites({
      defaultRaw: defaultInvite({ code: 'def', expiresAt: null }),
      rows: [
        scopedInvite({ id: 'd7', code: 'd7', label: 'Seven', scope: 'read', keychainScope: false, expiresAt: daysFromNow(5) }),
        scopedInvite({ id: 'd30', code: 'd30', label: 'Thirty', scope: 'read', keychainScope: false, expiresAt: daysFromNow(20) }),
        scopedInvite({ id: 'd90', code: 'd90', label: 'Ninety', scope: 'read', keychainScope: false, expiresAt: daysFromNow(60) }),
        scopedInvite({ id: 'far', code: 'far', label: 'Far', scope: 'read', keychainScope: false, expiresAt: daysFromNow(100) }),
        scopedInvite({ id: 'bad', code: 'bad', label: 'Invalid date', scope: 'read', keychainScope: false, expiresAt: 'not-a-date' }),
        scopedInvite({ id: 'past', code: 'past', label: 'Past', scope: 'read', keychainScope: false, expiresAt: daysFromNow(-2) }),
        scopedInvite({ id: 'expired', code: 'expired', label: 'Expired future', scope: 'read', keychainScope: false, expiresAt: daysFromNow(5), expired: true }),
      ],
    })

    const checkActive = (label: string, activePreset: string | null) => {
      fireEvent.click(within(card(label)).getByRole('button', { name: 'Manage' }))
      const active = activeCard()
      for (const name of ['Forever', '7 days', '30 days', '90 days']) {
        const button = within(active).getByRole('button', { name })
        const highlighted = button.className.includes('bg-[#6366F1]/15')
        expect(highlighted).toBe(name === activePreset)
      }
    }

    checkActive('Seven', '7 days')
    checkActive('Thirty', '30 days')
    checkActive('Ninety', '90 days')
    checkActive('Far', null)
    checkActive('Invalid date', null)
    checkActive('Past', null)
    checkActive('Expired future', null)
  })

  it('manages default invite editing, validity input handling, and save flows', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    await renderInvites({
      defaultRaw: defaultInvite({ code: 'def', scope: 'read', keychainScope: false, expiresAt: null }),
      rows: [],
    })
    const defaultCard = card('Default invite')
    fireEvent.click(within(defaultCard).getByRole('button', { name: 'Manage' }))
    expect(within(defaultCard).getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(manageCard().querySelector('label')).not.toBeNull()
    expect(screen.queryByText('Label (optional)')).not.toBeInTheDocument()

    fireEvent.click(within(manageCard()).getByRole('button', { name: '7 days' }))
    const dateInput = manageCard().querySelector('input[type="datetime-local"]') as HTMLInputElement
    expect(dateInput.value).not.toBe('')
    expect(screen.getByText(/^Expires /)).toBeInTheDocument()
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Forever' }))
    expect(dateInput.value).toBe('')
    expect(screen.getAllByText('Never expires').length).toBeGreaterThan(0)

    fireEvent.change(dateInput, { target: { value: '2026-02-01T10:30' } })
    expect(dateInput.value).toBe('2026-02-01T10:30')
    invokeChange(dateInput, '')
    expect(dateInput.value).toBe('')
    invokeChange(dateInput, 'not-a-date')
    expect(dateInput.value).toBe('')

    configureManageScopeAndKeychain()
    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValueOnce(false)
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByText('Unlock your vault to save keychain-access permissions.')).toBeInTheDocument()

    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Unlock your vault to save keychain-access permissions.')).not.toBeInTheDocument()

    fireEvent.click(within(defaultCard).getByRole('button', { name: 'Manage' }))
    configureManageScopeAndKeychain()
    const pending = deferred<unknown>()
    mocks.updateWorkspaceDefaultInvite.mockReturnValueOnce(pending.promise)
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    invokeDisabledClick(screen.getByRole('button', { name: 'Saving…' }))
    expect(mocks.updateWorkspaceDefaultInvite).toHaveBeenCalledTimes(1)
    await act(async () => {
      pending.resolve(
        defaultInvite({ code: 'def', scope: 'admin', keychainScope: true, expiresAt: null }),
      )
      await pending.promise
    })
    await flush()
    expect(mocks.updateWorkspaceDefaultInvite).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-1',
        scope: 'admin',
        keychainScope: true,
        expiresAt: null,
      },
    })
    expect(screen.queryByRole('button', { name: 'Saving…' })).not.toBeInTheDocument()
    expect(within(activeCard()).getByText('Admin')).toBeInTheDocument()

    fireEvent.click(within(defaultCard).getByRole('button', { name: 'Manage' }))
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Write' }))
    mocks.updateWorkspaceDefaultInvite.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByText('denied')).toBeInTheDocument()

    mocks.updateWorkspaceDefaultInvite.mockRejectedValueOnce('raw')
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByText('Could not update invite link')).toBeInTheDocument()

    mocks.updateWorkspaceDefaultInvite.mockResolvedValueOnce(null)
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.queryByRole('button', { name: 'Saving…' })).not.toBeInTheDocument()
  })

  it('manages scoped invite editing, labels, expiry omission, and inactive drafts', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    const oldExpiry = '2026-01-01T00:00:00.000Z'
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [
        scopedInvite({
          id: 'inv-scoped',
          code: 'sc',
          label: 'Original',
          scope: 'write',
          keychainScope: false,
          expiresAt: oldExpiry,
          expired: true,
        }),
      ],
    })
    const scopedCard = card('Original')
    fireEvent.click(within(scopedCard).getByRole('button', { name: 'Manage' }))
    expect(within(scopedCard).getByText('Label (optional)')).toBeInTheDocument()
    const labelInput = manageCard().querySelector('input[placeholder="Contractor, design review…"]') as HTMLInputElement
    expect(labelInput.value).toBe('Original')

    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce({
      kind: 'scoped',
      id: 'inv-scoped',
      code: 'sc',
      label: 'Original',
      scope: 'write',
      keychainScope: false,
      expiresAt: oldExpiry,
      expired: true,
      createdAt: '2025-01-01T00:00:00.000Z',
      createdByYou: true,
      uses: [],
    })
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(mocks.updateWorkspaceScopedInvite).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-1',
        id: 'inv-scoped',
        scope: 'write',
        keychainScope: false,
        label: 'Original',
      },
    })

    fireEvent.click(within(card('Original')).getByRole('button', { name: 'Manage' }))
    const labelInput2 = manageCard().querySelector('input[placeholder="Contractor, design review…"]') as HTMLInputElement
    fireEvent.change(labelInput2, { target: { value: '   ' } })
    fireEvent.click(within(topCard()).getByRole('button', { name: 'Read' }))
    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(
      scopedInvite({
        id: 'inv-scoped',
        code: 'sc',
        label: null,
        scope: 'write',
        keychainScope: false,
        expiresAt: null,
      }),
    )
    fireEvent.click(within(manageCard()).getByRole('button', { name: '7 days' }))
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(mocks.updateWorkspaceScopedInvite).toHaveBeenLastCalledWith({
      data: {
        workspaceId: 'ws-1',
        id: 'inv-scoped',
        scope: 'write',
        keychainScope: false,
        label: null,
        expiresAt: new Date('2026-01-22T12:00:00.000Z').toISOString(),
      },
    })
    expect(within(activeCard()).getByText('Default invite link')).toBeInTheDocument()

    fireEvent.click(within(card('Invite link')).getByRole('button', { name: 'Manage' }))
    const labelInput3 = manageCard().querySelector('input[placeholder="Contractor, design review…"]') as HTMLInputElement
    const longLabel = 'x'.repeat(100)
    fireEvent.change(labelInput3, { target: { value: longLabel } })
    fireEvent.click(within(manageCard()).getByRole('checkbox'))
    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValueOnce(true)
    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(
      scopedInvite({
        id: 'inv-scoped',
        code: 'sc',
        label: 'x'.repeat(80),
        scope: 'write',
        keychainScope: true,
        expiresAt: null,
      }),
    )
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(mocks.updateWorkspaceScopedInvite).toHaveBeenLastCalledWith({
      data: {
        workspaceId: 'ws-1',
        id: 'inv-scoped',
        scope: 'write',
        keychainScope: true,
        label: 'x'.repeat(80),
        expiresAt: null,
      },
    })
  })

  it('covers scoped edit keychain false preparation and active key equal branches', async () => {
    await renderInvites({
      defaultRaw: defaultInvite({ scope: 'read', keychainScope: false }),
      rows: [
        scopedInvite({
          id: 'inv-2',
          code: 'c2',
          label: 'Second',
          scope: 'write',
          keychainScope: false,
          expiresAt: null,
        }),
      ],
    })
    fireEvent.click(within(card('Second')).getByRole('button', { name: 'Manage' }))
    fireEvent.click(within(manageCard()).getByRole('checkbox'))
    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValueOnce(false)
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByText('Unlock your vault to save keychain-access permissions.')).toBeInTheDocument()
    expect(mocks.updateWorkspaceScopedInvite).not.toHaveBeenCalled()

    mocks.updateWorkspaceScopedInvite.mockResolvedValueOnce(
      scopedInvite({ id: 'inv-2', code: 'c2', label: 'Second', scope: 'write', keychainScope: true }),
    )
    fireEvent.click(within(manageCard()).getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(within(activeCard()).getByText('Second')).toBeInTheDocument()
    expect(within(topCard()).getByText(/Also decrypts and views items secured by the workspace key\./)).toBeInTheDocument()
  })
})
