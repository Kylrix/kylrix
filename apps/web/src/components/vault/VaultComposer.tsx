import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, Lock, Plus, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import { sealFields, VAULT_ENCRYPTED_FIELDS } from '../../lib/vault-crypto'
import { workspaceKeyMetadataPatch, workspaceObjectAadsForKey } from '../../lib/workspace-keys'
import { buildLocalVaultItem, deleteLocalVaultItem, saveLocalVaultItem } from '../../lib/offline/vault-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { vaultTypeLabel } from '../../lib/vault-display'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { useVaultSession } from './vault-session-context'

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
  const { mek, ensureVaultReadyForUse, resolveScopeKey } = useVaultSession()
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
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const itemIdRef = useRef(ulid())
  const notifiedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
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
  const valuesRef = useRef({
    type, name, username, password, url, notes, customFields, cardNumber, cardholderName,
    cardExpiry, cardCVV, cardPIN,
  })
  valuesRef.current = {
    type, name, username, password, url, notes, customFields, cardNumber, cardholderName,
    cardExpiry, cardCVV, cardPIN,
  }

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
    setSaved(false)
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    dirtyRef.current = false
    const draftId = itemIdRef.current
    itemIdRef.current = ulid()
    notifiedRef.current = false
    void deleteLocalVaultItem(draftId).catch(() => undefined)
    void cancelPending('vault', draftId).catch(() => undefined)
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

  const persistDraft = async (typing = true) => {
    const v = valuesRef.current
    const hasContent = Boolean(
      v.name.trim() ||
        v.username.trim() ||
        v.password.trim() ||
        v.url.trim() ||
        v.notes.trim() ||
        v.cardNumber.trim() ||
        v.cardholderName.trim() ||
        v.cardExpiry.trim() ||
        v.cardCVV.trim() ||
        v.cardPIN.trim() ||
        v.customFields.some((field) => field.label.trim() || field.value.trim()),
    )
    if (!hasContent || savingRef.current) {
      dirtyRef.current = false
      return
    }
    const activeMek = mek ?? (await ensureVaultReadyForUse().catch(() => null))
    if (!activeMek) {
      dirtyRef.current = false
      setError('Unlock your vault to autosave secrets')
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      const customPayload = v.customFields
        .map((field) => ({ id: field.id, label: field.label.trim(), value: field.value }))
        .filter((field) => field.label || field.value.trim())
      const credentialType = v.type === 'login' || v.type === 'password' || v.type === 'api_key'
      const workspaceId = workspaceScopeId(active)
      const keyScopeId = active?.id ?? null
      const itemId = itemIdRef.current
      const resolved = await resolveScopeKey(keyScopeId)
      const aads = workspaceObjectAadsForKey(resolved, itemId, 2)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name: v.name,
          username: credentialType ? v.username : '',
          password: credentialType ? v.password : '',
          url: credentialType ? v.url : '',
          notes: v.notes,
          customFields: customPayload.length > 0 ? JSON.stringify(customPayload) : '',
          cardNumber: v.type === 'card' ? v.cardNumber : '',
          cardholderName: v.type === 'card' ? v.cardholderName : '',
          cardExpiry: v.type === 'card' ? v.cardExpiry : '',
          cardCVV: v.type === 'card' ? v.cardCVV : '',
          cardPIN: v.type === 'card' ? v.cardPIN : '',
        },
        VAULT_ENCRYPTED_FIELDS,
        resolved.key,
        undefined,
        aads?.dataAad,
        aads?.dekAad,
      )
      const metadata = JSON.stringify({
        itemType: v.type,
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
        type: v.type,
        name: encryptedFields.name ?? v.name.trim(),
        fields,
        metadata,
        dek: wrappedDek,
        workspaceId,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', pending.id, 'upsert', { typing })
      nudgeSync({ typing })
      if (!notifiedRef.current) {
        notifiedRef.current = true
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
        onSaved?.()
      }
      setError(null)
      setSaved(true)
      dirtyRef.current = false
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the item')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const hasContent = Boolean(
      name.trim() ||
        username.trim() ||
        password.trim() ||
        url.trim() ||
        notes.trim() ||
        cardNumber.trim() ||
        cardholderName.trim() ||
        cardExpiry.trim() ||
        cardCVV.trim() ||
        cardPIN.trim() ||
        customFields.some((field) => field.label.trim() || field.value.trim()),
    )
    if (!hasContent) return
    dirtyRef.current = true
    setSaved(false)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 700)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [
    type,
    name,
    username,
    password,
    url,
    notes,
    customFields,
    cardNumber,
    cardholderName,
    cardExpiry,
    cardCVV,
    cardPIN,
  ])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (dirtyRef.current) void persistRef.current(false)
    }
  }, [])

  return (
    <SidebarFrame
      icon={<Lock size={15} />}
      accent="#10B981"
      title="New Secret"
      subtitle="Encrypted on this device before saving"
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectSessionActions
            kind="vault"
            id={itemIdRef.current}
            title={name.trim() || 'Untitled secret'}
            workspaceId={workspaceScopeId(active) ?? null}
          />
          <SidebarClearButton onClick={clearAll} disabled={saving} />
        </div>
      }
      footer={
        <span className="font-mono text-[10px] text-white">
          {saving ? 'Saving…' : saved ? 'Saved automatically' : 'Changes save automatically'}
        </span>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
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

