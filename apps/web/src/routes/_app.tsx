import { useEffect } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { LockedAccountScreen } from '../components/auth/LockedAccountScreen'
import { ShellSessionProvider, useShellSession } from '../components/shell/ShellSessionProvider'
import { WorkspaceProvider, useWorkspace } from '../components/workspace/WorkspaceProvider'
import { useVaultSession } from '../components/vault/vault-session-context'
import { hydrateOfflineMemory, readCache, readCacheSync } from '../lib/offline/store'
import { getShellState, refreshShell, seedShell } from '../lib/local-first/shell-store'
import type { ShellSnapshot, ShellState } from '../lib/local-first/shell-store'
import { listNotifications } from '../server/notifications'
import type { Notification } from '../server/notifications'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'
import { syncPreferencesFromServer } from '../lib/preference-sync'
import { ensureActiveInbox, hydrateInboxConversationList } from '../lib/local-first/inbox-hydrate'

export const Route = createFileRoute('/_app')({
  ssr: false,
  loader: async (): Promise<ShellState> => {
    if (typeof window !== 'undefined') {
      await hydrateOfflineMemory().catch(() => undefined)
      if (!getShellState()) {
        const entry = readCacheSync<ShellSnapshot>('shell')
        const cached = Array.isArray(entry?.items) ? entry.items[0] : undefined
        if (cached) {
          const notificationItems = readCacheSync<Notification>('notifications')?.items
          const notifications = Array.isArray(notificationItems) ? notificationItems : []
          const savedAt = entry?.savedAt ? Date.parse(entry.savedAt) : 0
          seedShell(
            {
              user: cached.user ?? null,
              workspaces: Array.isArray(cached.workspaces) ? cached.workspaces : [],
              notifications,
            },
            Number.isFinite(savedAt) && savedAt > 0 ? savedAt : undefined,
          )
        }
      }
      const snapshot = getShellState()
      if (snapshot?.user?.id && !snapshot.user.locked) {
        void syncPreferencesFromServer(snapshot.user.id)
      }
      void refreshShell({ throttleMs: 15_000 })
      return snapshot ?? { user: null, workspaces: [], notifications: [] }
    }
    try {
      const user = await getCurrentSession()
      if (user?.locked) {
        return { user, workspaces: [], notifications: [] }
      }
      const [workspaces, notifications] = await Promise.all([
        listWorkspaces(),
        listNotifications(),
      ])
      return {
        user: user ?? null,
        workspaces: Array.isArray(workspaces) ? workspaces : [],
        notifications: Array.isArray(notifications) ? notifications : [],
      }
    } catch {
      const [cached, cachedNotifications] = await Promise.all([
        readCache<ShellSnapshot>('shell'),
        readCache<Notification>('notifications'),
      ])
      const snapshot = Array.isArray(cached) ? cached[0] : undefined
      return {
        user: snapshot?.user ?? null,
        workspaces: Array.isArray(snapshot?.workspaces) ? snapshot.workspaces : [],
        notifications: Array.isArray(cachedNotifications) ? cachedNotifications : [],
      }
    }
  },
  component: AppLayout,
})

function AppLayout() {
  const initial = Route.useLoaderData()
  return (
    <ShellSessionProvider initial={initial}>
      <AppLayoutContent />
    </ShellSessionProvider>
  )
}

function AppLayoutContent() {
  const { user, workspaces, notifications } = useShellSession()

  if (user?.locked) {
    return <LockedAccountScreen user={user} />
  }

  return (
    <WorkspaceProvider workspaces={workspaces} user={user}>
      <WorkspaceKeyBootstrapper />
      <InboxBootstrapper />
      <AppShell user={user} notifications={notifications} />
    </WorkspaceProvider>
  )
}

function InboxBootstrapper() {
  const { user } = useShellSession()
  const { active, defaultWorkspaceName } = useWorkspace()

  useEffect(() => {
    if (!user?.id) return
    const workspaceId = active && !active.isPersonal ? active.id : null
    const cacheKey = workspaceId ? `ws:${workspaceId}` : `me:${user.id}`
    let cancelled = false
    let attempts = 0
    let retryTimer: number | null = null
    const run = async () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
        retryTimer = null
      }
      try {
        await Promise.all([
          ensureActiveInbox({
            cacheKey,
            workspaceId,
            workspaceName: workspaceId ? active?.name ?? defaultWorkspaceName : null,
          }),
          hydrateInboxConversationList(),
        ])
      } catch {
        if (cancelled || attempts >= 3) return
        attempts += 1
        retryTimer = window.setTimeout(() => {
          void run()
        }, 500 * attempts)
      }
    }
    void run()
    const onOnline = () => {
      attempts = 0
      void run()
    }
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      window.removeEventListener('online', onOnline)
    }
  }, [user?.id, active?.id, active?.isPersonal, active?.name, defaultWorkspaceName])

  return null
}

function WorkspaceKeyBootstrapper() {
  const { workspaces } = useWorkspace()
  const { mek, ensureVaultReadyForUse, ensureIdentityKey, ensureWorkspaceKey } = useVaultSession()

  useEffect(() => {
    void ensureVaultReadyForUse()
  }, [ensureVaultReadyForUse])

  useEffect(() => {
    if (!mek) return
    void ensureIdentityKey().catch(() => undefined)
  }, [mek, ensureIdentityKey])

  useEffect(() => {
    if (!mek) return
    for (const workspace of workspaces) {
      if (workspace.keychainScope === false) continue
      void ensureWorkspaceKey(workspace.id).catch(() => undefined)
    }
  }, [mek, workspaces, ensureWorkspaceKey])

  return null
}
