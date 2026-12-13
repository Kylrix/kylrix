import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/shell/AppShell'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app')({
  loader: () => getCurrentSession(),
  component: AppLayout,
})

function AppLayout() {
  const user = Route.useLoaderData()
  return <AppShell user={user} />
}
