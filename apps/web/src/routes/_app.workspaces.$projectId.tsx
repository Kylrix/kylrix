import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/workspaces/$projectId')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/workspace/$id', params: { id: params.projectId } })
  },
})
