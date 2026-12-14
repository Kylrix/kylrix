import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { WorkspaceProvider } from '../components/workspace/WorkspaceProvider'
import { readCache, writeCache } from '../lib/offline/store'
import { listNotifications } from '../server/notifications'
import type { Notification } from '../server/notifications'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

type ShellSnapshot = {
  user: Awaited<ReturnType<typeof getCurrentSession>>
  workspaces: Awaited<ReturnType<typeof listWorkspaces>>
}

export const Route = createFileRoute('/_app')({
  loader: async () => {
    try {
      const [user, workspaces, notifications] = await Promise.all([
        getCurrentSession(),
        listWorkspaces(),
        listNotifications(),
      ])
      if (typeof indexedDB !== 'undefined') {
        void writeCache<ShellSnapshot>('shell', [{ user, workspaces }])
        if (user) void writeCache('notifications', notifications)
      }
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
  const { user, workspaces, notifications } = Route.useLoaderData()

  return (
    <WorkspaceProvider workspaces={workspaces}>
      <AppShell user={user} notifications={notifications} />
    </WorkspaceProvider>
  )
}
