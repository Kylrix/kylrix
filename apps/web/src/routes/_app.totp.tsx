import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/totp')({
  beforeLoad: () => {
    throw redirect({ to: '/codes' })
  },
})
