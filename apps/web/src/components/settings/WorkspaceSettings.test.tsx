// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Workspace, WorkspaceMemberView } from '../../server/workspaces'

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn(),
  setActive: vi.fn(),
  ensureWorkspaceKey: vi.fn(),
  unlockVaultForAction: vi.fn(),
  purgeLocalWorkspaceData: vi.fn(),
  deleteWorkspace: vi.fn(),
  leaveWorkspace: vi.fn(),
  listWorkspaceMembers: vi.fn(),
  removeWorkspaceMember: vi.fn(),
  writeText: vi.fn(),
  wsState: { active: null as Workspace | null },
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: ({ displayName }: { displayName: string }) => <span>{displayName}</span>,
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({ active: mocks.wsState.active, setActive: mocks.setActive }),
}))

vi.mock('../vault/VaultSession', () => ({
  useVaultSession: () => ({
    ensureWorkspaceKey: mocks.ensureWorkspaceKey,
    unlockVaultForAction: mocks.unlockVaultForAction,
  }),
}))

vi.mock('../../lib/offline/store', () => ({
  purgeLocalWorkspaceData: mocks.purgeLocalWorkspaceData,
}))

vi.mock('../../server/workspaces', () => ({
  deleteWorkspace: mocks.deleteWorkspace,
  leaveWorkspace: mocks.leaveWorkspace,
  listWorkspaceMembers: mocks.listWorkspaceMembers,
  removeWorkspaceMember: mocks.removeWorkspaceMember,
}))

vi.mock('./WorkspaceSidebars', () => ({
  WorkspaceDetailsSidebar: ({
    open,
    onClose,
    onSaved,
  }: {
    open: boolean
    onClose: () => void
    onSaved: (notice: string) => void
  }) =>
    open ? (
      <div>
        <span>details-sidebar</span>
        <button type="button" onClick={onClose}>
          close-details
        </button>
        <button type="button" onClick={() => onSaved('Details saved')}>
          save-details
        </button>
      </div>
    ) : null,
  AddCollaboratorSidebar: ({
    open,
    onClose,
    onAdded,
  }: {
    open: boolean
    onClose: () => void
    onAdded: (notice: string) => void
  }) =>
    open ? (
      <div>
        <button type="button" onClick={onClose}>
          close-add
        </button>
        <button type="button" onClick={() => onAdded('Collaborator added')}>
          added
        </button>
      </div>
    ) : null,
  EditCollaboratorSidebar: ({
    open,
    member,
    onClose,
    onUpdated,
  }: {
    open: boolean
    member: WorkspaceMemberView | null
    onClose: () => void
    onUpdated: (notice: string) => void
  }) =>
    open ? (
      <div>
        <span>edit:{member?.userId}</span>
        <button type="button" onClick={onClose}>
          close-edit
        </button>
        <button type="button" onClick={() => onUpdated('Collaborator updated')}>
          updated
        </button>
      </div>
    ) : null,
  ScopedInvitesSidebar: ({
    open,
    onClose,
  }: {
    open: boolean
    onClose: () => void
  }) =>
    open ? (
      <div>
        <button type="button" onClick={onClose}>
          close-invites
        </button>
      </div>
    ) : null,
}))

import { WorkspaceSettings } from './WorkspaceSettings'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(times = 10) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: 'ws-1',
    name: 'Team Workspace',
    description: 'Shared work',
    isAgentic: false,
    isPersonal: false,
    role: 'owner',
    scope: 'admin',
    keychainScope: true,
    keyScheme: 'wdek_v1',
    ...overrides,
  }
}

function makeMember(overrides: Partial<WorkspaceMemberView> = {}): WorkspaceMemberView {
  return {
    userId: 'u-1',
    name: 'Alice',
    email: 'alice@example.com',
    username: 'alice',
    image: null,
    role: 'member',
    scope: 'write',
    keychainScope: false,
    isYou: false,
    ...overrides,
  }
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  mocks.wsState.active = makeWorkspace()
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.ensureWorkspaceKey.mockResolvedValue(undefined)
  mocks.unlockVaultForAction.mockResolvedValue(true)
  mocks.purgeLocalWorkspaceData.mockResolvedValue(undefined)
  mocks.deleteWorkspace.mockResolvedValue(undefined)
  mocks.leaveWorkspace.mockResolvedValue(undefined)
  mocks.listWorkspaceMembers.mockResolvedValue([
    makeMember({ userId: 'owner-1', name: 'Owner', role: 'owner', scope: 'admin', isYou: true }),
    makeMember(),
  ])
  mocks.removeWorkspaceMember.mockResolvedValue(undefined)
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  if (originalClipboard) {
    Object.defineProperty(navigator, 'clipboard', originalClipboard)
  } else {
    delete (navigator as unknown as Record<string, unknown>).clipboard
  }
})

