import { createFileRoute, Outlet } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/vault')({
  component: VaultLayout,
})

function VaultLayout() {
  return <Outlet />
}
