import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { WorkspaceProvider } from '../components/workspace/WorkspaceProvider'
import { readCache, writeCache } from '../lib/offline/store'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

type ShellSnapshot = {
  user: Awaited<ReturnType<typeof getCurrentSession>>
  workspaces: Awaited<ReturnType<typeof listWorkspaces>>
}

export const Route = createFileRoute('/_app')({
  loader: async () => {
    try {
      const [user, workspaces] = await Promise.all([getCurrentSession(), listWorkspaces()])
      if (typeof indexedDB !== 'undefined') {
        void writeCache<ShellSnapshot>('shell', [{ user, workspaces }])
      }
      return { user, workspaces }
    } catch {
      const cached = await readCache<ShellSnapshot>('shell')
      return { user: cached[0]?.user ?? null, workspaces: cached[0]?.workspaces ?? [] }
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
