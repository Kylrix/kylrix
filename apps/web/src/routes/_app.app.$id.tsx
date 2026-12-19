import { staticPageHead } from '../lib/site-meta'
import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { getCurrentSession } from '../server/session'
import { getShellState } from '../lib/local-first/shell-store'
import { useShellSession } from '../components/shell/ShellSessionProvider'

export const Route = createFileRoute('/_app/app/$id')({
  head: () => staticPageHead('app'),
  loader: async () => {
    if (typeof window !== 'undefined') {
      return { userId: getShellState()?.user?.id ?? null }
    }
    const user = await getCurrentSession().catch(() => null)
    return { userId: user?.id ?? null }
  },
  component: AppWorkspaceDeepLink,
})

function AppWorkspaceDeepLink() {
  const { id } = Route.useParams()
  const { userId: loaderUserId } = Route.useLoaderData()
  const shell = useShellSession()
  const userId = shell.user?.id ?? loaderUserId
  const { workspaces, setActive } = useWorkspace()
  const navigate = useNavigate()

  useEffect(() => {
    if (id === userId) {
      setActive(null)
      void navigate({ to: '/ideas', replace: true })
      return
    }
    if (workspaces.length === 0) return
    if (workspaces.some((workspace) => workspace.id === id)) {
      setActive(id)
      void navigate({ to: '/ideas', replace: true })
      return
    }
    void navigate({ to: '/workspaces', replace: true })
  }, [id, userId, workspaces, setActive, navigate])

  return (
    <div className="flex items-center justify-center py-16 text-[var(--ob-text-subtle)]">
      <Loader2 size={18} className="animate-spin" />
    </div>
  )
}
