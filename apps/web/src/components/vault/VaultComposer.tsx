import { useEffect, useState } from 'react'
import { Eye, EyeOff, Lock, Plus, RotateCcw, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')
import { sealFields, VAULT_ENCRYPTED_FIELDS } from '../../lib/vault-crypto'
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
  const { mek, ensureVaultReadyForUse, requireVaultUnlocked } = useVaultSession()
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
      : username.trim() ||
        (type === 'card' ? cardholderName.trim() : '') ||
        url.trim() ||
        notes.trim()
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
      setCustomFields([{ id: crypto.randomUUID(), label: '', value: '' }])
    }
  }

  const addCustomField = () => {
    setCustomFields((rows) => [
      ...rows,
      { id: crypto.randomUUID(), label: '', value: '' },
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
    requireVaultUnlocked('Unlock your vault to save a new item', async (activeMek) => {
      setBusy(true)
      setError(null)
      try {
        const customPayload = customFields
          .map((field) => ({ id: field.id, label: field.label.trim(), value: field.value }))
          .filter((field) => field.label || field.value.trim())
        const { encryptedFields, wrappedDek } = await sealFields(
          {
            name,
            username,
            password,
            url,
            notes,
            customFields: customPayload.length > 0 ? JSON.stringify(customPayload) : '',
            cardNumber: type === 'card' ? cardNumber : '',
            cardholderName: type === 'card' ? cardholderName : '',
            cardExpiry: type === 'card' ? cardExpiry : '',
            cardCVV: type === 'card' ? cardCVV : '',
            cardPIN: type === 'card' ? cardPIN : '',
          },
          VAULT_ENCRYPTED_FIELDS,
          activeMek,
        )
        const metadata = JSON.stringify({
          itemType: type,
          dek: wrappedDek,
          isPublic: false,
          isGuest: false,
          isShared: false,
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
          type,
          name: encryptedFields.name ?? name.trim(),
          fields,
          metadata,
          dek: wrappedDek,
          workspaceId: workspaceScopeId(active),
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
      headerActions={
        <button
          type="button"
          onClick={clearAll}
          className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 bg-[var(--ob-surface)] px-2.5 py-1.5 text-xs font-bold text-white transition-all hover:border-red-500/40 hover:text-white"
        >
          <RotateCcw size={13} />
          <span>Clear</span>
        </button>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !name.trim()}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#6366F1] px-3.5 py-2 text-xs font-extrabold text-[var(--ob-on-tone-fill)] transition-all hover:bg-[#5254E8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? 'Saving…' : 'Save item'}
          </button>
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
            placeholder="e.g. GitHub, Company card"
            label="Item name"
            auto={!isManual}
          />
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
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
                        ? 'border-[#10B981]/45 bg-[#10B981]/15 text-white'
                        : 'border-white/10 bg-[var(--ob-canvas)] text-white hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {vaultTypeLabel({ itemType: value })}
                  </button>
                )
              })}
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Username or email</SidebarLabel>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="username@example.com"
              autoComplete="off"
              autoFocus={type !== 'card' && type !== 'note' && type !== 'env'}
              className={SIDEBAR_INPUT_NESTED}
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
                className={`${SIDEBAR_INPUT_NESTED} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white hover:text-white"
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
              className={SIDEBAR_INPUT_NESTED}
            />
          </label>
          {type === 'card' && (
            <div className="grid gap-3 sm:grid-cols-2 sm:col-span-2">
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <SidebarLabel>Card number</SidebarLabel>
                <input
                  value={cardNumber}
                  onChange={(event) => setCardNumber(event.target.value)}
                  placeholder="•••• •••• •••• ••••"
                  autoComplete="off"
                  className={SIDEBAR_INPUT_NESTED}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Cardholder</SidebarLabel>
                <input
                  value={cardholderName}
                  onChange={(event) => setCardholderName(event.target.value)}
                  placeholder="Name on card"
                  autoComplete="off"
                  className={SIDEBAR_INPUT_NESTED}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Expiry</SidebarLabel>
                <input
                  value={cardExpiry}
                  onChange={(event) => setCardExpiry(event.target.value)}
                  placeholder="MM/YY"
                  autoComplete="off"
                  className={SIDEBAR_INPUT_NESTED}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>CVV</SidebarLabel>
                <input
                  value={cardCVV}
                  onChange={(event) => setCardCVV(event.target.value)}
                  placeholder="•••"
                  autoComplete="off"
                  className={SIDEBAR_INPUT_NESTED}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>PIN</SidebarLabel>
                <input
                  value={cardPIN}
                  onChange={(event) => setCardPIN(event.target.value)}
                  placeholder="Optional"
                  autoComplete="off"
                  className={SIDEBAR_INPUT_NESTED}
                />
              </label>
            </div>
          )}
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>{type === 'note' ? 'Note content' : 'Notes'}</SidebarLabel>
            <div className="rounded-xl border border-white/10 bg-[var(--ob-canvas)] px-3 py-1 transition-colors focus-within:border-[#10B981]/40">
              <MarkdownEditor
                value={notes}
                onChange={setNotes}
                placeholder={type === 'note' ? 'Write your secure note here...' : 'Optional notes...'}
                minHeight={type === 'note' ? 140 : 80}
              />
            </div>
          </label>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.06] bg-[var(--ob-canvas)] p-3.5">
          <div className="flex items-center justify-between">
            <SidebarLabel>{type === 'env' ? 'Environment variables' : 'Custom fields'}</SidebarLabel>
            <button
              type="button"
              onClick={addCustomField}
              className="flex items-center gap-1 text-[10px] font-mono font-bold tracking-wider text-white uppercase transition-colors hover:text-white"
            >
              <Plus size={12} />
              <span>Add</span>
            </button>
          </div>
          {customFields.length > 0 ? (
            <div className="flex flex-col gap-2">
              {customFields.map((field) => (
                <div key={field.id} className="flex items-center gap-1.5">
                  <input
                    value={field.label}
                    onChange={(event) =>
                      updateCustomField(field.id, { label: event.target.value })
                    }
                    placeholder={type === 'env' ? 'KEY' : 'Label'}
                    autoFocus={type === 'env' && field.id === customFields[0]?.id}
                    className={`${SIDEBAR_INPUT} flex-1 py-1.5 text-xs`}
                  />
                  <input
                    value={field.value}
                    onChange={(event) =>
                      updateCustomField(field.id, { value: event.target.value })
                    }
                    placeholder="Value"
                    className={`${SIDEBAR_INPUT} flex-1 py-1.5 text-xs`}
                  />
                  <button
                    type="button"
                    onClick={() => removeCustomField(field.id)}
                    aria-label="Remove custom field"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-white hover:border-white/20 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-white">
              {type === 'env'
                ? 'Add each environment variable as a key and value, such as DATABASE_URL.'
                : 'Add extra fields for recovery codes, API keys, or anything else.'}
            </p>
          )}
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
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
    onClose,
    render: (api) => (
      <VaultComposerContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        onSaved={onSaved}
      />
    ),
  })
  return null
}

