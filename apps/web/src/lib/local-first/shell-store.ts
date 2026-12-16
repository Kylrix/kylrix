import { readCache, writeCache } from '../offline/store'
import { listNotifications } from '../../server/notifications'
import type { Notification } from '../../server/notifications'
import { getCurrentSession } from '../../server/session'
import type { SessionUser } from '../../server/session'
import { listWorkspaces } from '../../server/workspaces'
import type { Workspace } from '../../server/workspaces'
import { LOCAL_FIRST_TTL_MS } from './freshness'

export type ShellSnapshot = {
  user: SessionUser | null
  workspaces: Workspace[]
}

export type ShellState = ShellSnapshot & {
  notifications: Notification[]
}

type Listener = () => void

let currentShell: ShellState | null = null
let inflightRefresh: Promise<void> | null = null
let lastRefreshAt = 0
let shellSyncedAt = 0
const listeners = new Set<Listener>()

function emitShell(): void {
  for (const listener of listeners) listener()
}

function sameShell(a: ShellState, b: ShellState): boolean {
  if (a === b) return true
  return (
    a.user?.id === b.user?.id &&
    a.user?.name === b.user?.name &&
    a.user?.email === b.user?.email &&
    a.user?.username === b.user?.username &&
    a.user?.image === b.user?.image &&
    a.workspaces.length === b.workspaces.length &&
    a.notifications.length === b.notifications.length &&
    JSON.stringify(a.workspaces) === JSON.stringify(b.workspaces) &&
    JSON.stringify(a.notifications) === JSON.stringify(b.notifications)
  )
}

export function getShellState(): ShellState | null {
  return currentShell
}

export function getShellUser(): SessionUser | null {
  return getShellState()?.user ?? null
}

export function subscribeShell(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function seedShell(state: ShellState, syncedAt?: number): void {
  if (typeof window === 'undefined') return
  if (typeof syncedAt === 'number' && Number.isFinite(syncedAt) && syncedAt > 0) {
    shellSyncedAt = syncedAt
  }
  if (currentShell && sameShell(currentShell, state)) {
    currentShell = { ...currentShell, ...state }
    return
  }
  currentShell = state
  emitShell()
}

export function updateShell(patch: Partial<ShellState>): void {
  if (typeof window === 'undefined') return
  const base: ShellState = currentShell ?? { user: null, workspaces: [], notifications: [] }
  const next = { ...base, ...patch }
  if (sameShell(base, next)) return
  currentShell = next
  emitShell()
}

export async function readShellCache(): Promise<ShellState | null> {
  try {
    const [cached, cachedNotifications] = await Promise.all([
      readCache<ShellSnapshot>('shell'),
      readCache<Notification>('notifications'),
    ])
    const snapshot = cached.at(0)
    if (!snapshot) return null
    return {
      user: snapshot.user ?? null,
      workspaces: snapshot.workspaces,
      notifications: cachedNotifications,
    }
  } catch {
    return null
  }
}

export async function persistShellCache(state: ShellState): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    await writeCache<ShellSnapshot>('shell', [
      { user: state.user, workspaces: state.workspaces },
    ])
    await writeCache<Notification>('notifications', state.user ? state.notifications : [])
  } catch {
    /* cache writes are best effort */
  }
}

export async function refreshShell(options?: {
  force?: boolean
  throttleMs?: number
}): Promise<void> {
  if (typeof window === 'undefined') return
  const force = options?.force ?? false
  const throttleMs = options?.throttleMs ?? 0
  if (!force && shellSyncedAt > 0 && Date.now() - shellSyncedAt < LOCAL_FIRST_TTL_MS) return
  if (!force && lastRefreshAt > 0 && Date.now() - lastRefreshAt < throttleMs) return
  if (inflightRefresh) return inflightRefresh

  inflightRefresh = (async () => {
    const prior = currentShell ?? { user: null, workspaces: [], notifications: [] }
    const [sessionResult, workspacesResult, notificationsResult] = await Promise.allSettled([
      getCurrentSession(),
      listWorkspaces(),
      listNotifications(),
    ])

    let user = prior.user
    let workspaces = prior.workspaces
    let notifications = prior.notifications
    let anyFulfilled = false
    let sessionFailed = false

    if (sessionResult.status === 'fulfilled') {
      anyFulfilled = true
      user = sessionResult.value
    } else {
      sessionFailed = true
    }

    if (workspacesResult.status === 'fulfilled') {
      anyFulfilled = true
      workspaces = workspacesResult.value
    }

    if (notificationsResult.status === 'fulfilled') {
      anyFulfilled = true
      notifications = sessionResult.status === 'fulfilled' && !sessionResult.value
        ? []
        : notificationsResult.value
    }

    if (anyFulfilled) {
      if (sessionResult.status === 'fulfilled' && !sessionResult.value) {
        workspaces = []
        notifications = []
      }
      if (!sessionFailed) {
        shellSyncedAt = Date.now()
        lastRefreshAt = shellSyncedAt
      }
      updateShell({ user, workspaces, notifications })
      await persistShellCache(currentShell ?? { user, workspaces, notifications })
      if (sessionFailed) return
    } else {
      const cached = await readShellCache()
      if (cached) updateShell(cached)
    }
  })().finally(() => {
    inflightRefresh = null
  })

  return inflightRefresh
}
