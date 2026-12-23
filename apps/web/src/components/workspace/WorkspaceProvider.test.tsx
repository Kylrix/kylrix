// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '../../server/session'
import type { Workspace } from '../../server/workspaces'
import { PREFERENCES_SYNC_EVENT } from '../../lib/preferences'

const mocks = vi.hoisted(() => ({
  queuePreferencePatch: vi.fn(),
  purgeLocalWorkspaceData: vi.fn(),
}))

vi.mock('../../lib/preference-sync', () => ({
  queuePreferencePatch: mocks.queuePreferencePatch,
}))
vi.mock('../../lib/offline/store', () => ({
  purgeLocalWorkspaceData: mocks.purgeLocalWorkspaceData,
}))

import {
  ACTIVE_WORKSPACE_CHANGE_EVENT,
  WorkspaceProvider,
  defaultWorkspaceLabel,
  getStoredActiveWorkspaceId,
  itemMatchesWorkspaceScope,
  useWorkspace,
  workspaceScopeId,
} from './WorkspaceProvider'

const STORAGE_KEY = 'kylrix_active_workspace'

let inside: ReturnType<typeof useWorkspace> | null = null
let outside: ReturnType<typeof useWorkspace> | null = null

function InsideProbe() {
  inside = useWorkspace()
  return null
}

function OutsideProbe() {
  outside = useWorkspace()
  return null
}

const makeWorkspace = (overrides: Partial<Workspace> = {}): Workspace => ({
  id: 'ws-1',
  name: 'Workspace 1',
  description: '',
  isAgentic: false,
  isPersonal: false,
  role: 'owner',
  scope: 'admin',
  keychainScope: true,
  keyScheme: 'pending',
  ...overrides,
})

const makeUser = (overrides: Partial<SessionUser> = {}): SessionUser => ({
  id: 'user-1',
  name: 'Alice',
  email: 'alice@example.com',
  username: 'alice',
  image: null,
  emailVerified: true,
  ...overrides,
})

const changeEvents = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  inside = null
  outside = null
  localStorage.clear()
  mocks.purgeLocalWorkspaceData.mockResolvedValue(undefined)
  window.addEventListener(ACTIVE_WORKSPACE_CHANGE_EVENT, changeEvents)
})

