// @vitest-environment jsdom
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

import {
  AddCollaboratorSidebar,
  EditCollaboratorSidebar,
  ScopedInvitesSidebar,
  WorkspaceDetailsSidebar,
} from './WorkspaceSidebars'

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

const renderDetails = (props: {
  open?: boolean
  workspace?: any
  onClose?: () => void
  onSaved?: (notice: string) => void
} = {}) => {
  const onClose = props.onClose ?? vi.fn()
  const onSaved = props.onSaved ?? vi.fn()
  render(
    <WorkspaceDetailsSidebar
      open={props.open ?? true}
      workspace={props.workspace ?? workspace()}
      onClose={onClose}
      onSaved={onSaved}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { panel, view, onClose, onSaved }
}

const renderAdd = (overrides: {
  open?: boolean
  workspaceId?: string
  onClose?: () => void
  onAdded?: (notice: string) => void
} = {}) => {
  const onClose = overrides.onClose ?? vi.fn()
  const onAdded = overrides.onAdded ?? vi.fn()
  render(
    <AddCollaboratorSidebar
      open={overrides.open ?? true}
      workspaceId={overrides.workspaceId ?? 'ws-1'}
      onClose={onClose}
      onAdded={onAdded}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { panel, view, onClose, onAdded }
}

const renderEdit = (overrides: {
  open?: boolean
  workspaceId?: string
  member?: any
  onClose?: () => void
  onUpdated?: (notice: string) => void
} = {}) => {
  const onClose = overrides.onClose ?? vi.fn()
  const onUpdated = overrides.onUpdated ?? vi.fn()
  render(
    <EditCollaboratorSidebar
      open={overrides.open ?? true}
      workspaceId={overrides.workspaceId ?? 'ws-1'}
      member={'member' in overrides ? overrides.member : member()}
      onClose={onClose}
      onUpdated={onUpdated}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { panel, view, onClose, onUpdated }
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

describe('WorkspaceDetailsSidebar', () => {
  it('configures the panel, validates edits, saves, and reports errors', async () => {
    const onClose = vi.fn()
    const onSaved = vi.fn()
    const { panel } = renderDetails({
      workspace: workspace({ name: 'Alpha', description: 'Desc' }),
      onClose,
      onSaved,
    })
    expect(panel).toMatchObject({
      key: 'workspace-details-ws-1',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 70,
    })
    act(() => panel.onClose())
    expect(onClose).toHaveBeenCalledTimes(1)

    expect(screen.getByText('Edit workspace')).toBeInTheDocument()
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0)
    expect(screen.getByText('4/500')).toBeInTheDocument()
    const nameInput = screen.getByPlaceholderText('Workspace name') as HTMLInputElement
    const descriptionInput = screen.getByPlaceholderText(
      'Describe the team, project, or shared work.',
    ) as HTMLTextAreaElement
    const saveButton = screen.getByRole('button', { name: 'Save changes' })
    expect(saveButton).toBeDisabled()

    const form = document.querySelector('form')!
    fireEvent.submit(form)
    expect(mocks.updateWorkspace).not.toHaveBeenCalled()

    fireEvent.change(nameInput, { target: { value: '   ' } })
    fireEvent.submit(form)
    expect(mocks.updateWorkspace).not.toHaveBeenCalled()

    fireEvent.change(nameInput, { target: { value: '  Gamma  ' } })
    fireEvent.change(descriptionInput, { target: { value: '  New description  ' } })
    expect(saveButton).toBeEnabled()
    expect(screen.getByText('19/500')).toBeInTheDocument()

    const pending = deferred<void>()
    mocks.updateWorkspace.mockReturnValueOnce(pending.promise)
    fireEvent.click(saveButton)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    fireEvent.submit(form)
    expect(mocks.updateWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.updateWorkspace).toHaveBeenCalledWith({
      data: { id: 'ws-1', name: 'Gamma', description: 'New description' },
    })

    await act(async () => {
      pending.resolve()
      await pending.promise
    })
    await flush()
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith('Workspace details updated.')
    expect(mocks.api.close).toHaveBeenCalledTimes(1)

    mocks.updateWorkspace.mockRejectedValueOnce(new Error('update failed'))
    fireEvent.change(nameInput, { target: { value: 'Delta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByText('update failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()

    mocks.updateWorkspace.mockRejectedValueOnce('boom')
    fireEvent.change(nameInput, { target: { value: 'Epsilon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await flush()
    expect(screen.getByText('Could not update the workspace')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalled()
  })
})

describe('AddCollaboratorSidebar', () => {
  it('configures the panel, searches, selects users, and adds collaborators', async () => {
    const { panel } = renderAdd()
    expect(panel).toMatchObject({
      key: 'workspace-add-collaborator-ws-1',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 56,
    })
    const addButton = screen.getByRole('button', { name: 'Add collaborator' })
    expect(addButton).toBeDisabled()
    const input = screen.getByPlaceholderText('Search name or @username') as HTMLInputElement
    const form = document.querySelector('form')!
    fireEvent.submit(form)
    expect(mocks.addWorkspaceMember).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('select-username'))
    expect(input.value).toBe('@alice')
    fireEvent.click(screen.getByTestId('select-id'))
    expect(input.value).toBe('user-8')

    fireEvent.change(input, { target: { value: '  bob@example.com  ' } })
    expect(addButton).toBeEnabled()
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement
    fireEvent.click(checkbox)
    expect(checkbox.checked).toBe(true)
    fireEvent.click(checkbox)
    expect(checkbox.checked).toBe(false)

    const pending = deferred<void>()
    mocks.addWorkspaceMember.mockReturnValueOnce(pending.promise)
    fireEvent.click(addButton)
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled()
    expect(input).toBeDisabled()
    fireEvent.submit(form)
    expect(mocks.addWorkspaceMember).toHaveBeenCalledTimes(1)
    expect(mocks.addWorkspaceMember).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', identifier: 'bob@example.com', keychainScope: false },
    })

    await act(async () => {
      pending.resolve()
      await pending.promise
    })
    await flush()
    expect(mocks.vault.ensureWorkspaceKey).not.toHaveBeenCalled()
    expect(mocks.api.close).toHaveBeenCalled()

    mocks.addWorkspaceMember.mockRejectedValueOnce('bad')
    fireEvent.change(input, { target: { value: 'err@example.com' } })
    fireEvent.submit(form)
    await flush()
    expect(screen.getByText('Could not add that collaborator')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'err2@example.com' } })
    expect(screen.queryByText('Could not add that collaborator')).not.toBeInTheDocument()

    mocks.addWorkspaceMember.mockRejectedValueOnce(new Error('already a member'))
    fireEvent.submit(form)
    await flush()
    expect(screen.getByText('already a member')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('select-username'))
    expect(screen.queryByText('already a member')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalled()
  })

  it('handles keychain preparation outcomes and ensure failures', async () => {
    const onAdded = vi.fn()
    renderAdd({ onAdded })
    const input = screen.getByPlaceholderText('Search name or @username') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'alice@example.com' } })
    fireEvent.click(screen.getByRole('checkbox'))
    mocks.addWorkspaceMember.mockResolvedValue(undefined)

    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: 'Add collaborator' }))
    await flush()
    expect(mocks.vault.prepareWorkspaceKeyForAction).toHaveBeenCalledWith(
      'ws-1',
      'Unlock your vault to add a collaborator with keychain access',
    )
    expect(mocks.addWorkspaceMember).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Add collaborator' })).toBeEnabled()

    mocks.vault.ensureWorkspaceKey.mockRejectedValueOnce(new Error('key fail'))
    fireEvent.click(screen.getByRole('button', { name: 'Add collaborator' }))
    await flush()
    expect(mocks.addWorkspaceMember).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', identifier: 'alice@example.com', keychainScope: true },
    })
    expect(mocks.vault.ensureWorkspaceKey).toHaveBeenCalledWith('ws-1', { force: true })
    expect(onAdded).toHaveBeenCalledWith('Collaborator added.')
    expect(mocks.api.close).toHaveBeenCalled()

    mocks.api.close.mockClear()
    mocks.vault.prepareWorkspaceKeyForAction.mockRejectedValueOnce(new Error('prep failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Add collaborator' }))
    await flush()
    expect(screen.getByText('prep failed')).toBeInTheDocument()
  })
})

