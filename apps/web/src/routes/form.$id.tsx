import { createFileRoute, redirect } from '@tanstack/react-router'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/form/$id')({
  beforeLoad: async ({ params }) => {
    const user = await getCurrentSession().catch(() => null)
    if (user) {
      throw redirect({ to: '/forms/$id', params: { id: params.id } })
    }
    throw redirect({ to: '/f/$id', params: { id: params.id } })
  },
})
