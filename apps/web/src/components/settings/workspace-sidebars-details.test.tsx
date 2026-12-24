import { act, fireEvent, render, screen } from '@testing-library/react'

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

import { AddCollaboratorSidebar, EditCollaboratorSidebar, WorkspaceDetailsSidebar } from './WorkspaceSidebars'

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
