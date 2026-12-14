import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/f/$id')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/form/$id', params: { id: params.id } })
  },
})
