import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/settings/agents')({
  beforeLoad: () => {
    throw redirect({ to: '/settings', search: { tab: 'agents' } })
  },
})
