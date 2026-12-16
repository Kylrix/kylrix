import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { ShellSessionProvider, useShellSession } from '../components/shell/ShellSessionProvider'
import { WorkspaceProvider } from '../components/workspace/WorkspaceProvider'
import { hydrateOfflineMemory, readCache, readCacheSync } from '../lib/offline/store'
import { getShellState, refreshShell, seedShell } from '../lib/local-first/shell-store'
import type { ShellSnapshot, ShellState } from '../lib/local-first/shell-store'
import { listNotifications } from '../server/notifications'
import type { Notification } from '../server/notifications'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

export const Route = createFileRoute('/_app')({
  ssr: false,
  loader: async (): Promise<ShellState> => {
    if (typeof window !== 'undefined') {
      await hydrateOfflineMemory().catch(() => undefined)
      if (!getShellState()) {
        const entry = readCacheSync<ShellSnapshot>('shell')
        const cached = entry?.items[0]
        if (cached) {
          const notifications =
            readCacheSync<Notification>('notifications')?.items ?? []
          const savedAt = entry?.savedAt ? Date.parse(entry.savedAt) : 0
          seedShell(
            {
              user: cached.user ?? null,
              workspaces: cached.workspaces ?? [],
              notifications,
            },
            Number.isFinite(savedAt) ? savedAt : undefined,
          )
        }
      }
      const snapshot = getShellState()
      void refreshShell({ throttleMs: 15_000 })
      return snapshot ?? { user: null, workspaces: [], notifications: [] }
    }
    try {
      const [user, workspaces, notifications] = await Promise.all([
        getCurrentSession(),
        listWorkspaces(),
        listNotifications(),
      ])
      return { user, workspaces, notifications }
    } catch {
      const [cached, cachedNotifications] = await Promise.all([
        readCache<ShellSnapshot>('shell'),
        readCache<Notification>('notifications'),
      ])
      return {
        user: cached[0]?.user ?? null,
        workspaces: cached[0]?.workspaces ?? [],
        notifications: cachedNotifications,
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

  return (
    <WorkspaceProvider workspaces={workspaces} user={user}>
      <AppShell user={user} notifications={notifications} />
    </WorkspaceProvider>
  )
}
