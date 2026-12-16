import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { Workspace } from '../../server/workspaces'
import type { SessionUser } from '../../server/session'

const STORAGE_KEY = 'kylrix_active_workspace'

export function getStoredActiveWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored && stored.trim() ? stored : null
  } catch {
    return null
  }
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
  if (id) localStorage.setItem(STORAGE_KEY, id)
  else localStorage.removeItem(STORAGE_KEY)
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
  const [activeId, setActiveId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      return localStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  })
  const defaultWorkspaceName = defaultWorkspaceLabel(user)

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return
    if (workspaces.length === 0) return
    if (workspaces.some((workspace) => workspace.id === stored)) {
      setActiveId(stored)
    } else {
      localStorage.removeItem(STORAGE_KEY)
      setActiveId(null)
    }
  }, [workspaces])

  const active = workspaces.find((workspace) => workspace.id === activeId) ?? null

  useEffect(() => {
    externalWorkspaces = workspaces
    externalActiveId = active?.id ?? activeId
    externalDefaultWorkspaceName = defaultWorkspaceName
    emitExternal()
  }, [workspaces, active, activeId, defaultWorkspaceName])

  const setActive = useCallback((id: string | null) => {
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
    setActiveId(id)
    externalActiveId = id
    emitExternal()
  }, [])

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
