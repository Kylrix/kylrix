import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/vault/totp')({
  beforeLoad: () => {
    throw redirect({ to: '/codes' })
  },
})
