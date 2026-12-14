import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import {
  getShellState,
  persistShellCache,
  refreshShell,
  seedShell,
  subscribeShell,
} from '../../lib/local-first/shell-store'
import type { ShellState } from '../../lib/local-first/shell-store'

const ShellContext = createContext<ShellState | null>(null)

export function ShellSessionProvider({
  initial,
  children,
}: {
  initial: ShellState
  children: ReactNode
}) {
  if (typeof window !== 'undefined' && !getShellState()) {
    seedShell(initial)
  }
  const initialRef = useRef(initial)
  const state = useSyncExternalStore(
    subscribeShell,
    () => getShellState() ?? initialRef.current,
    () => initialRef.current,
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!getShellState()) seedShell(initialRef.current)
    void persistShellCache(getShellState() ?? initialRef.current)
    void refreshShell({ throttleMs: 5_000 })
    const forceRefresh = () => {
      void refreshShell({ force: true })
    }
    const onOnline = () => forceRefresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshShell({ throttleMs: 15_000 })
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('kylrix:auth:login', forceRefresh)
    window.addEventListener('kylrix:auth:logout', forceRefresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('kylrix:auth:login', forceRefresh)
      window.removeEventListener('kylrix:auth:logout', forceRefresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return <ShellContext.Provider value={state}>{children}</ShellContext.Provider>
}

export function useShellSession(): ShellState {
  const context = useContext(ShellContext)
  if (context) return context
  return getShellState() ?? { user: null, workspaces: [], notifications: [] }
}
