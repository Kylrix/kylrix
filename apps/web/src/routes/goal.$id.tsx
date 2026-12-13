import { createFileRoute, redirect } from '@tanstack/react-router'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/goal/$id')({
  beforeLoad: async ({ params }) => {
    const user = await getCurrentSession().catch(() => null)
    if (user) {
      throw redirect({ to: '/goals/$id', params: { id: params.id } })
    }
    throw redirect({ to: '/g/$id', params: { id: params.id } })
  },
})
