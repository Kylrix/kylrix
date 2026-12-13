import { createContext, useContext, useEffect, useState } from 'react'
import type { Workspace } from '../../server/workspaces'

const STORAGE_KEY = 'kylrix_active_workspace'

type WorkspaceContextValue = {
  workspaces: Workspace[]
  active: Workspace | null
  setActive: (id: string | null) => void
}

const WorkspaceContext = createContext<WorkspaceContextValue>({
  workspaces: [],
  active: null,
  setActive: () => {},
})

export function WorkspaceProvider({
  workspaces,
  children,
}: {
  workspaces: Workspace[]
  children: React.ReactNode
}) {
  const [activeId, setActiveId] = useState<string | null>(null)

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

  const setActive = (id: string | null) => {
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
    setActiveId(id)
  }

  return (
    <WorkspaceContext.Provider value={{ workspaces, active, setActive }}>
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspace() {
  return useContext(WorkspaceContext)
}
