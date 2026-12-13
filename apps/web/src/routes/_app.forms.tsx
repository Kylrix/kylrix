import { createFileRoute, Outlet } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/forms')({
  component: FormsLayout,
})

function FormsLayout() {
  return <Outlet />
}
