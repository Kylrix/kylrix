import { purgeLocalWorkspaceData, readCache, writeCache } from '../offline/store'
import { listNotifications } from '../../server/notifications'
import type { Notification } from '../../server/notifications'
import { getCurrentSession } from '../../server/session'
import type { SessionUser } from '../../server/session'
import { listWorkspaces } from '../../server/workspaces'
import type { Workspace } from '../../server/workspaces'
import { LOCAL_FIRST_TTL_MS } from './freshness'
import { queuePreferencePatch } from '../preference-sync'
import { ACTIVE_WORKSPACE_PREFERENCE_KEY } from '../preferences'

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
let queuedForceRefresh: Promise<void> | null = null
let lastRefreshAt = 0
let shellSyncedAt = 0
const listeners = new Set<Listener>()

function emitShell(): void {
  for (const listener of listeners) listener()
}

function sameShell(a: ShellState, b: ShellState): boolean {
  if (a === b) return true
  const aWorkspaces = Array.isArray(a.workspaces) ? a.workspaces : []
  const bWorkspaces = Array.isArray(b.workspaces) ? b.workspaces : []
  const aNotifications = Array.isArray(a.notifications) ? a.notifications : []
  const bNotifications = Array.isArray(b.notifications) ? b.notifications : []
  return (
    a.user?.id === b.user?.id &&
    a.user?.name === b.user?.name &&
    a.user?.email === b.user?.email &&
    a.user?.username === b.user?.username &&
    a.user?.image === b.user?.image &&
    a.user?.locked === b.user?.locked &&
    aWorkspaces.length === bWorkspaces.length &&
    aNotifications.length === bNotifications.length &&
    JSON.stringify(aWorkspaces) === JSON.stringify(bWorkspaces) &&
    JSON.stringify(aNotifications) === JSON.stringify(bNotifications)
  )
}

function arrayOr<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function normalizeShell(state: ShellState | null | undefined): ShellState {
  return {
    user: state?.user ?? null,
    workspaces: arrayOr<Workspace>(state?.workspaces),
    notifications: arrayOr<Notification>(state?.notifications),
  }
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
  const safeState = normalizeShell(state)
  if (!safeState.user) {
    shellSyncedAt = 0
  } else if (typeof syncedAt === 'number' && Number.isFinite(syncedAt) && syncedAt > 0) {
    shellSyncedAt = syncedAt
  }
  if (currentShell && sameShell(currentShell, safeState)) {
    currentShell = { ...currentShell, ...safeState }
    return
  }
  currentShell = safeState
  emitShell()
}

export function updateShell(patch: Partial<ShellState>): void {
  if (typeof window === 'undefined') return
  const base: ShellState = currentShell ?? { user: null, workspaces: [], notifications: [] }
  const next = normalizeShell({ ...base, ...patch })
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
    const snapshot = arrayOr<ShellSnapshot>(cached).at(0)
    if (!snapshot) return null
    return {
      user: snapshot.user ?? null,
      workspaces: arrayOr<Workspace>(snapshot.workspaces),
      notifications: arrayOr<Notification>(cachedNotifications),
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
  if (inflightRefresh) {
    if (!force) return inflightRefresh
    if (!queuedForceRefresh) {
      queuedForceRefresh = inflightRefresh
        .catch(() => undefined)
        .then(() => refreshShell({ force: true }))
        .finally(() => {
          queuedForceRefresh = null
        })
    }
    return queuedForceRefresh
  }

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
      const value = workspacesResult.value
      workspaces = Array.isArray(value) ? value : prior.workspaces
    }

    if (notificationsResult.status === 'fulfilled') {
      anyFulfilled = true
      const value = notificationsResult.value
      notifications =
        sessionResult.status === 'fulfilled' && !sessionResult.value
          ? []
          : Array.isArray(value)
            ? value
            : prior.notifications
    }

    if (anyFulfilled) {
      const sameUser = Boolean(
        prior.user?.id && user?.id && prior.user.id === user.id,
      )
      const removedWorkspaceIds = sameUser && workspacesResult.status === 'fulfilled'
        ? prior.workspaces
            .map((workspace) => workspace.id)
            .filter((id) => !workspaces.some((workspace) => workspace.id === id))
        : []
      if (sessionResult.status === 'fulfilled' && !sessionResult.value) {
        workspaces = []
        notifications = []
      }
      if (!sessionFailed) {
        lastRefreshAt = Date.now()
        shellSyncedAt = user ? lastRefreshAt : 0
      }
      updateShell({ user, workspaces, notifications })
      await persistShellCache(currentShell ?? { user, workspaces, notifications })
      if (sessionFailed) return
      if (removedWorkspaceIds.length > 0) {
        const storedActive =
          typeof window === 'undefined'
            ? null
            : (() => {
                try {
                  return window.localStorage.getItem('kylrix_active_workspace')
                } catch {
                  return null
                }
              })()
        for (const workspaceId of removedWorkspaceIds) {
          await purgeLocalWorkspaceData(workspaceId)
        }
        if (
          storedActive &&
          removedWorkspaceIds.includes(storedActive) &&
          user?.id &&
          typeof window !== 'undefined'
        ) {
          try {
            window.localStorage.removeItem('kylrix_active_workspace')
          } catch {
            /* storage unavailable */
          }
          window.dispatchEvent(new CustomEvent('kylrix:active-workspace-changed'))
          queuePreferencePatch(user.id, { [ACTIVE_WORKSPACE_PREFERENCE_KEY]: null })
        }
      }
    } else {
      const cached = await readShellCache()
      if (cached) updateShell(cached)
    }
  })().finally(() => {
    inflightRefresh = null
  })

  return inflightRefresh
}