describe('WorkspaceSettings', () => {
  it('renders the personal-space empty state when no workspace is active', () => {
    mocks.wsState.active = null
    render(<WorkspaceSettings />)
    expect(screen.getByText("You're using your personal space")).toBeInTheDocument()
    expect(screen.getByText(/Shared workspace settings/)).toBeInTheDocument()
  })

  it('renders details, copy behavior, edit sidebar, and personal owner layout', async () => {
    mocks.wsState.active = makeWorkspace({ description: '', isPersonal: true })
    const first = render(<WorkspaceSettings />)
    expect(screen.getByText('Personal')).toBeInTheDocument()
    expect(screen.getByText('No description added yet.')).toBeInTheDocument()
    expect(screen.queryByText('Delete workspace')).not.toBeInTheDocument()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /^Copy$/ }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('ws-1')
    expect(screen.getByRole('button', { name: /^Copied$/ })).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(screen.getByRole('button', { name: /^Copy$/ })).toBeInTheDocument()
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: /^Copy$/ }))
    await flush()
    expect(screen.getByRole('button', { name: /^Copy$/ })).toBeInTheDocument()
    first.unmount()

    mocks.wsState.active = makeWorkspace()
    render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Edit details/ }))
    expect(screen.getByText('details-sidebar')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'close-details' }))
    expect(screen.queryByText('details-sidebar')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Edit details/ }))
    fireEvent.click(screen.getByRole('button', { name: 'save-details' }))
    expect(screen.getByText('Details saved')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Edit details/ }))
    expect(screen.queryByText('Details saved')).not.toBeInTheDocument()
  })

  it('renders non-owner details and admin-managed collaborators', async () => {
    mocks.wsState.active = makeWorkspace({
      role: 'member',
      scope: 'admin',
      description: 'Hello',
    })
    render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('Hello')).toBeInTheDocument()
    expect(screen.getByText('Only the workspace owner can change these details.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit details/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add collaborator/ })).toBeInTheDocument()
  })

  it('loads collaborators, handles failures and refresh, and renders member variants', async () => {
    const pending = deferred<WorkspaceMemberView[]>()
    mocks.listWorkspaceMembers.mockReturnValueOnce(pending.promise)
    const view = render(<WorkspaceSettings />)
    expect(screen.getByText('Loading collaborators…')).toBeInTheDocument()
    await act(async () => {
      pending.resolve([
        makeMember({
          userId: 'owner-1',
          name: 'Owner',
          username: null,
          role: 'owner',
          scope: 'admin',
          keychainScope: false,
          isYou: true,
        }),
        makeMember({
          userId: 'member-1',
          name: 'Alice',
          keychainScope: true,
        }),
      ])
    })
    await flush()
    expect(screen.getAllByText('owner').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('write')).toBeInTheDocument()
    expect(screen.getByText('keychain')).toBeInTheDocument()
    expect(screen.getByText(/@alice · alice@example\.com/)).toBeInTheDocument()
    expect(screen.getByText('Owner (you)')).toBeInTheDocument()
    expect(mocks.ensureWorkspaceKey).toHaveBeenCalledWith('ws-1')
    expect(screen.getByText('2')).toBeInTheDocument()
    view.unmount()

    mocks.listWorkspaceMembers.mockRejectedValueOnce(new Error('Members failed'))
    const failed = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('Members failed')).toBeInTheDocument()
    expect(screen.getByText('No collaborators yet.')).toBeInTheDocument()
    failed.unmount()

    mocks.listWorkspaceMembers.mockRejectedValueOnce('bad')
    const failedString = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('Could not load collaborators')).toBeInTheDocument()
    failedString.unmount()

    mocks.listWorkspaceMembers.mockResolvedValueOnce(undefined)
    const malformed = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('No collaborators yet.')).toBeInTheDocument()
    malformed.unmount()

    mocks.listWorkspaceMembers.mockResolvedValueOnce([])
    mocks.ensureWorkspaceKey.mockRejectedValueOnce(new Error('key error'))
    const empty = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('No collaborators yet.')).toBeInTheDocument()
    expect(mocks.ensureWorkspaceKey).toHaveBeenCalledWith('ws-1')
    empty.unmount()

    const refreshPending = deferred<WorkspaceMemberView[]>()
    mocks.listWorkspaceMembers.mockResolvedValueOnce([makeMember()])
    const refreshView = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('1')).toBeInTheDocument()
    mocks.listWorkspaceMembers.mockReturnValueOnce(refreshPending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh collaborators' }))
    await flush(2)
    const refreshButton = screen.getByRole('button', { name: 'Refresh collaborators' })
    expect(refreshButton).toBeDisabled()
    expect(refreshButton.querySelector('.animate-spin')).not.toBeNull()
    await act(async () => {
      refreshPending.resolve([])
    })
    await flush()
    expect(refreshButton).toBeEnabled()
    expect(screen.getByText('No collaborators yet.')).toBeInTheDocument()
    refreshView.unmount()

    const cancelledPending = deferred<WorkspaceMemberView[]>()
    mocks.listWorkspaceMembers.mockReturnValueOnce(cancelledPending.promise)
    const cancelled = render(<WorkspaceSettings />)
    cancelled.unmount()
    await act(async () => {
      cancelledPending.resolve([makeMember()])
    })
    await flush()

    const cancelledFailure = deferred<WorkspaceMemberView[]>()
    mocks.listWorkspaceMembers.mockReturnValueOnce(cancelledFailure.promise)
    const cancelledError = render(<WorkspaceSettings />)
    cancelledError.unmount()
    await act(async () => {
      cancelledFailure.reject(new Error('late'))
    })
    await flush()
  })

  it('removes collaborators with confirmation, unlock checks, and error handling', async () => {
    const members = [
      makeMember({ userId: 'owner-1', name: 'Owner', role: 'owner', scope: 'admin', isYou: true }),
      makeMember({ userId: 'm1', name: 'Alice', keychainScope: false }),
      makeMember({ userId: 'm2', name: 'Bob', keychainScope: true, username: null }),
    ]
    mocks.listWorkspaceMembers.mockResolvedValue(members)
    const view = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Owner' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Alice' }))
    expect(screen.getByText('Remove Alice from this workspace?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Remove Alice from this workspace?')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alice' }))

    const pending = deferred<void>()
    mocks.removeWorkspaceMember.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await flush(2)
    expect(mocks.removeWorkspaceMember).toHaveBeenCalledWith({ data: { workspaceId: 'ws-1', userId: 'm1' } })
    expect(screen.getByText('Removing…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bob' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await flush()
    expect(mocks.removeWorkspaceMember).toHaveBeenCalledTimes(1)
    await act(async () => {
      pending.resolve()
    })
    await flush()
    expect(screen.getByText('Collaborator removed.')).toBeInTheDocument()
    expect(mocks.removeWorkspaceMember).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Remove Bob' }))
    mocks.unlockVaultForAction.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await flush()
    expect(mocks.removeWorkspaceMember).toHaveBeenCalledTimes(1)

    mocks.unlockVaultForAction.mockResolvedValueOnce(true)
    mocks.ensureWorkspaceKey.mockRejectedValueOnce(new Error('force failed'))
    mocks.removeWorkspaceMember.mockResolvedValueOnce(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await flush()
    expect(mocks.unlockVaultForAction).toHaveBeenCalledWith(
      'Unlock your vault to remove a collaborator with keychain access',
    )
    expect(mocks.removeWorkspaceMember).toHaveBeenLastCalledWith({
      data: { workspaceId: 'ws-1', userId: 'm2' },
    })
    expect(mocks.ensureWorkspaceKey).toHaveBeenCalledWith('ws-1', { force: true })

    fireEvent.click(screen.getByRole('button', { name: 'Remove Alice' }))
    mocks.removeWorkspaceMember.mockRejectedValueOnce(new Error('Remove failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await flush()
    expect(screen.getByText('Remove failed')).toBeInTheDocument()

    mocks.removeWorkspaceMember.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await flush()
    expect(screen.getByText('Could not remove that collaborator')).toBeInTheDocument()
    view.unmount()
  })

  it('manages add/edit/invite sidebars and legacy/non-manager states', async () => {
    const view = render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Add collaborator/ }))
    expect(screen.getByRole('button', { name: 'close-add' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'close-add' }))
    expect(screen.queryByRole('button', { name: 'close-add' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Add collaborator/ }))
    fireEvent.click(screen.getByRole('button', { name: 'added' }))
    expect(screen.getByText('Collaborator added')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit permissions for Alice' }))
    expect(screen.getByText('edit:u-1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit permissions for Alice' })).toHaveAttribute(
      'title',
      'Edit permissions',
    )
    fireEvent.click(screen.getByRole('button', { name: 'close-edit' }))
    expect(screen.queryByText('edit:u-1')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit permissions for Alice' }))
    fireEvent.click(screen.getByRole('button', { name: 'updated' }))
    expect(screen.getByText('Collaborator updated')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Copy invite link/ }))
    expect(screen.getByRole('button', { name: 'close-invites' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'close-invites' }))
    expect(screen.queryByRole('button', { name: 'close-invites' })).not.toBeInTheDocument()

    const ownerRow = screen.getByText('Owner (you)').closest('button') as HTMLButtonElement
    fireEvent.click(ownerRow)
    expect(screen.queryByText(/edit:/)).not.toBeInTheDocument()
    view.unmount()

    mocks.wsState.active = makeWorkspace({ keyScheme: 'legacy' })
    const legacy = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText(/Collaboration is temporarily disabled/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add collaborator/ })).not.toBeInTheDocument()
    const legacyMember = screen.getAllByText('Alice')[0].closest('button') as HTMLButtonElement
    expect(legacyMember).toBeDisabled()
    fireEvent.click(legacyMember)
    expect(screen.getByRole('button', { name: 'Remove Alice' })).toBeInTheDocument()
    legacy.unmount()

    mocks.wsState.active = makeWorkspace({ role: 'member', scope: 'write' })
    render(<WorkspaceSettings />)
    await flush()
    expect(
      screen.getByText(/Only workspace owners and admins can add, edit, or remove collaborators/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add collaborator/ })).not.toBeInTheDocument()
  })

  it('runs workspace delete and leave flows including busy and failure states', async () => {
    const pendingDelete = deferred<void>()
    mocks.deleteWorkspace.mockReturnValueOnce(pendingDelete.promise)
    const ownerView = render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete workspace' }))
    expect(screen.getByText(/This cannot be undone/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText(/This cannot be undone/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete workspace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete permanently' }))
    await flush(2)
    expect(screen.getByText('Deleting…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Deleting/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Deleting/ }))
    await act(async () => {
      pendingDelete.resolve()
    })
    await flush()
    expect(mocks.deleteWorkspace).toHaveBeenCalledWith({ data: { id: 'ws-1' } })
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('ws-1')
    expect(mocks.setActive).toHaveBeenCalledWith(null)
    expect(mocks.invalidate).toHaveBeenCalled()
    ownerView.unmount()

    mocks.wsState.active = makeWorkspace()
    mocks.deleteWorkspace.mockRejectedValueOnce(new Error('Delete failed'))
    const ownerError = render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete workspace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete permanently' }))
    await flush()
    expect(screen.getByText('Delete failed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete workspace' }))
    mocks.deleteWorkspace.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete permanently' }))
    await flush()
    expect(screen.getByText('Could not delete the workspace')).toBeInTheDocument()
    ownerError.unmount()

    mocks.wsState.active = makeWorkspace({ role: 'member', scope: 'write' })
    mocks.leaveWorkspace.mockResolvedValueOnce(undefined)
    const memberView = render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Leave workspace' }))
    expect(screen.getByText(/You will need a new invite/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave this workspace' }))
    await flush()
    expect(mocks.leaveWorkspace).toHaveBeenCalledWith({ data: { id: 'ws-1' } })
    memberView.unmount()

    mocks.wsState.active = makeWorkspace({ role: 'member', scope: 'write' })
    mocks.leaveWorkspace.mockRejectedValueOnce(new Error('Leave failed'))
    const memberError = render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Leave workspace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave this workspace' }))
    await flush()
    expect(screen.getByText('Leave failed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Leave workspace' }))
    mocks.leaveWorkspace.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave this workspace' }))
    await flush()
    expect(screen.getByText('Could not leave the workspace')).toBeInTheDocument()
    memberError.unmount()

    mocks.wsState.active = makeWorkspace({ role: 'member', scope: 'write' })
    const pendingLeave = deferred<void>()
    mocks.leaveWorkspace.mockReturnValueOnce(pendingLeave.promise)
    const leaving = render(<WorkspaceSettings />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Leave workspace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave this workspace' }))
    await flush(2)
    expect(screen.getByText('Leaving…')).toBeInTheDocument()
    await act(async () => {
      pendingLeave.resolve()
    })
    await flush()
    leaving.unmount()
  })
})
