import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { WorkspaceProvider } from '../components/workspace/WorkspaceProvider'
import { countUnreadNotifications } from '../server/notifications'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

export const Route = createFileRoute('/_app')({
  loader: async () => {
    const [user, workspaces, unread] = await Promise.all([
      getCurrentSession(),
      listWorkspaces(),
      countUnreadNotifications(),
    ])
    return { user, workspaces, unread }
  },
  component: AppLayout,
})

const UNREAD_POLL_MS = 30_000

function AppLayout() {
  const { user, workspaces, unread } = Route.useLoaderData()
  const userId = user?.id ?? null
  const [unreadCount, setUnreadCount] = useState(unread)

  useEffect(() => {
    setUnreadCount(unread)
  }, [unread])

  useEffect(() => {
    if (!userId) return
    const tick = async () => {
      if (document.hidden) return
      try {
        setUnreadCount(await countUnreadNotifications())
      } catch {
        // keep the last known count; the next tick retries
      }
    }
    const interval = window.setInterval(() => void tick(), UNREAD_POLL_MS)
    const onVisible = () => void tick()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [userId])

  return (
    <WorkspaceProvider workspaces={workspaces}>
      <AppShell user={user} unread={unreadCount} />
    </WorkspaceProvider>
  )
}
