import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/pair/$code')({
  head: () => ({ meta: [{ title: 'Pair a device · Kylrix' }] }),
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/pair', search: { code: params.code } })
  },
})
