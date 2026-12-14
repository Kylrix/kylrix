import { useState } from 'react'
import { Eye, EyeOff, Lock, Plus, RotateCcw, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { createVaultSecret } from '../../server/vault'
import { sealFields, VAULT_ENCRYPTED_FIELDS } from '../../lib/vault-crypto'
import { saveLocalVaultItem } from '../../lib/offline/vault-store'
import type { LocalVaultItem } from '../../lib/offline/vault-store'
import { vaultTypeLabel } from '../../lib/vault-display'
import { useVaultSession } from './VaultSession'

const VAULT_TYPES = ['login', 'password', 'card', 'note', 'api_key'] as const
type VaultType = (typeof VAULT_TYPES)[number]

type DraftCustomField = { id: string; label: string; value: string }

function VaultComposerContent({
  api,
  offline,
  onSaved,
}: {
  api: SidebarLayerApi
  offline: boolean
  onSaved?: () => void
}) {
  const { mek } = useVaultSession()
  const [type, setType] = useState<VaultType>('login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [customFields, setCustomFields] = useState<DraftCustomField[]>([])
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearAll = () => {
    setType('login')
    setName('')
    setUsername('')
    setPassword('')
    setUrl('')
    setNotes('')
    setCustomFields([])
    setError(null)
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

  const submit = async () => {
    if (busy) return
    if (!mek) {
      setError('Unlock your vault first')
      return
    }
    if (!name.trim()) {
      setError('Give the item a name')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const customPayload = customFields
        .map((field) => ({ label: field.label.trim(), value: field.value }))
        .filter((field) => field.label || field.value)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name,
          username,
          password,
          url,
          notes,
          customFields: customPayload.length > 0 ? JSON.stringify(customPayload) : '',
        },
        VAULT_ENCRYPTED_FIELDS,
        mek,
      )
      const metadata = JSON.stringify({ itemType: type, dek: wrappedDek })
      const fields = {
        username: encryptedFields.username ?? null,
        password: encryptedFields.password ?? null,
        url: encryptedFields.url ?? null,
        notes: encryptedFields.notes ?? null,
        customFields: encryptedFields.customFields ?? null,
      }
      try {
        if (offline) throw new Error('offline')
        await createVaultSecret({
          data: {
            type,
            title: encryptedFields.name ?? name.trim(),
            metadata,
            fields,
          },
        })
      } catch {
        const pending: LocalVaultItem = {
          id: crypto.randomUUID(),
          type,
          itemType: type,
          storageVersion: 2,
          workspaceId: null,
          updatedAt: new Date().toISOString(),
          name: encryptedFields.name ?? name.trim(),
          username: fields.username,
          password: fields.password,
          url: fields.url,
          notes: fields.notes,
          customFields: fields.customFields,
          cardNumber: null,
          cardholderName: null,
          cardExpiry: null,
          cardCVV: null,
          cardPIN: null,
          dek: wrappedDek,
          localOnly: true,
          pendingKind: 'create',
          pendingType: type,
          pendingMetadata: metadata,
        }
        await saveLocalVaultItem(pending)
      }
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      onSaved?.()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the item')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Lock size={15} />}
      accent="#10B981"
      title="New Secret"
      subtitle={offline ? 'Saves on this device' : 'Encrypted on this device before saving'}
      onClose={() => api.close()}
      headerActions={
        <button
          type="button"
          onClick={clearAll}
          className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 px-2.5 py-1.5 text-xs font-bold text-red-400 transition-all hover:bg-white/5 hover:text-red-300"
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
            onClick={() => void submit()}
            disabled={busy || !mek || !name.trim()}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#6366F1] px-3.5 py-2 text-xs font-extrabold text-white transition-all hover:bg-[#5254E8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? 'Saving…' : 'Save item'}
          </button>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Item name</SidebarLabel>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. GitHub, Company card"
              autoFocus
              maxLength={200}
              className={SIDEBAR_INPUT}
            />
          </label>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Type</SidebarLabel>
            <div className="flex flex-wrap gap-1.5">
              {VAULT_TYPES.map((value) => {
                const active = type === value
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setType(value)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                      active
                        ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                        : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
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
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white/40 hover:text-white"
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
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>{type === 'note' ? 'Note content' : 'Notes'}</SidebarLabel>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={type === 'note' ? 'Write your secure note here...' : 'Optional notes...'}
              rows={type === 'note' ? 6 : 3}
              className={SIDEBAR_TEXTAREA}
            />
          </label>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.06] bg-[#0A0908] p-3.5">
          <div className="flex items-center justify-between">
            <SidebarLabel>Custom fields</SidebarLabel>
            <button
              type="button"
              onClick={addCustomField}
              className="flex items-center gap-1 text-[10px] font-mono font-bold tracking-wider text-[#10B981] uppercase transition-colors hover:text-[#34D399]"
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
                    placeholder="Label"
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
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/40 hover:bg-white/5 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-white/30">
              Add extra fields for recovery codes, API keys, or anything else.
            </p>
          )}
        </div>

        {!mek && (
          <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-300">
            Unlock your vault before saving a new item.
          </p>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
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
  offline,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  offline: boolean
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'vault-composer',
    width: 520,
    render: (api) => (
      <VaultComposerContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        offline={offline}
        onSaved={onSaved}
      />
    ),
  })
  return null
}
