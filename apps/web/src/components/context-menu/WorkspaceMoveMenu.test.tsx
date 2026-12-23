// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class MovePreparationCancelled extends Error {}
  return {
    MovePreparationCancelled,
    reencryptEncryptedRowForMove: vi.fn(),
    moveObjectLocalFirst: vi.fn(),
    useWorkspace: vi.fn(),
    useVaultSession: vi.fn(),
  }
})

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: mocks.useWorkspace,
}))

vi.mock('../vault/VaultSession', () => ({
  useVaultSession: mocks.useVaultSession,
}))

vi.mock('../../lib/local-first/move', () => ({
  moveObjectLocalFirst: mocks.moveObjectLocalFirst,
}))

vi.mock('../../lib/vault-move', () => ({
  MovePreparationCancelled: mocks.MovePreparationCancelled,
  reencryptEncryptedRowForMove: mocks.reencryptEncryptedRowForMove,
}))

import { useWorkspaceMove } from './WorkspaceMoveMenu'

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.moveObjectLocalFirst.mockResolvedValue(undefined)
  mocks.reencryptEncryptedRowForMove.mockResolvedValue({ id: 'row-1' })
  mocks.useWorkspace.mockReturnValue({
    workspaces: [
      { id: 'ws-a', name: ' Alpha ' },
      { id: 'ws-b', name: '   ' },
      { id: '', name: 'No id' },
    ],
    defaultWorkspaceName: 'Personal',
  })
  mocks.useVaultSession.mockReturnValue({
    unlockVaultForAction: vi.fn().mockResolvedValue(true),
    prepareWorkspaceKeyForAction: vi.fn().mockResolvedValue(undefined),
    resolveScopeKey: vi.fn(),
  })
})

