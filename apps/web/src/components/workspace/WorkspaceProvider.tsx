import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Workspace } from '../../server/workspaces'
import type { SessionUser } from '../../server/session'
import {
  ACTIVE_WORKSPACE_PREFERENCE_KEY,
  PREFERENCES_SYNC_EVENT,
  activeWorkspaceIdFromPreferences,
} from '../../lib/preferences'
import type { PreferencesSyncEventDetail } from '../../lib/preferences'
import { queuePreferencePatch } from '../../lib/preference-sync'
import { purgeLocalWorkspaceData } from '../../lib/offline/store'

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

export function workspaceScopeId(workspace: Workspace | null | undefined): string | null {
  if (!workspace) return null
  if (workspace.isPersonal && workspace.role === 'owner') return null
  return workspace.id
}

export function itemMatchesWorkspaceScope(
  workspace: Workspace | null | undefined,
  storedWorkspaceId: string | null,
  itemWorkspaceId: string | null | undefined,
  itemOwnerId?: string | null,
): boolean {
  if (workspace?.isPersonal) {
    if (itemWorkspaceId) return itemWorkspaceId === workspace.id
    if (itemOwnerId) return itemOwnerId === workspace.id
    return workspace.role === 'owner'
  }
  const scopeId = workspace ? workspaceScopeId(workspace) : storedWorkspaceId
  return scopeId ? itemWorkspaceId === scopeId : !itemWorkspaceId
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
  const userId = user?.id ?? null
  const defaultWorkspaceName = defaultWorkspaceLabel(user)
  const [activeId, setActiveId] = useState<string | null>(() => readStoredActiveWorkspaceId())
  const workspaces = useMemo(() => {
    const listed = Array.isArray(inputWorkspaces) ? inputWorkspaces : []
    const normalized = userId
      ? listed.map((workspace) =>
          workspace.id === userId && !workspace.isPersonal
            ? { ...workspace, isPersonal: true }
            : workspace,
        )
      : listed
    const hasPersonal = normalized.some(
      (workspace) => workspace.role === 'owner' && (workspace.isPersonal || workspace.id === userId),
    )
    if (!userId || hasPersonal) return normalized
    return [
      ...normalized,
      {
        id: userId,
        name: defaultWorkspaceName,
        description: '',
        isAgentic: false,
        isPersonal: true,
        role: 'owner' as const,
        scope: 'admin' as const,
        keychainScope: true,
        keyScheme: 'pending',
      },
    ]
  }, [inputWorkspaces, userId, defaultWorkspaceName])
  const ownPersonalWorkspace =
    workspaces.find((workspace) => workspace.isPersonal && workspace.role === 'owner') ?? null

  const normalizeActiveId = (id: string | null): string | null => {
    if (!id) return null
    if (ownPersonalWorkspace?.id === id) return null
    return id
  }

  useEffect(() => {
    const stored = readStoredActiveWorkspaceId()
    if (!stored) return
    if (workspaces.length === 0) return
    if (workspaces.some((workspace) => workspace.id === stored)) {
      if (normalizeActiveId(stored) === null) {
        writeStoredActiveWorkspaceId(null)
        setActiveId(null)
        dispatchActiveWorkspaceChange()
      } else {
        setActiveId(stored)
      }
    } else {
      writeStoredActiveWorkspaceId(null)
      setActiveId(null)
      dispatchActiveWorkspaceChange()
      void purgeLocalWorkspaceData(stored)
      if (userId) {
        queuePreferencePatch(userId, { [ACTIVE_WORKSPACE_PREFERENCE_KEY]: null })
      }
    }
  }, [workspaces, ownPersonalWorkspace?.id, userId])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const next = readStoredActiveWorkspaceId()
      if (next && workspaces.length > 0 && !workspaces.some((workspace) => workspace.id === next)) {
        return
      }
      setActiveId(normalizeActiveId(next))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [workspaces, ownPersonalWorkspace?.id])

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
      const normalized = normalizeActiveId(next.id)
      writeStoredActiveWorkspaceId(normalized)
      setActiveId(normalized)
      dispatchActiveWorkspaceChange()
    }
    window.addEventListener(PREFERENCES_SYNC_EVENT, onSynced)
    return () => window.removeEventListener(PREFERENCES_SYNC_EVENT, onSynced)
  }, [workspaces, ownPersonalWorkspace?.id])

  const active =
    workspaces.find((workspace) => workspace.id === activeId) ?? ownPersonalWorkspace ?? null

  useEffect(() => {
    externalWorkspaces = workspaces
    externalActiveId = activeId
    externalDefaultWorkspaceName = defaultWorkspaceName
    emitExternal()
  }, [workspaces, activeId, defaultWorkspaceName])

  const setActive = useCallback(
    (id: string | null) => {
      const ownPersonal = workspaces.find(
        (workspace) => workspace.isPersonal && workspace.role === 'owner',
      )
      const normalized = id && ownPersonal?.id === id ? null : id
      writeStoredActiveWorkspaceId(normalized)
      dispatchActiveWorkspaceChange()
      setActiveId(normalized)
      externalActiveId = normalized
      emitExternal()
      if (userId) {
        queuePreferencePatch(userId, { [ACTIVE_WORKSPACE_PREFERENCE_KEY]: normalized })
      }
    },
    [userId, workspaces],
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
  const externalPersonal =
    externalWorkspaces.find((workspace) => workspace.isPersonal && workspace.role === 'owner') ??
    null
  return {
    workspaces: externalWorkspaces,
    active:
      externalWorkspaces.find((workspace) => workspace.id === externalActiveId) ??
      externalPersonal,
    defaultWorkspaceName: externalDefaultWorkspaceName,
    setActive: setActiveEverywhere,
  }
}
