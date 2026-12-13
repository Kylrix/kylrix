import { createFileRoute } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'

export const Route = createFileRoute('/_app/vault/')({
  component: VaultPage,
})

function VaultPage() {
  return (
    <>
      <PageHeader
        title="Vault"
        description="Secrets stay encrypted on your device. Nothing readable leaves it."
      />
      <EmptyState
        icon={<Lock size={22} />}
        title="No items yet"
        description="Vault items you save will appear here, grouped by folder and tag."
      />
    </>
  )
}
