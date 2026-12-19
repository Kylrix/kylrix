import { staticPageHead } from '../lib/site-meta'
import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/pair/$code')({
  head: ({ params }) => staticPageHead('pair', `/pair/${params.code}`),
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/pair', search: { code: params.code } })
  },
})
