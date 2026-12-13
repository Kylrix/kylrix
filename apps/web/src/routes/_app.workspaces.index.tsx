import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/workspaces/')({
  beforeLoad: () => {
    throw redirect({ to: '/app' })
  },
})
