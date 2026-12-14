import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/e/$id')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/events/$id', params: { id: params.id } })
  },
})
