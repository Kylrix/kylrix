import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/g/$id')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/goal/$id', params: { id: params.id } })
  },
})
