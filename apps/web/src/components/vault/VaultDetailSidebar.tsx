import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  GlobeLock,
  Lock,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { MarkdownContent } from '../markdown/MarkdownContent'
import {
  SIDEBAR_INPUT,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarIconAction,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { VaultUnlock } from './VaultUnlock'
import { useVaultSession } from './VaultSession'
import { readCache } from '../../lib/offline/store'
import {
  buildPendingVaultDelete,
  buildPendingVaultUpdate,
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
} from '../../lib/offline/vault-store'
import {
  encodeDekFragment,
  sealFields,
  unsealVaultRow,
  unwrapDekBase64,
  VAULT_ENCRYPTED_FIELDS,
} from '../../lib/vault-crypto'
import type { UnsealedVaultItem } from '../../lib/vault-crypto'
import { customFieldPairs, vaultTypeLabel } from '../../lib/vault-display'
import { getVaultKeychain, getVaultSecrets } from '../../server/vault'
import type { VaultKeychainEntry, VaultSecretRow } from '../../server/vault'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'

type VaultView = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
}

type VaultDraft = {
  name: string
  username: string
  password: string
  url: string
  notes: string
  cardNumber: string
  cardholderName: string
  cardExpiry: string
  cardCVV: string
  cardPIN: string
}

function FieldRow({
  label,
  value,
  secret = false,
}: {
  label: string
  value: string
  secret?: boolean
}) {
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="flex items-start gap-2 rounded-xl border border-white/[0.08] bg-[#0A0908] px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] font-bold tracking-widest text-white/35 uppercase">
          {label}
        </p>
        <p className="mt-0.5 font-mono text-sm break-all text-white">
          {secret && !revealed ? '•'.repeat(Math.min(value.length, 16)) : value}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {secret && (
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            aria-label={revealed ? `Hide ${label}` : `Show ${label}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/5 hover:text-white"
          >
            {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copy ${label}`}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/5 hover:text-white"
        >
          {copied ? <Check size={13} className="text-[#10B981]" /> : <Copy size={13} />}
        </button>
      </div>
    </div>
  )
}

function draftFrom(fields: UnsealedVaultItem | null): VaultDraft {
  return {
    name: fields?.name ?? '',
    username: fields?.username ?? '',
    password: fields?.password ?? '',
    url: fields?.url ?? '',
    notes: fields?.notes ?? '',
    cardNumber: fields?.cardNumber ?? '',
    cardholderName: fields?.cardholderName ?? '',
    cardExpiry: fields?.cardExpiry ?? '',
    cardCVV: fields?.cardCVV ?? '',
    cardPIN: fields?.cardPIN ?? '',
  }
}

export function VaultDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { mek, setMek } = useVaultSession()
  const [row, setRow] = useState<VaultView | null>(null)
  const [fields, setFields] = useState<UnsealedVaultItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [keychain, setKeychain] = useState<VaultKeychainEntry[]>([])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<VaultDraft>(() => draftFrom(null))
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: VaultView | null = null
      try {
        const rows = await listLocalVaultItems()
        local = rows.find((item) => item.id === id) ?? null
      } catch {
        local = null
      }
      if (isCancelled()) return
      if (local?.pendingKind === 'delete') {
        setLoading(false)
        return
      }
      let remote: VaultSecretRow | null = null
      if (!local || !local.localOnly) {
        try {
          const rows = await getVaultSecrets()
          remote = rows.find((item) => item.id === id) ?? null
        } catch {
          remote = null
        }
      }
      if (isCancelled()) return
      let next: VaultView | null = local ?? remote
      if (!next) {
        const cached = await readCache<VaultSecretRow>('vault:secrets').catch(() => [])
        next = cached.find((item) => item.id === id) ?? null
      }
      if (isCancelled()) return
      setRow(next)
      if (next && mek) {
        try {
          const unsealed = await unsealVaultRow({ ...next }, mek)
          if (isCancelled()) return
          setFields(unsealed)
        } catch {
          if (isCancelled()) return
          setFields(null)
        }
      } else {
        setFields(null)
      }
      if (isCancelled()) return
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id, mek])

  useEffect(() => {
    if (mek) return
    const state = { cancelled: false }
    void (async () => {
      let chain: VaultKeychainEntry[] = []
      try {
        chain = await getVaultKeychain()
      } catch {
        chain = await readCache<VaultKeychainEntry>('vault:keychain').catch(() => [])
      }
      if (!state.cancelled) setKeychain(chain)
    })()
    return () => {
      state.cancelled = true
    }
  }, [mek])

  const startEdit = () => {
    setDraft(draftFrom(fields))
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    if (!row || !mek || busy || !draft.name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name: draft.name,
          username: draft.username,
          password: draft.password,
          url: draft.url,
          notes: draft.notes,
          customFields: fields?.customFields ?? '',
          cardNumber: draft.cardNumber,
          cardholderName: draft.cardholderName,
          cardExpiry: draft.cardExpiry,
          cardCVV: draft.cardCVV,
          cardPIN: draft.cardPIN,
        },
        VAULT_ENCRYPTED_FIELDS,
        mek,
        row.dek,
      )
      const encryptedFieldsPayload = {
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
      const nextName = encryptedFields.name ?? draft.name.trim()
      const pendingMetadata = JSON.stringify({
        itemType: row.itemType || row.type || 'login',
        dek: wrappedDek,
      })
      const pending = buildPendingVaultUpdate(row, {
        name: nextName,
        ...encryptedFieldsPayload,
        dek: wrappedDek,
        pendingMetadata,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', row.id, 'upsert')
      nudgeSync()
      setRow(pending)
      setFields({
        name: draft.name,
        username: draft.username,
        password: draft.password,
        url: draft.url,
        notes: draft.notes,
        customFields: fields?.customFields ?? null,
        cardNumber: draft.cardNumber,
        cardholderName: draft.cardholderName,
        cardExpiry: draft.cardExpiry,
        cardCVV: draft.cardCVV,
        cardPIN: draft.cardPIN,
      })
      setEditing(false)
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save changes')
    } finally {
      setBusy(false)
    }
  }

  const toggleShare = async () => {
    if (!row || !mek || shareBusy) return
    setShareBusy(true)
    setError(null)
    try {
      const next = !row.isPublic
      const pending = buildPendingVaultUpdate(row, { isPublic: next, shareChanged: true })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', row.id, 'upsert')
      nudgeSync()
      if (next) {
        const dek = await unwrapDekBase64(pending, mek)
        if (!dek) throw new Error('This item has no unlock key yet')
        const url = `${window.location.origin}/vault/${row.id}#${encodeDekFragment(dek)}`
        await navigator.clipboard.writeText(url)
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
      setRow(pending)
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update sharing')
    } finally {
      setShareBusy(false)
    }
  }

  const remove = async () => {
    if (!row || busy) return
    setBusy(true)
    setError(null)
    try {
      if (row.localOnly && row.pendingKind === 'create') {
        await deleteLocalVaultItem(row.id)
        await cancelPending('vault', row.id)
      } else {
        await saveLocalVaultItem(buildPendingVaultDelete(row))
        await enqueuePending('vault', row.id, 'delete')
        nudgeSync()
      }
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not move item to trash')
      setBusy(false)
    }
  }

  if (!mek) {
    return (
      <SidebarFrame
        icon={<Lock size={15} />}
        accent="#10B981"
        title="Vault item"
        subtitle="Unlock to decrypt on this device"
        onClose={() => api.close()}
      >
        <VaultUnlock
          keychain={keychain}
          onUnlock={(nextMek) => {
            setMek(nextMek)
          }}
        />
      </SidebarFrame>
    )
  }

  if (loading) {
    return (
      <SidebarFrame
        icon={<Lock size={15} />}
        accent="#10B981"
        title="Vault item"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white/40">Decrypting item…</p>
      </SidebarFrame>
    )
  }

  if (!row) {
    return (
      <SidebarFrame
        icon={<Lock size={15} />}
        accent="#10B981"
        title="Vault item"
        onClose={() => api.close()}
      >
        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/50">
          This item could not be found.
        </p>
      </SidebarFrame>
    )
  }

  const title = fields?.name || vaultTypeLabel(row)
  const preview = fields
    ? {
        username: fields.username ?? '',
        password: fields.password ?? '',
        url: fields.url ?? '',
        cardNumber: fields.cardNumber ?? '',
        cardholderName: fields.cardholderName ?? '',
        cardExpiry: fields.cardExpiry ?? '',
        cardCVV: fields.cardCVV ?? '',
        cardPIN: fields.cardPIN ?? '',
        notes: fields.notes ?? '',
      }
    : null
  const pairs = customFieldPairs(fields?.customFields)
  const hasPreviewFields = Boolean(
    preview &&
      (preview.username ||
        preview.password ||
        preview.url ||
        preview.cardNumber ||
        preview.notes) ||
      pairs.length > 0,
  )

  if (editing) {
    return (
      <SidebarFrame
        icon={<Lock size={15} />}
        accent="#10B981"
        title={`Edit ${title}`}
        subtitle={vaultTypeLabel(row)}
        onBack={() => setEditing(false)}
        onClose={() => api.close()}
        footer={
          <div className="flex items-center justify-end gap-2">
            <SidebarGhostButton onClick={() => setEditing(false)}>Cancel</SidebarGhostButton>
            <SidebarDoneButton
              label="Save changes"
              accent="#6366F1"
              busy={busy}
              disabled={!draft.name.trim()}
              onClick={() => void save()}
            />
          </div>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Item name</SidebarLabel>
            <input
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              className={SIDEBAR_INPUT}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>Username or email</SidebarLabel>
              <input
                value={draft.username}
                onChange={(event) => setDraft({ ...draft, username: event.target.value })}
                className={SIDEBAR_INPUT}
                autoComplete="off"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>Password or secret</SidebarLabel>
              <input
                value={draft.password}
                onChange={(event) => setDraft({ ...draft, password: event.target.value })}
                className={SIDEBAR_INPUT}
                autoComplete="new-password"
              />
            </label>
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <SidebarLabel>Link</SidebarLabel>
              <input
                value={draft.url}
                onChange={(event) => setDraft({ ...draft, url: event.target.value })}
                className={SIDEBAR_INPUT}
              />
            </label>
          </div>
          {(row.type === 'card' || row.itemType === 'card') && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <SidebarLabel>Card number</SidebarLabel>
                <input
                  value={draft.cardNumber}
                  onChange={(event) => setDraft({ ...draft, cardNumber: event.target.value })}
                  className={SIDEBAR_INPUT}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Cardholder</SidebarLabel>
                <input
                  value={draft.cardholderName}
                  onChange={(event) =>
                    setDraft({ ...draft, cardholderName: event.target.value })
                  }
                  className={SIDEBAR_INPUT}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Expiry</SidebarLabel>
                <input
                  value={draft.cardExpiry}
                  onChange={(event) => setDraft({ ...draft, cardExpiry: event.target.value })}
                  className={SIDEBAR_INPUT}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>CVV</SidebarLabel>
                <input
                  value={draft.cardCVV}
                  onChange={(event) => setDraft({ ...draft, cardCVV: event.target.value })}
                  className={SIDEBAR_INPUT}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>PIN</SidebarLabel>
                <input
                  value={draft.cardPIN}
                  onChange={(event) => setDraft({ ...draft, cardPIN: event.target.value })}
                  className={SIDEBAR_INPUT}
                />
              </label>
            </div>
          )}
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Notes</SidebarLabel>
            <div className="rounded-xl border border-white/10 bg-[#0A0908] px-3 py-1 transition-colors focus-within:border-[#10B981]/40">
              <MarkdownEditor
                value={draft.notes}
                onChange={(next) => setDraft({ ...draft, notes: next })}
                minHeight={100}
              />
            </div>
          </label>
          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </form>
      </SidebarFrame>
    )
  }

  return (
    <SidebarFrame
      icon={<Lock size={15} />}
      accent="#10B981"
      title={title}
      titleAccessory={<SyncStatusDot kind="vault" id={row.id} />}
      subtitle={`${vaultTypeLabel(row)}${row.localOnly ? ' · on this device' : ''}`}
      onClose={() => api.close()}
      headerActions={
        <>
          <SidebarIconAction label="Edit item" onClick={startEdit}>
            <Pencil size={14} />
          </SidebarIconAction>
          <SidebarIconAction
            label={row.isPublic ? 'Stop sharing' : 'Share item'}
            active={Boolean(row.isPublic)}
            onClick={() => void toggleShare()}
          >
            {row.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
          </SidebarIconAction>
          <SidebarIconAction
            label="Move to trash"
            danger={confirmDelete}
            onClick={() => setConfirmDelete((value) => !value)}
          >
            <Trash2 size={14} />
          </SidebarIconAction>
        </>
      }
      footer={
        confirmDelete ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-white/60">
              Move “{title}” to trash? You can restore it later.
            </p>
            <div className="flex items-center justify-end gap-2">
              <SidebarGhostButton disabled={busy} onClick={() => setConfirmDelete(false)}>
                Cancel
              </SidebarGhostButton>
              <button
                type="button"
                onClick={() => void remove()}
                disabled={busy}
                className="rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-2 text-xs font-extrabold text-red-400 transition-colors hover:bg-red-500/25 disabled:opacity-40"
              >
                {busy ? 'Moving…' : 'Move to trash'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white/30">
              {row.localOnly ? 'Waiting to sync' : 'Encrypted · synced'}
            </span>
            <div className="flex items-center gap-2">
              {shareCopied && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-[#10B981]">
                  <Check size={12} /> Link copied
                </span>
              )}
              <SidebarGhostButton disabled={shareBusy} onClick={() => void toggleShare()}>
                {row.isPublic ? 'Stop sharing' : 'Share'}
              </SidebarGhostButton>
              <SidebarDoneButton label="Edit" accent="#6366F1" icon={false} onClick={startEdit} />
            </div>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-2.5">
        {!hasPreviewFields && (
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-white/50">
            <ShieldCheck size={14} className="text-[#10B981]" />
            No readable fields were found for this item.
          </div>
        )}
        {preview?.username && <FieldRow label="Username" value={preview.username} />}
        {preview?.password && <FieldRow label="Password" value={preview.password} secret />}
        {preview?.url && <FieldRow label="Link" value={preview.url} />}
        {preview?.cardNumber && (
          <FieldRow label="Card number" value={preview.cardNumber} secret />
        )}
        {preview?.cardholderName && (
          <FieldRow label="Cardholder" value={preview.cardholderName} />
        )}
        {preview?.cardExpiry && <FieldRow label="Expiry" value={preview.cardExpiry} />}
        {preview?.cardCVV && <FieldRow label="CVV" value={preview.cardCVV} secret />}
        {preview?.cardPIN && <FieldRow label="PIN" value={preview.cardPIN} secret />}
        {pairs.map((pair) => (
          <FieldRow key={`${pair.label}-${pair.value}`} label={pair.label} value={pair.value} />
        ))}
        {preview?.notes && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0A0908] px-3 py-2">
            <p className="font-mono text-[10px] font-bold tracking-widest text-white/35 uppercase">
              Notes
            </p>
            <MarkdownContent content={preview.notes} className="mt-0.5 text-sm" />
          </div>
        )}
        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
