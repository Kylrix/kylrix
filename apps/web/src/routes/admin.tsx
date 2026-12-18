import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { AdminConsole, isAdminSection } from '../components/admin/AdminConsole'
import type { AdminSection } from '../components/admin/AdminConsole'
import { getAdminGate } from '../server/admin'

type AdminSearch = {
  section?: AdminSection
}

export const Route = createFileRoute('/admin')({
  validateSearch: (search: Record<string, unknown>): AdminSearch => ({
    section: isAdminSection(search.section) ? search.section : undefined,
  }),
  head: () => ({
    meta: [
      { title: 'Admin · Kylrix' },
      { name: 'robots', content: 'noindex, nofollow, noarchive' },
      { name: 'googlebot', content: 'noindex, nofollow' },
    ],
  }),
  loader: async () => {
    const gate = await getAdminGate()
    if (gate.state === 'unauthenticated') {
      throw redirect({ to: '/login' })
    }
    if (gate.state === 'forbidden') {
      throw redirect({ to: '/' })
    }
    return { admin: gate.admin }
  },
  component: AdminPage,
})

function AdminPage() {
  const { admin } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const section: AdminSection = search.section ?? 'dashboard'

  const setSection = (next: AdminSection) => {
    void navigate({ to: '/admin', search: { section: next } })
  }

  return <AdminConsole admin={admin} section={section} onSectionChange={setSection} />
}
