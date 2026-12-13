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

function AppLayout() {
  const { user, workspaces, unread } = Route.useLoaderData()
  return (
    <WorkspaceProvider workspaces={workspaces}>
      <AppShell user={user} unread={unread} />
    </WorkspaceProvider>
  )
}
