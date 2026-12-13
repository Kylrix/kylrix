import { createFileRoute } from '@tanstack/react-router'
import { CalendarDays } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'

export const Route = createFileRoute('/_app/events')({
  component: EventsPage,
})

function EventsPage() {
  return (
    <>
      <PageHeader
        title="Events"
        description="Keep dates, sessions, and reminders on the same timeline as the work."
      />
      <EmptyState
        icon={<CalendarDays size={22} />}
        title="No events yet"
        description="Events you schedule will appear here, in order of when they happen."
      />
    </>
  )
}
