import { createFileRoute } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'

export const Route = createFileRoute('/_app/')({
  component: IdeasPage,
})

function IdeasPage() {
  return (
    <>
      <PageHeader
        title="Ideas"
        description="Capture thoughts, drafts, and decisions while they are still warm."
      />
      <EmptyState
        icon={<FileText size={22} />}
        title="No ideas yet"
        description="Ideas you create will appear here, organized by workspace and filtered by tags."
      />
    </>
  )
}
