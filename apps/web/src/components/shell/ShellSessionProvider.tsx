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
import { rememberKnownAccount } from '../../lib/multi-account'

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

  const currentUserId = state.user?.id ?? null
  const currentUserEmail = state.user?.email ?? null
  const currentUserName = state.user?.name ?? null
  const currentUserImage = state.user?.image ?? null

  useEffect(() => {
    if (typeof window === 'undefined' || !currentUserId) return
    rememberKnownAccount({
      id: currentUserId,
      email: currentUserEmail,
      name: currentUserName,
      image: currentUserImage,
    })
  }, [currentUserId, currentUserEmail, currentUserName, currentUserImage])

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
    window.addEventListener('kylrix:auth:account-switched', forceRefresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('kylrix:auth:login', forceRefresh)
      window.removeEventListener('kylrix:auth:logout', forceRefresh)
      window.removeEventListener('kylrix:auth:account-switched', forceRefresh)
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