afterEach(() => {
  cleanup()
  window.removeEventListener(ACTIVE_WORKSPACE_CHANGE_EVENT, changeEvents)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('workspace helpers', () => {
  it('reads stored active workspace ids with SSR, blank, value, and failure cases', () => {
    vi.stubGlobal('window', undefined)
    expect(getStoredActiveWorkspaceId()).toBeNull()
    vi.unstubAllGlobals()

    expect(getStoredActiveWorkspaceId()).toBeNull()

    localStorage.setItem(STORAGE_KEY, '   ')
    expect(getStoredActiveWorkspaceId()).toBeNull()

    localStorage.setItem(STORAGE_KEY, '  ws-1  ')
    expect(getStoredActiveWorkspaceId()).toBe('  ws-1  ')

    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(getStoredActiveWorkspaceId()).toBeNull()
    getItem.mockRestore()
  })

  it('computes workspace scope ids across personal and shared workspaces', () => {
    expect(workspaceScopeId(null)).toBeNull()
    expect(workspaceScopeId(undefined)).toBeNull()
    expect(
      workspaceScopeId(makeWorkspace({ id: 'personal', isPersonal: true, role: 'owner' })),
    ).toBeNull()
    expect(
      workspaceScopeId(makeWorkspace({ id: 'shared-personal', isPersonal: true, role: 'member' })),
    ).toBe('shared-personal')
    expect(
      workspaceScopeId(makeWorkspace({ id: 'shared', isPersonal: false, role: 'owner' })),
    ).toBe('shared')
  })

  it('matches items to personal and shared workspace scopes', () => {
    const personalOwner = makeWorkspace({
      id: 'personal',
      isPersonal: true,
      role: 'owner',
    })
    const personalMember = makeWorkspace({
      id: 'personal',
      isPersonal: true,
      role: 'member',
    })

    expect(itemMatchesWorkspaceScope(personalOwner, null, 'personal')).toBe(true)
    expect(itemMatchesWorkspaceScope(personalOwner, null, 'other')).toBe(false)
    expect(itemMatchesWorkspaceScope(personalOwner, null, null, 'personal')).toBe(true)
    expect(itemMatchesWorkspaceScope(personalOwner, null, undefined, 'other')).toBe(false)
    expect(itemMatchesWorkspaceScope(personalOwner, null, null)).toBe(true)
    expect(itemMatchesWorkspaceScope(personalMember, null, null)).toBe(false)

    expect(itemMatchesWorkspaceScope(null, 'stored', 'stored')).toBe(true)
    expect(itemMatchesWorkspaceScope(null, 'stored', 'other')).toBe(false)
    expect(itemMatchesWorkspaceScope(undefined, null, null)).toBe(true)
    expect(itemMatchesWorkspaceScope(null, null, 'x')).toBe(false)

    const shared = makeWorkspace({ id: 'shared' })
    expect(itemMatchesWorkspaceScope(shared, 'stored', 'shared')).toBe(true)
    expect(itemMatchesWorkspaceScope(shared, 'stored', 'other')).toBe(false)
  })

  it('builds default workspace labels from usernames, names, and fallbacks', () => {
    expect(defaultWorkspaceLabel(null)).toBe('My workspace')
    expect(defaultWorkspaceLabel(undefined)).toBe('My workspace')
    expect(defaultWorkspaceLabel({ username: '@alice', name: 'Alice' })).toBe(
      "alice's workspace",
    )
    expect(defaultWorkspaceLabel({ username: '@@bob ', name: 'Bob' })).toBe(
      "bob's workspace",
    )
    expect(defaultWorkspaceLabel({ username: '   ', name: '  Alice Smith ' })).toBe(
      "Alice Smith's workspace",
    )
    expect(defaultWorkspaceLabel({ username: null, name: '  ' })).toBe('My workspace')
    expect(
      defaultWorkspaceLabel({ username: 123 as unknown as string, name: 'Name' }),
    ).toBe("Name's workspace")
    expect(
      defaultWorkspaceLabel({ username: null, name: 42 as unknown as string }),
    ).toBe('My workspace')
  })
})

describe('WorkspaceProvider normalization', () => {
  it('marks the owned workspace with the user id as personal and keeps existing personal ownership', () => {
    const owned = makeWorkspace({ id: 'user-1', isPersonal: false, name: 'Owned' })
    const shared = makeWorkspace({ id: 'ws-other', isPersonal: false, role: 'owner' })
    const memberPersonal = makeWorkspace({
      id: 'ws-member',
      isPersonal: true,
      role: 'member',
    })

    render(
      <WorkspaceProvider workspaces={[owned, shared, memberPersonal]} user={makeUser()}>
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(inside!.workspaces).toHaveLength(3)
    expect(inside!.workspaces[0]).not.toBe(owned)
    expect(inside!.workspaces[0]).toMatchObject({
      id: 'user-1',
      name: 'Owned',
      isPersonal: true,
      role: 'owner',
    })
    expect(inside!.workspaces[1]).toBe(shared)
    expect(inside!.workspaces[2]).toBe(memberPersonal)
    expect(inside!.defaultWorkspaceName).toBe("alice's workspace")
  })

  it('leaves an already-personal workspace untouched when its id matches the user id', () => {
    const personal = makeWorkspace({
      id: 'user-1',
      isPersonal: true,
      role: 'owner',
    })

    render(
      <WorkspaceProvider workspaces={[personal]} user={makeUser()}>
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(inside!.workspaces).toHaveLength(1)
    expect(inside!.workspaces[0]).toBe(personal)
    expect(inside!.active).toBe(personal)
  })

  it('appends a fallback personal workspace when the user has no personal owner workspace', () => {
    render(
      <WorkspaceProvider
        workspaces={[makeWorkspace({ id: 'ws-1', isPersonal: false, role: 'owner' })]}
        user={makeUser()}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(inside!.workspaces).toHaveLength(2)
    expect(inside!.workspaces[1]).toEqual({
      id: 'user-1',
      name: "alice's workspace",
      description: '',
      isAgentic: false,
      isPersonal: true,
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
      keyScheme: 'pending',
    })
    expect(inside!.active).toBe(inside!.workspaces[1])
  })

  it('skips normalization and fallback creation without a signed-in user', () => {
    const listed = [
      makeWorkspace({ id: 'ws-1', isPersonal: false, role: 'owner' }),
      makeWorkspace({ id: 'ws-2', isPersonal: true, role: 'member' }),
    ]

    render(
      <WorkspaceProvider workspaces={listed} user={null}>
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(inside!.workspaces).toBe(listed)
    expect(inside!.active).toBeNull()
    expect(inside!.defaultWorkspaceName).toBe('My workspace')
  })

  it('treats a non-array workspaces prop as empty', () => {
    const view = render(
      <WorkspaceProvider
        workspaces={null as unknown as Workspace[]}
        user={null}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(inside!.workspaces).toEqual([])
    expect(inside!.active).toBeNull()
    expect(inside!.workspaces.find((workspace) => workspace.isPersonal)).toBeUndefined()
    view.unmount()
  })
})

describe('WorkspaceProvider stored active reconciliation', () => {
  it('does nothing without a stored active workspace or with no workspaces', () => {
    render(
      <WorkspaceProvider workspaces={[makeWorkspace()]} user={null}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()
    expect(changeEvents).not.toHaveBeenCalled()

    cleanup()
    localStorage.setItem(STORAGE_KEY, 'ws-1')
    render(
      <WorkspaceProvider workspaces={[]} user={null}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-1')
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()
    expect(changeEvents).not.toHaveBeenCalled()
  })

  it('keeps a stored shared workspace active when that workspace exists', () => {
    localStorage.setItem(STORAGE_KEY, 'ws-1')
    render(
      <WorkspaceProvider
        workspaces={[
          makeWorkspace({ id: 'ws-1', isPersonal: false }),
          makeWorkspace({ id: 'user-1', isPersonal: true }),
        ]}
        user={makeUser()}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(inside!.active?.id).toBe('ws-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-1')
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()
    expect(changeEvents).not.toHaveBeenCalled()
  })

  it('normalizes a stored personal workspace id back to null', () => {
    localStorage.setItem(STORAGE_KEY, 'personal')
    render(
      <WorkspaceProvider
        workspaces={[makeWorkspace({ id: 'personal', isPersonal: true, role: 'owner' })]}
        user={null}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(inside!.active?.id).toBe('personal')
    expect(changeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()
  })

  it('purges stale stored workspaces and clears synced preferences for signed-in users', () => {
    localStorage.setItem(STORAGE_KEY, 'stale')
    render(
      <WorkspaceProvider
        workspaces={[makeWorkspace({ id: 'ws-1', isPersonal: false })]}
        user={makeUser()}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(inside!.active?.id).toBe('user-1')
    expect(changeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('stale')
    expect(mocks.queuePreferencePatch).toHaveBeenCalledWith('user-1', {
      activeWorkspaceId: null,
    })
  })

  it('purges stale stored workspaces without queuing preferences for signed-out users', () => {
    localStorage.setItem(STORAGE_KEY, 'stale')
    render(
      <WorkspaceProvider
        workspaces={[makeWorkspace({ id: 'ws-1', isPersonal: false })]}
        user={null}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(changeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('stale')
    expect(mocks.queuePreferencePatch).not.toHaveBeenCalled()
  })
})

describe('WorkspaceProvider setActive', () => {
  it('sets, clears, and normalizes active workspace selections for signed-in users', () => {
    render(
      <WorkspaceProvider
        workspaces={[
          makeWorkspace({ id: 'ws-1', isPersonal: false }),
          makeWorkspace({ id: 'user-1', isPersonal: true, role: 'owner' }),
        ]}
        user={makeUser()}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )
    changeEvents.mockClear()

    act(() => {
      inside!.setActive('ws-1')
    })
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-1')
    expect(inside!.active?.id).toBe('ws-1')
    expect(changeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.queuePreferencePatch).toHaveBeenLastCalledWith('user-1', {
      activeWorkspaceId: 'ws-1',
    })

    act(() => {
      inside!.setActive('user-1')
    })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(inside!.active?.id).toBe('user-1')
    expect(changeEvents).toHaveBeenCalledTimes(2)
    expect(mocks.queuePreferencePatch).toHaveBeenLastCalledWith('user-1', {
      activeWorkspaceId: null,
    })

    act(() => {
      inside!.setActive(null)
    })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(inside!.active?.id).toBe('user-1')
    expect(changeEvents).toHaveBeenCalledTimes(3)
    expect(mocks.queuePreferencePatch).toHaveBeenLastCalledWith('user-1', {
      activeWorkspaceId: null,
    })
  })

  it('skips preference queuing and handles missing personal workspaces without a user', () => {
    render(
      <WorkspaceProvider
        workspaces={[makeWorkspace({ id: 'ws-1', isPersonal: false })]}
        user={null}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )
    changeEvents.mockClear()

    act(() => {
      inside!.setActive('ws-1')
    })
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-1')
    expect(inside!.active?.id).toBe('ws-1')
    expect(changeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.queuePreferencePatch).not.toHaveBeenCalled()

    act(() => {
      inside!.setActive(null)
    })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(inside!.active).toBeNull()
    expect(changeEvents).toHaveBeenCalledTimes(2)
  })

  it('ignores storage write failures while still updating state', () => {
    render(
      <WorkspaceProvider
        workspaces={[
          makeWorkspace({ id: 'ws-1', isPersonal: false }),
          makeWorkspace({ id: 'user-1', isPersonal: true, role: 'owner' }),
        ]}
        user={makeUser()}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )
    changeEvents.mockClear()

    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    act(() => {
      inside!.setActive('ws-1')
    })
    expect(inside!.active?.id).toBe('ws-1')
    expect(changeEvents).toHaveBeenCalledTimes(1)
    setItem.mockRestore()

    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    act(() => {
      inside!.setActive(null)
    })
    expect(inside!.active?.id).toBe('user-1')
    expect(changeEvents).toHaveBeenCalledTimes(2)
    removeItem.mockRestore()
  })
})

describe('WorkspaceProvider cross-tab and preference listeners', () => {
  it('reacts to storage events with known, unknown, personal, and empty values', () => {
    const ws1 = makeWorkspace({ id: 'ws-1', isPersonal: false })
    const ws2 = makeWorkspace({ id: 'ws-2', isPersonal: false })
    const personal = makeWorkspace({ id: 'user-1', isPersonal: true, role: 'owner' })
    render(
      <WorkspaceProvider workspaces={[ws1, ws2, personal]} user={makeUser()}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    expect(inside!.active?.id).toBe('user-1')

    localStorage.setItem(STORAGE_KEY, 'ws-1')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other-key' }))
    })
    expect(inside!.active?.id).toBe('user-1')

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(inside!.active?.id).toBe('ws-1')

    localStorage.setItem(STORAGE_KEY, 'unknown')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(inside!.active?.id).toBe('ws-1')

    localStorage.removeItem(STORAGE_KEY)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(inside!.active?.id).toBe('user-1')

    localStorage.setItem(STORAGE_KEY, 'user-1')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(inside!.active?.id).toBe('user-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('user-1')

    cleanup()
    localStorage.setItem(STORAGE_KEY, 'ws-y')
    render(
      <WorkspaceProvider workspaces={[]} user={null}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    act(() => {
      localStorage.setItem(STORAGE_KEY, 'ws-z')
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(inside!.active).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-z')
  })

  it('reacts to synced preferences across valid, unknown, personal, and empty workspaces', () => {
    const ws1 = makeWorkspace({ id: 'ws-1', isPersonal: false })
    const ws2 = makeWorkspace({ id: 'ws-2', isPersonal: false })
    const personal = makeWorkspace({ id: 'user-1', isPersonal: true, role: 'owner' })
    render(
      <WorkspaceProvider workspaces={[ws1, ws2, personal]} user={makeUser()}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    changeEvents.mockClear()

    act(() => {
      window.dispatchEvent(new CustomEvent(PREFERENCES_SYNC_EVENT, { detail: null }))
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: undefined },
        }),
      )
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: { theme: 'dark' } },
        }),
      )
    })
    expect(inside!.active?.id).toBe('user-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(changeEvents).not.toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: { activeWorkspaceId: '   ' } },
        }),
      )
    })
    expect(inside!.active?.id).toBe('user-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(changeEvents).toHaveBeenCalledTimes(1)

    changeEvents.mockClear()
    act(() => {
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: { activeWorkspaceId: 'unknown' } },
        }),
      )
    })
    expect(inside!.active?.id).toBe('user-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(changeEvents).not.toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: { activeWorkspaceId: 'ws-1' } },
        }),
      )
    })
    expect(inside!.active?.id).toBe('ws-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-1')
    expect(changeEvents).toHaveBeenCalledTimes(1)

    changeEvents.mockClear()
    act(() => {
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: { activeWorkspaceId: 'user-1' } },
        }),
      )
    })
    expect(inside!.active?.id).toBe('user-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(changeEvents).toHaveBeenCalledTimes(1)

    cleanup()
    changeEvents.mockClear()
    render(
      <WorkspaceProvider workspaces={[]} user={null}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    act(() => {
      window.dispatchEvent(
        new CustomEvent(PREFERENCES_SYNC_EVENT, {
          detail: { preferences: { activeWorkspaceId: 'ws-a' } },
        }),
      )
    })
    expect(inside!.active).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-a')
    expect(changeEvents).toHaveBeenCalledTimes(1)
  })
})

