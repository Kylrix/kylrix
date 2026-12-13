import { createFileRoute } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'

export const Route = createFileRoute('/_app/vault/totp')({
  component: TotpPage,
})

function TotpPage() {
  return (
    <>
      <PageHeader
        title="TOTPs"
        description="One-time codes generated on this device, never on a server."
      />
      <EmptyState
        icon={<ShieldCheck size={22} />}
        title="No authenticators yet"
        description="TOTP entries you add will appear here with live codes and backup details."
      />
    </>
  )
}
