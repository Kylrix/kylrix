// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ensureWorkspaceKey: vi.fn(),
  unlockVaultForAction: vi.fn(),
  purgeLocalWorkspaceData: vi.fn(),
  deleteWorkspace: vi.fn(),
  leaveWorkspace: vi.fn(),
  listWorkspaceMembers: vi.fn(),
  removeWorkspaceMember: vi.fn(),
  invalidate: vi.fn(),
  setActive: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: () => null,
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    active: {
      id: 'ws-1',
      name: 'Team Workspace',
      description: 'Shared work',
      isAgentic: false,
      isPersonal: false,
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
      keyScheme: 'wdek_v1',
    },
    setActive: mocks.setActive,
  }),
}))

vi.mock('../vault/vault-session-context', () => ({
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
  WorkspaceDetailsSidebar: () => null,
  AddCollaboratorSidebar: () => null,
  EditCollaboratorSidebar: () => null,
  ScopedInvitesSidebar: () => null,
}))

import { WorkspaceSettings } from './WorkspaceSettings'

async function flush() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.ensureWorkspaceKey.mockResolvedValue(undefined)
  mocks.unlockVaultForAction.mockResolvedValue(true)
  mocks.purgeLocalWorkspaceData.mockResolvedValue(undefined)
  mocks.deleteWorkspace.mockResolvedValue(undefined)
  mocks.leaveWorkspace.mockResolvedValue(undefined)
  mocks.removeWorkspaceMember.mockResolvedValue(undefined)
  mocks.listWorkspaceMembers.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('WorkspaceSettings regressions', () => {
  it('handles malformed collaborator payloads without crashing', async () => {
    const view = render(<WorkspaceSettings />)
    await flush()
    expect(screen.getByText('No collaborators yet.')).toBeInTheDocument()
    view.unmount()
  })
})