describe('useWorkspaceMove', () => {
  it('builds target menus from workspace lists and source variants', () => {
    const { result } = renderHook(() => useWorkspaceMove())
    const items = result.current({
      kind: 'idea',
      id: 'idea-1',
      title: 'My idea',
      sourceWorkspaceId: 'ws-a',
    })
    expect(items).toHaveLength(1)
    expect(items![0].label).toBe('Move to workspace')
    const targets = items![0].submenu!
    expect(targets.map((entry) => entry.label)).toEqual(['Personal', 'Untitled workspace'])
    expect(targets[0].icon).toBeTruthy()
    expect(targets[1].icon).toBeTruthy()

    // Source falls back to row values and normalized non-workspace ids.
    expect(
      result.current({ kind: 'idea', id: 'i', row: { workspaceId: 'ws-b' } })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Personal', 'Alpha'])
    expect(
      result.current({ kind: 'idea', id: 'i', row: { workspaceId: null } })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', row: { workspaceId: 42 } })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', sourceWorkspaceId: 'guest' })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', sourceWorkspaceId: ' inbox ' })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', sourceWorkspaceId: 'default' })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', sourceWorkspaceId: 'personal' })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', sourceWorkspaceId: '  ' })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
    expect(
      result.current({ kind: 'idea', id: 'i', sourceWorkspaceId: null })![0].submenu!.map(
        (entry) => entry.label,
      ),
    ).toEqual(['Alpha', 'Untitled workspace'])
  })

  it('returns undefined with no targets and handles missing workspace lists', () => {
    mocks.useWorkspace.mockReturnValue({ workspaces: [], defaultWorkspaceName: 'Personal' })
    const first = renderHook(() => useWorkspaceMove())
    expect(first.result.current({ kind: 'idea', id: 'i' })).toBeUndefined()

    mocks.useWorkspace.mockReturnValue({ workspaces: null, defaultWorkspaceName: 'Fallback' })
    const second = renderHook(() => useWorkspaceMove())
    expect(second.result.current({ kind: 'idea', id: 'i' })).toBeUndefined()

    mocks.useWorkspace.mockReturnValue({
      workspaces: [{ id: 'ws-a', name: 'Alpha' }],
      defaultWorkspaceName: '',
    })
    const third = renderHook(() => useWorkspaceMove())
    const onlySource = third.result.current({
      kind: 'idea',
      id: 'i',
      sourceWorkspaceId: 'ws-a',
    })
    expect(onlySource![0].submenu!.map((entry) => entry.label)).toEqual(['My workspace'])
  })

  it('moves plain objects and dispatches move failures', async () => {
    const { result } = renderHook(() => useWorkspaceMove())
    const items = result.current({ kind: 'idea', id: 'idea-1', sourceWorkspaceId: 'ws-a' })!
    await act(async () => {
      items[0].submenu![1].onClick!()
      await flush()
    })
    expect(mocks.moveObjectLocalFirst).toHaveBeenCalledWith({
      kind: 'idea',
      id: 'idea-1',
      targetWorkspaceId: 'ws-b',
      sourceWorkspaceId: 'ws-a',
      row: null,
      title: undefined,
      prepareRow: undefined,
    })

    mocks.moveObjectLocalFirst.mockRejectedValueOnce(new mocks.MovePreparationCancelled())
    await act(async () => {
      items[0].submenu![0].onClick!()
      await flush()
    })
    mocks.moveObjectLocalFirst.mockRejectedValueOnce(new Error('failed move'))
    await act(async () => {
      items[0].submenu![0].onClick!()
      await flush()
    })
  })

  it('prepares encrypted vault and totp rows through unlock and re-encrypt', async () => {
    const unlockVaultForAction = vi.fn().mockResolvedValue(true)
    const prepareWorkspaceKeyForAction = vi.fn().mockResolvedValue(undefined)
    const resolveScopeKey = vi.fn()
    mocks.useVaultSession.mockReturnValue({
      unlockVaultForAction,
      prepareWorkspaceKeyForAction,
      resolveScopeKey,
    })
    const { result } = renderHook(() => useWorkspaceMove())
    const items = result.current({
      kind: 'vault',
      id: 'v-1',
      title: 'Secret',
      row: { workspaceId: 'ws-a', encrypted: true },
      sourceWorkspaceId: 'ws-a',
    })!
    const targetB = items[0].submenu![1]
    expect(targetB.onClick).toBeTypeOf('function')
    targetB.onClick!()
    const options = mocks.moveObjectLocalFirst.mock.calls.at(-1)![0]
    expect(options.prepareRow).toBeTypeOf('function')

    const prepared = await options.prepareRow(
      { id: 'v-1' },
      { sourceWorkspaceId: 'ws-a', targetWorkspaceId: 'ws-b' },
    )
    expect(unlockVaultForAction).toHaveBeenCalledWith('Unlock your vault to move this item')
    expect(prepareWorkspaceKeyForAction).toHaveBeenCalledWith(
      'ws-b',
      'Unlock your vault to move this item',
    )
    expect(mocks.reencryptEncryptedRowForMove).toHaveBeenCalledWith({
      kind: 'vault',
      id: 'v-1',
      row: { id: 'v-1' },
      sourceWorkspaceId: 'ws-a',
      targetKeyScopeId: 'ws-b',
      resolveScopeKey,
    })
    expect(prepared).toEqual({ id: 'row-1' })

    // Moving to personal skips target key preparation.
    const personalTarget = items[0].submenu![0]
    personalTarget.onClick!()
    const personalOptions = mocks.moveObjectLocalFirst.mock.calls.at(-1)![0]
    prepareWorkspaceKeyForAction.mockClear()
    await personalOptions.prepareRow(
      { id: 'v-1' },
      { sourceWorkspaceId: 'ws-a', targetWorkspaceId: null },
    )
    expect(prepareWorkspaceKeyForAction).not.toHaveBeenCalled()

    // Locked vault cancels before re-encryption.
    unlockVaultForAction.mockResolvedValueOnce(false)
    await expect(
      personalOptions.prepareRow({ id: 'v-1' }, { sourceWorkspaceId: 'ws-a', targetWorkspaceId: null }),
    ).rejects.toBeInstanceOf(mocks.MovePreparationCancelled)

    // TOTP uses the same encrypted preparation path.
    const totpItems = result.current({ kind: 'totp', id: 't-1', row: { workspaceId: 'ws-a' } })!
    totpItems[0].submenu![1].onClick!()
    const totpOptions = mocks.moveObjectLocalFirst.mock.calls.at(-1)![0]
    expect(totpOptions.prepareRow).toBeTypeOf('function')
  })
})
