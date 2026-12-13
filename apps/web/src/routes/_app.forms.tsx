import { createFileRoute } from '@tanstack/react-router'
import { FileSpreadsheet } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'

export const Route = createFileRoute('/_app/forms')({
  component: FormsPage,
})

function FormsPage() {
  return (
    <>
      <PageHeader
        title="Forms"
        description="Ask the right questions and keep every response in one workspace."
      />
      <EmptyState
        icon={<FileSpreadsheet size={22} />}
        title="No forms yet"
        description="Forms you build will show up here with their responses and live preview."
      />
    </>
  )
}
