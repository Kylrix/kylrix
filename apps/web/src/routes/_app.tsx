import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { WorkspaceProvider } from '../components/workspace/WorkspaceProvider'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

export const Route = createFileRoute('/_app')({
  loader: async () => {
    try {
      const [user, workspaces] = await Promise.all([getCurrentSession(), listWorkspaces()])
      return { user, workspaces }
    } catch {
      return { user: null, workspaces: [] }
    }
  },
  component: AppLayout,
})

function AppLayout() {
  const { user, workspaces } = Route.useLoaderData()

  return (
    <WorkspaceProvider workspaces={workspaces}>
      <AppShell user={user} />
    </WorkspaceProvider>
  )
}