describe('WorkspaceProvider external workspace store', () => {
  it('mirrors provider state for useWorkspace outside the provider', () => {
    localStorage.setItem(STORAGE_KEY, 'ws-1')
    const workspaces = [
      makeWorkspace({ id: 'ws-1', isPersonal: false }),
      makeWorkspace({ id: 'user-1', isPersonal: true, role: 'owner' }),
    ]
    const providerView = render(
      <WorkspaceProvider workspaces={workspaces} user={makeUser()}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    expect(inside!.active?.id).toBe('ws-1')

    const outsideView = render(<OutsideProbe />)
    expect(outside!.workspaces).toBe(inside!.workspaces)
    expect(outside!.active?.id).toBe('ws-1')
    expect(outside!.defaultWorkspaceName).toBe("alice's workspace")

    act(() => {
      inside!.setActive(null)
    })
    expect(outside!.active?.id).toBe('user-1')

    act(() => {
      outside!.setActive('ws-1')
    })
    expect(inside!.active?.id).toBe('ws-1')
    expect(outside!.active?.id).toBe('ws-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('ws-1')
    expect(mocks.queuePreferencePatch).toHaveBeenLastCalledWith('user-1', {
      activeWorkspaceId: 'ws-1',
    })

    providerView.unmount()
    mocks.queuePreferencePatch.mockClear()
    act(() => {
      outside!.setActive(null)
    })
    expect(outside!.active?.id).toBe('user-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(mocks.queuePreferencePatch).not.toHaveBeenCalled()

    outsideView.unmount()
  })

  it('renders external fallback state with no matching personal workspace or no workspaces', () => {
    render(
      <WorkspaceProvider
        workspaces={[
          makeWorkspace({ id: 'member-personal', isPersonal: true, role: 'member' }),
          makeWorkspace({ id: 'normal', isPersonal: false, role: 'owner' }),
        ]}
        user={null}
      >
        <InsideProbe />
      </WorkspaceProvider>,
    )
    const firstOutside = render(<OutsideProbe />)
    expect(outside!.workspaces).toHaveLength(2)
    expect(outside!.active).toBeNull()
    expect(outside!.defaultWorkspaceName).toBe('My workspace')
    firstOutside.unmount()
    cleanup()

    render(
      <WorkspaceProvider workspaces={[]} user={null}>
        <InsideProbe />
      </WorkspaceProvider>,
    )
    const emptyOutside = render(<OutsideProbe />)
    expect(outside!.workspaces).toEqual([])
    expect(outside!.active).toBeNull()
    outside = null
    emptyOutside.unmount()
  })

  it('tolerates storage and dispatch while window is unavailable', () => {
    const view = render(<OutsideProbe />)
    const setActive = outside!.setActive
    view.unmount()

    vi.stubGlobal('window', undefined)
    expect(() => setActive('ws-x')).not.toThrow()
    vi.unstubAllGlobals()
  })

  it('clears the external setter only for the provider that owns it', () => {
    const workspacesA = [makeWorkspace({ id: 'ws-a', isPersonal: false })]
    const workspacesB = [makeWorkspace({ id: 'ws-b', isPersonal: false })]

    const renderProviders = (showA: boolean, showB: boolean) => (
      <>
        {showA ? (
          <WorkspaceProvider workspaces={workspacesA} user={null}>
            <InsideProbe />
          </WorkspaceProvider>
        ) : null}
        {showB ? (
          <WorkspaceProvider workspaces={workspacesB} user={null}>
            <InsideProbe />
          </WorkspaceProvider>
        ) : null}
      </>
    )

    const view = render(renderProviders(true, true))
    view.rerender(renderProviders(false, true))
    view.rerender(renderProviders(false, false))
    expect(view.container.innerHTML).toBe('')
  })
})
