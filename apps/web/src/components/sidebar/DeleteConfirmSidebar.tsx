import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'
import {
  SidebarFrame,
  SidebarGhostButton,
} from './SidebarChrome'

export function DeleteConfirmSidebar({
  api,
  title,
  kindLabel,
  onConfirm,
}: {
  api: SidebarLayerApi
  title: string
  kindLabel: string
  onConfirm: () => void | Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not move this item to trash')
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Trash2 size={15} />}
      accent="#EF4444"
      title={`Move ${kindLabel.toLowerCase()} to trash?`}
      subtitle={title}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton disabled={busy} onClick={() => api.close()}>
            Cancel
          </SidebarGhostButton>
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm()}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/15 px-3.5 py-2 text-xs font-extrabold text-red-300 transition-colors hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Trash2 size={13} />
            {busy ? 'Moving…' : 'Move to trash'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
          <p className="text-sm font-semibold text-[var(--ob-text-strong)]">{title}</p>
          <p className="mt-2 text-xs leading-5 text-[var(--ob-text-muted)]">
            This {kindLabel.toLowerCase()} will be moved to Trash. You can restore it from Trash
            within 30 days, after which it is removed permanently.
          </p>
        </div>
        {error && (
          <p className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
