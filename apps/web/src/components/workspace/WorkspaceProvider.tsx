import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { Workspace } from '../../server/workspaces'

const STORAGE_KEY = 'kylrix_active_workspace'

type WorkspaceContextValue = {
  workspaces: Workspace[]
  active: Workspace | null
  setActive: (id: string | null) => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

// Panels rendered by the global sidebar host sit above the route workspace
// provider, so mirror the active provider into a tiny external store they can
// still read from.
let externalWorkspaces: Workspace[] = []
let externalActiveId: string | null = null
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
  return `${externalActiveId ?? ''}::${externalWorkspaces.map((w) => w.id).join(',')}`
}

function setActiveEverywhere(id: string | null) {
  if (id) localStorage.setItem(STORAGE_KEY, id)
  else localStorage.removeItem(STORAGE_KEY)
  externalActiveId = id
  externalSetActive?.(id)
  emitExternal()
}

export function WorkspaceProvider({
  workspaces,
  children,
}: {
  workspaces: Workspace[]
  children: React.ReactNode
}) {
  const [activeId, setActiveId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      return localStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  })

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return
    if (workspaces.some((workspace) => workspace.id === stored)) {
      setActiveId(stored)
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  }, [workspaces])

  const active = workspaces.find((workspace) => workspace.id === activeId) ?? null

  useEffect(() => {
    externalWorkspaces = workspaces
    externalActiveId = active?.id ?? activeId
    emitExternal()
  }, [workspaces, active, activeId])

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
    <WorkspaceContext.Provider value={{ workspaces, active, setActive }}>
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
    setActive: setActiveEverywhere,
  }
}