describe('EditCollaboratorSidebar', () => {
  it('renders null for no member and edits collaborator permissions', async () => {
    renderEdit({ member: null })
    expect(mocks.panelConfig).toMatchObject({
      key: 'workspace-edit-collaborator-ws-1-none',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 64,
    })
    expect(screen.queryByText('Edit collaborator')).not.toBeInTheDocument()

    vi.clearAllMocks()
    mocks.panelConfig = null
    const onUpdated = vi.fn()
    const { panel } = renderEdit({
      member: member({ username: '', name: 'Bob' }),
      onUpdated,
    })
    expect(mocks.api.close).not.toHaveBeenCalled()
    expect(panel.render).toBeTypeOf('function')
    expect(screen.getAllByText('Bob').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText(/^@/)).not.toBeInTheDocument()

    const saveButton = screen.getByRole('button', { name: 'Save permissions' })
    expect(saveButton).toBeDisabled()
    invokeDisabledClick(saveButton)
    expect(mocks.updateWorkspaceMember).not.toHaveBeenCalled()

    const pending = deferred<void>()
    mocks.updateWorkspaceMember.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Write' }))
    expect(saveButton).toBeEnabled()
    fireEvent.click(saveButton)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    invokeDisabledClick(screen.getByRole('button', { name: 'Saving…' }))
    expect(mocks.updateWorkspaceMember).toHaveBeenCalledTimes(1)
    expect(mocks.updateWorkspaceMember).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', userId: 'user-1', scope: 'write', keychainScope: false },
    })
    await act(async () => {
      pending.resolve()
      await pending.promise
    })
    await flush()
    expect(mocks.vault.ensureWorkspaceKey).not.toHaveBeenCalled()
    expect(onUpdated).toHaveBeenCalledWith('Collaborator permissions updated.')
    expect(mocks.api.close).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Admin' }))
    mocks.updateWorkspaceMember.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await flush()
    expect(screen.getByText('denied')).toBeInTheDocument()

    mocks.updateWorkspaceMember.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await flush()
    expect(screen.getByText('Could not update collaborator permissions')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalled()
  })

  it('handles keychain grant and revoke vault flows', async () => {
    renderEdit({ member: member({ username: 'alice', keychainScope: false }) })
    expect(screen.getByText('@alice · Alice Member')).toBeInTheDocument()

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement
    fireEvent.click(checkbox)
    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await flush()
    expect(mocks.vault.prepareWorkspaceKeyForAction).toHaveBeenCalledWith(
      'ws-1',
      'Unlock your vault to grant keychain access',
    )
    expect(mocks.updateWorkspaceMember).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Save permissions' })).toBeEnabled()

    mocks.updateWorkspaceMember.mockResolvedValue(undefined)
    mocks.vault.ensureWorkspaceKey.mockRejectedValueOnce(new Error('ensure failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await flush()
    expect(mocks.vault.ensureWorkspaceKey).toHaveBeenCalledWith('ws-1', { force: true })
    expect(mocks.api.close).toHaveBeenCalled()
  })

  it('handles keychain revoke unlock flows', async () => {
    vi.clearAllMocks()
    mocks.panelConfig = null
    mocks.vault.prepareWorkspaceKeyForAction.mockReset()
    mocks.vault.prepareWorkspaceKeyForAction.mockResolvedValue(true)
    mocks.vault.unlockVaultForAction.mockReset()
    mocks.vault.ensureWorkspaceKey.mockReset()
    mocks.vault.ensureWorkspaceKey.mockResolvedValue(undefined)
    mocks.updateWorkspaceMember.mockReset()
    mocks.updateWorkspaceMember.mockResolvedValue(undefined)
    renderEdit({ member: member({ username: 'alice', keychainScope: true }) })
    const checked = screen.getByRole('checkbox') as HTMLInputElement
    expect(checked.checked).toBe(true)
    fireEvent.click(checked)
    mocks.vault.unlockVaultForAction.mockResolvedValueOnce(false)
    mocks.vault.unlockVaultForAction.mockResolvedValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await flush()
    expect(mocks.vault.unlockVaultForAction).toHaveBeenCalledWith(
      'Unlock your vault to rotate the workspace key',
    )
    expect(mocks.updateWorkspaceMember).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await flush()
    expect(mocks.updateWorkspaceMember).toHaveBeenCalledWith({
      data: { workspaceId: 'ws-1', userId: 'user-1', scope: 'read', keychainScope: false },
    })
    expect(mocks.vault.ensureWorkspaceKey).toHaveBeenCalledWith('ws-1', { force: true })
  })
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

const configureManageScopeAndKeychain = () => {
  const manage = manageCard()
  fireEvent.click(within(manage).getByRole('button', { name: 'Admin' }))
  fireEvent.click(within(manage).getByRole('checkbox'))
}
