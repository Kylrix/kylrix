import { Lock, LockOpen } from 'lucide-react'
import { useVaultSession } from './VaultSession'

/**
 * Compact locked-state prompt. Never renders a password input inline: all
 * credential entry happens inside the Sudo right sidebar.
 */
export function VaultUnlock({
  reason,
  onUnlock,
}: {
  keychain?: unknown
  reason?: string
  onUnlock?: () => void
}) {
  const { requestSudo, isUnlocked } = useVaultSession()
  if (isUnlocked) return null
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)]">
          <Lock size={16} />
        </div>
        <div>
          <p className="text-sm font-semibold text-[var(--ob-text-strong)]">Vault is locked</p>
          <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
            {reason || 'Unlock it from the side panel to view and edit your saved items.'}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() =>
          requestSudo({
            reason: reason || 'Unlock your vault to continue.',
            onSuccess: onUnlock,
          })
        }
        className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
      >
        <LockOpen size={15} />
        Unlock vault
      </button>
    </div>
  )
}
