import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/login/$code')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/pair', search: { code: params.code } })
  },
})
