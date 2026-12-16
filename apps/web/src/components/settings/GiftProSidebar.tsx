import { useState } from 'react'
import { ArrowRight, Gift } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { resolveGiftRecipient } from '../../server/billing'

const ACCENT = '#6366F1'

export function GiftProSidebar({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  useSidebarPanel(open, {
    key: 'gift-pro',
    width: 440,
    presentation: 'bottom',
    mobileHeight: 56,
    onClose,
    render: (api) => <GiftProContent api={api} />,
  })
  return null
}

function GiftProContent({ api }: { api: SidebarLayerApi }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const value = query.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await resolveGiftRecipient({ data: { query: value } })
      if (!result.ok) {
        setError(result.error)
        return
      }
      await navigate({
        to: '/billing/checkout',
        search: {
          planId: 'PRO_MONTH',
          months: '1',
          giftRecipientId: result.userId,
          giftRecipientName: result.name,
        },
      })
      api.close()
    } catch {
      setError('Could not find that recipient. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Gift size={15} />}
      accent={ACCENT}
      title="Gift Pro access"
      subtitle="Put Pro features on another account for a month"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void submit()}
            disabled={busy || !query.trim()}
            accent={ACCENT}
            className="flex-[1.4]"
          >
            {busy ? 'Finding recipient…' : 'Continue to checkout'}
            {!busy && <ArrowRight size={14} />}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Recipient username or user ID</SidebarLabel>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setError(null)
            }}
            placeholder="e.g. janesmith or user ID"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>
        <p className="text-xs leading-5 font-medium text-white/45">
          We will check the account first, then take you to checkout to complete the gift. The
          recipient gets Pro features for one month.
        </p>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
