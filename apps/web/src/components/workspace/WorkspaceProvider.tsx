import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { Workspace } from '../../server/workspaces'
import type { SessionUser } from '../../server/session'
import {
  ACTIVE_WORKSPACE_PREFERENCE_KEY,
  PREFERENCES_SYNC_EVENT,
  activeWorkspaceIdFromPreferences,
} from '../../lib/preferences'
import type { PreferencesSyncEventDetail } from '../../lib/preferences'
import { queuePreferencePatch } from '../../lib/preference-sync'

const STORAGE_KEY = 'kylrix_active_workspace'
export const ACTIVE_WORKSPACE_CHANGE_EVENT = 'kylrix:active-workspace-changed'

function readStoredActiveWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored && stored.trim() ? stored : null
  } catch {
    return null
  }
}

function writeStoredActiveWorkspaceId(id: string | null): void {
  if (typeof window === 'undefined') return
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id)
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage failures (private mode, quota)
  }
}

function dispatchActiveWorkspaceChange(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(ACTIVE_WORKSPACE_CHANGE_EVENT))
}

export function getStoredActiveWorkspaceId(): string | null {
  return readStoredActiveWorkspaceId()
}

export function defaultWorkspaceLabel(
  user: Pick<SessionUser, 'name' | 'username'> | null | undefined,
): string {
  const username = typeof user?.username === 'string' ? user.username.replace(/^@+/, '').trim() : ''
  const name = typeof user?.name === 'string' ? user.name.trim() : ''
  const handle = username || name
  return handle ? `${handle}'s workspace` : 'My workspace'
}

type WorkspaceContextValue = {
  workspaces: Workspace[]
  active: Workspace | null
  defaultWorkspaceName: string
  setActive: (id: string | null) => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

// Panels rendered by the global sidebar host sit above the route workspace
// provider, so mirror the active provider into a tiny external store they can
// still read from.
let externalWorkspaces: Workspace[] = []
let externalActiveId: string | null = null
let externalDefaultWorkspaceName = 'My workspace'
let externalSetActive: ((id: string | null) => void) | null = null
const externalListeners = new Set<() => void>()

function emitExternal() {
  for (const listener of externalListeners) listener()
}

function subscribeExternal(listener: () => void) {
  externalListeners.add(listener)
  return () => {
    externalListeners.delete(listener)
  }
}

function getExternalSnapshot() {
  return `${externalActiveId ?? ''}::${externalDefaultWorkspaceName}::${externalWorkspaces.map((w) => w.id).join(',')}`
}

function setActiveEverywhere(id: string | null) {
  writeStoredActiveWorkspaceId(id)
  dispatchActiveWorkspaceChange()
  externalActiveId = id
  externalSetActive?.(id)
  emitExternal()
}

export function WorkspaceProvider({
  workspaces: inputWorkspaces,
  user,
  children,
}: {
  workspaces: Workspace[]
  user?: SessionUser | null
  children: React.ReactNode
}) {
  const workspaces = Array.isArray(inputWorkspaces) ? inputWorkspaces : []
  const userId = user?.id ?? null
  const [activeId, setActiveId] = useState<string | null>(() => readStoredActiveWorkspaceId())
  const defaultWorkspaceName = defaultWorkspaceLabel(user)

  useEffect(() => {
    const stored = readStoredActiveWorkspaceId()
    if (!stored) return
    if (workspaces.length === 0) return
    if (workspaces.some((workspace) => workspace.id === stored)) {
      setActiveId(stored)
    } else {
      writeStoredActiveWorkspaceId(null)
      setActiveId(null)
      dispatchActiveWorkspaceChange()
    }
  }, [workspaces])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const next = readStoredActiveWorkspaceId()
      if (next && workspaces.length > 0 && !workspaces.some((workspace) => workspace.id === next)) {
        return
      }
      setActiveId(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [workspaces])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<PreferencesSyncEventDetail | null>).detail
      if (!detail?.preferences) return
      const next = activeWorkspaceIdFromPreferences(detail.preferences)
      if (!next.present) return
      if (next.id && workspaces.length > 0 && !workspaces.some((workspace) => workspace.id === next.id)) {
        return
      }
      writeStoredActiveWorkspaceId(next.id)
      setActiveId(next.id)
      dispatchActiveWorkspaceChange()
    }
    window.addEventListener(PREFERENCES_SYNC_EVENT, onSynced)
    return () => window.removeEventListener(PREFERENCES_SYNC_EVENT, onSynced)
  }, [workspaces])

  const active = workspaces.find((workspace) => workspace.id === activeId) ?? null

  useEffect(() => {
    externalWorkspaces = workspaces
    externalActiveId = active?.id ?? activeId
    externalDefaultWorkspaceName = defaultWorkspaceName
    emitExternal()
  }, [workspaces, active, activeId, defaultWorkspaceName])

  const setActive = useCallback(
    (id: string | null) => {
      writeStoredActiveWorkspaceId(id)
      dispatchActiveWorkspaceChange()
      setActiveId(id)
      externalActiveId = id
      emitExternal()
      if (userId) {
        queuePreferencePatch(userId, { [ACTIVE_WORKSPACE_PREFERENCE_KEY]: id })
      }
    },
    [userId],
  )

  useEffect(() => {
    externalSetActive = setActive
    return () => {
      if (externalSetActive === setActive) externalSetActive = null
    }
  }, [setActive])

  return (
    <WorkspaceContext.Provider value={{ workspaces, active, defaultWorkspaceName, setActive }}>
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext)
  useSyncExternalStore(subscribeExternal, getExternalSnapshot, getExternalSnapshot)
  if (context) return context
  return {
    workspaces: externalWorkspaces,
    active: externalWorkspaces.find((workspace) => workspace.id === externalActiveId) ?? null,
    defaultWorkspaceName: externalDefaultWorkspaceName,
    setActive: setActiveEverywhere,
  }
}
