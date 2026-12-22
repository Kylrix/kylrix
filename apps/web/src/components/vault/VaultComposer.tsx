import { ulid } from '@kylrix/protocol'
import { useEffect, useState } from 'react'
import { Eye, EyeOff, Lock, Plus, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarClearButton,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { sealFields, VAULT_ENCRYPTED_FIELDS } from '../../lib/vault-crypto'
import { workspaceKeyMetadataPatch, workspaceObjectAad } from '../../lib/workspace-keys'
import { buildLocalVaultItem, saveLocalVaultItem } from '../../lib/offline/vault-store'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { vaultTypeLabel } from '../../lib/vault-display'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { useVaultSession } from './VaultSession'

const VAULT_TYPES = ['login', 'password', 'api_key', 'card', 'note', 'env'] as const
type VaultType = (typeof VAULT_TYPES)[number]

type DraftCustomField = { id: string; label: string; value: string }

function VaultComposerContent({
  api,
  onSaved,
}: {
  api: SidebarLayerApi
  onSaved?: () => void
}) {
  const { mek, ensureVaultReadyForUse, requireVaultUnlocked, resolveScopeKey } = useVaultSession()
  const { active } = useWorkspace()
  const [type, setType] = useState<VaultType>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [customFields, setCustomFields] = useState<DraftCustomField[]>([])
  const [cardNumber, setCardNumber] = useState('')
  const [cardholderName, setCardholderName] = useState('')
  const [cardExpiry, setCardExpiry] = useState('')
  const [cardCVV, setCardCVV] = useState('')
  const [cardPIN, setCardPIN] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstEnvKey =
    customFields.map((field) => field.label.trim()).find(Boolean) ??
    notes.match(/(?:^|\n)\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1] ??
    ''
  const autoSource =
    type === 'env'
      ? firstEnvKey
      : type === 'card'
        ? cardholderName.trim() || notes.trim()
        : type === 'note'
          ? notes.trim()
          : username.trim() || url.trim() || notes.trim()
  const {
    title: name,
    visible: titleVisible,
    isManual,
    setTitle: setName,
    resetTitle,
  } = useAutoTitle(autoSource, TITLE_LIMITS.vault)

  useEffect(() => {
    if (!mek) void ensureVaultReadyForUse().catch(() => undefined)
  }, [mek, ensureVaultReadyForUse])

  const clearAll = () => {
    setType('login')
    resetTitle()
    setUsername('')
    setPassword('')
    setUrl('')
    setNotes('')
    setCustomFields([])
    setCardNumber('')
    setCardholderName('')
    setCardExpiry('')
    setCardCVV('')
    setCardPIN('')
    setError(null)
  }

  const selectType = (next: VaultType) => {
    setType(next)
    if (next === 'env' && customFields.length === 0) {
      setCustomFields([{ id: ulid(), label: '', value: '' }])
    }
  }

  const addCustomField = () => {
    setCustomFields((rows) => [
      ...rows,
      { id: ulid(), label: '', value: '' },
    ])
  }

  const updateCustomField = (id: string, patch: Partial<DraftCustomField>) => {
    setCustomFields((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  const removeCustomField = (id: string) => {
    setCustomFields((rows) => rows.filter((row) => row.id !== id))
  }

  const submit = () => {
    if (busy) return
    if (!name.trim()) {
      setError('Give the item a name')
      return
    }
    requireVaultUnlocked('Unlock your vault to save a new item', async () => {
      setBusy(true)
      setError(null)
      try {
        const customPayload = customFields
          .map((field) => ({ id: field.id, label: field.label.trim(), value: field.value }))
          .filter((field) => field.label || field.value.trim())
        const credentialType = type === 'login' || type === 'password' || type === 'api_key'
        const workspaceId = workspaceScopeId(active)
        const keyScopeId = active?.id ?? null
        const itemId = ulid()
        const resolved = await resolveScopeKey(keyScopeId)
        const objectAad =
          resolved.scheme === 'wdek_v1' && resolved.workspaceId && resolved.keyId !== undefined && resolved.epoch !== undefined
            ? workspaceObjectAad({
                workspaceId: resolved.workspaceId,
                objectId: itemId,
                workspaceKeyId: resolved.keyId,
                epoch: resolved.epoch,
              })
            : undefined
        const { encryptedFields, wrappedDek } = await sealFields(
          {
            name,
            username: credentialType ? username : '',
            password: credentialType ? password : '',
            url: credentialType ? url : '',
            notes,
            customFields: customPayload.length > 0 ? JSON.stringify(customPayload) : '',
            cardNumber: type === 'card' ? cardNumber : '',
            cardholderName: type === 'card' ? cardholderName : '',
            cardExpiry: type === 'card' ? cardExpiry : '',
            cardCVV: type === 'card' ? cardCVV : '',
            cardPIN: type === 'card' ? cardPIN : '',
          },
          VAULT_ENCRYPTED_FIELDS,
          resolved.key,
          undefined,
          objectAad,
        )
        const metadata = JSON.stringify({
          itemType: type,
          dek: wrappedDek,
          isPublic: false,
          isGuest: false,
          isShared: false,
          ...workspaceKeyMetadataPatch(resolved),
        })
        const fields = {
          username: encryptedFields.username ?? null,
          password: encryptedFields.password ?? null,
          url: encryptedFields.url ?? null,
          notes: encryptedFields.notes ?? null,
          customFields: encryptedFields.customFields ?? null,
          cardNumber: encryptedFields.cardNumber ?? null,
          cardholderName: encryptedFields.cardholderName ?? null,
          cardExpiry: encryptedFields.cardExpiry ?? null,
          cardCVV: encryptedFields.cardCVV ?? null,
          cardPIN: encryptedFields.cardPIN ?? null,
        }
        const pending = buildLocalVaultItem({
          id: itemId,
          type,
          name: encryptedFields.name ?? name.trim(),
          fields,
          metadata,
          dek: wrappedDek,
          workspaceId,
        })
        await saveLocalVaultItem(pending)
        await enqueuePending('vault', pending.id, 'upsert')
        nudgeSync()
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
        onSaved?.()
        api.close()
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not save the item')
      } finally {
        setBusy(false)
      }
    })
  }

  return (
    <SidebarFrame
      icon={<Lock size={15} />}
      accent="#10B981"
      title="New Secret"
      subtitle="Encrypted on this device before saving"
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
          <SidebarDoneButton
            onClick={submit}
            busy={busy}
            disabled={!name.trim()}
            label="Save item"
            accent="#6366F1"
          />
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="flex flex-col gap-4"
      >
        {titleVisible && (
          <SidebarTitleField
            value={name}
            onChange={setName}
            maxLength={TITLE_LIMITS.vault}
            placeholder="Item name"
            label="Item name"
            auto={!isManual}
          />
        )}

        <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <SidebarLabel>Type</SidebarLabel>
          <div className="flex flex-wrap gap-1.5">
            {VAULT_TYPES.map((value) => {
              const isActive = type === value
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => selectType(value)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                    isActive
                      ? 'border-[#10B981]/50 bg-[#10B981]/15 text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                  }`}
                >
                  {vaultTypeLabel({ itemType: value })}
                </button>
              )
            })}
          </div>
        </div>

        {(type === 'login' || type === 'password' || type === 'api_key') && (
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Username or email</SidebarLabel>
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="username@example.com"
                  autoComplete="off"
                  autoFocus
                  className={SIDEBAR_INPUT}
                />
              </label>
              <div className="flex flex-col gap-1.5">
                <SidebarLabel>Password or secret</SidebarLabel>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="••••••••••••"
                    autoComplete="new-password"
                    className={`${SIDEBAR_INPUT} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white transition-colors hover:bg-[var(--ob-canvas)]"
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <SidebarLabel>Link</SidebarLabel>
                <input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com"
                  type="url"
                  className={SIDEBAR_INPUT}
                />
              </label>
            </div>
          </div>
        )}

        {type === 'card' && (
          <div className="grid gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <SidebarLabel>Card number</SidebarLabel>
              <input
                value={cardNumber}
                onChange={(event) => setCardNumber(event.target.value)}
                placeholder="•••• •••• •••• ••••"
                autoComplete="off"
                className={SIDEBAR_INPUT}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>Cardholder</SidebarLabel>
              <input
                value={cardholderName}
                onChange={(event) => setCardholderName(event.target.value)}
                placeholder="Name on card"
                autoComplete="off"
                autoFocus
                className={SIDEBAR_INPUT}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>Expiry</SidebarLabel>
              <input
                value={cardExpiry}
                onChange={(event) => setCardExpiry(event.target.value)}
                placeholder="MM/YY"
                autoComplete="off"
                className={SIDEBAR_INPUT}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>CVV</SidebarLabel>
              <input
                value={cardCVV}
                onChange={(event) => setCardCVV(event.target.value)}
                placeholder="•••"
                autoComplete="off"
                className={SIDEBAR_INPUT}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>PIN</SidebarLabel>
              <input
                value={cardPIN}
                onChange={(event) => setCardPIN(event.target.value)}
                placeholder="Optional"
                autoComplete="off"
                className={SIDEBAR_INPUT}
              />
            </label>
          </div>
        )}

        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <SidebarLabel>
                {type === 'env' ? 'Environment variables' : 'Custom fields'}
              </SidebarLabel>
              {type === 'env' && (
                <span className="text-[11px] leading-5 text-white">
                  The first variable name becomes the item title.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={addCustomField}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <Plus size={12} />
              <span>Add</span>
            </button>
          </div>
          {customFields.length > 0 ? (
            <div className="flex flex-col gap-2">
              {customFields.map((field) => (
                <div key={field.id} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    value={field.label}
                    onChange={(event) =>
                      updateCustomField(field.id, { label: event.target.value })
                    }
                    placeholder={type === 'env' ? 'KEY' : 'Label'}
                    autoFocus={type === 'env' && field.id === customFields[0]?.id}
                    className={`${SIDEBAR_INPUT} min-w-0 flex-1 font-mono text-xs`}
                  />
                  <input
                    value={field.value}
                    onChange={(event) =>
                      updateCustomField(field.id, { value: event.target.value })
                    }
                    placeholder="Value"
                    className={`${SIDEBAR_INPUT} min-w-0 flex-1 text-xs`}
                  />
                  <button
                    type="button"
                    onClick={() => removeCustomField(field.id)}
                    aria-label="Remove custom field"
                    className="flex h-9 w-9 shrink-0 items-center justify-center self-end rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)] sm:self-auto"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-5 text-white">
              {type === 'env'
                ? 'Add each environment variable as a key and value, such as DATABASE_URL.'
                : 'Add extra fields for recovery codes, API keys, or anything else.'}
            </p>
          )}
        </div>

        <label className="flex flex-col gap-2">
          <SidebarLabel>{type === 'note' ? 'Note content' : 'Notes'}</SidebarLabel>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#10B981]/50">
            <MarkdownEditor
              value={notes}
              onChange={setNotes}
              autoFocus={type === 'note'}
              placeholder={
                type === 'note'
                  ? 'Write your secure note here...'
                  : type === 'env'
                    ? 'Optional notes, or paste lines like KEY=value'
                    : 'Optional notes...'
              }
              minHeight={type === 'note' ? 180 : 80}
            />
          </div>
        </label>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

export function VaultComposer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'vault-composer',
    width: 520,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <VaultComposerContent api={api} onSaved={onSaved} />
    ),
  })
  return null
}

