import { createFileRoute } from '@tanstack/react-router'
import { Target } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'

export const Route = createFileRoute('/_app/goals')({
  component: GoalsPage,
})

function GoalsPage() {
  return (
    <>
      <PageHeader
        title="Goals"
        description="Turn intentions into tracked work with clear status and owners."
      />
      <EmptyState
        icon={<Target size={22} />}
        title="No goals yet"
        description="Goals you create will appear here with their progress and status."
      />
    </>
  )
}
