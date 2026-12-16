import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Filter,
  Globe,
  GlobeLock,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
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
import { listCacheSync } from '../../lib/offline/store'
import {
  LOCAL_FIRST_TTL_MS,
  findCachedVaultSecret,
} from '../../lib/local-first/vault-cache'
import {
  buildPendingVaultDelete,
  buildPendingVaultUpdate,
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
} from '../../lib/offline/vault-store'
import {
  looksEncrypted,
  sealFields,
  unsealVaultRow,
  VAULT_ENCRYPTED_FIELDS,
} from '../../lib/vault-crypto'
import type { UnsealedVaultItem } from '../../lib/vault-crypto'
import { customFieldPairs, normalizeCustomFields, vaultTypeLabel } from '../../lib/vault-display'
import {
  buildCredentialShareLink,
  mergeMetadataJson,
  readWrappedDek,
  sealedVaultFieldPatch,
} from '../../lib/vault-share'
import { getVaultSecrets, setVaultSecretPublic } from '../../server/vault'
import { recordVaultPruneAudit } from '../../server/access'
import {
  collectEnvPairs,
  filterEnvNotes,
  parseEnvSampleKeys,
  pruneEnvPairs,
} from '../../lib/env-prune'
import type { VaultSecretRow } from '../../server/vault'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'

type VaultView = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingMetadata?: string | null
}

type DraftCustomField = { id: string; label: string; value: string }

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
  customFields: DraftCustomField[]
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
    customFields: normalizeCustomFields(fields?.customFields).map((field) => ({
      id: field.id || crypto.randomUUID(),
      label: field.label,
      value: field.value,
    })),
  }
}

export function VaultDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { mek, ensureVaultReadyForUse } = useVaultSession()
  const initialCachedRow =
    listCacheSync<VaultView>('vault_credentials_')
      .flatMap((entry) => entry.items)
      .find((item) => item.id === id) ?? null
  const [row, setRow] = useState<VaultView | null>(initialCachedRow)
  const [fields, setFields] = useState<UnsealedVaultItem | null>(null)
  const [loading, setLoading] = useState(!initialCachedRow)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<VaultDraft>(() => draftFrom(null))
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [pruneOpen, setPruneOpen] = useState(false)
  const [pruneSample, setPruneSample] = useState('')
  const [pruneBusy, setPruneBusy] = useState(false)
  const [pruneError, setPruneError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void ensureVaultReadyForUse().catch(() => undefined)
  }, [ensureVaultReadyForUse])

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
        setRow(null)
        setLoading(false)
        return
      }
      if (local) {
        setRow(local)
        setLoading(false)
        if (local.localOnly) return
      }
      const cached = local ? null : await findCachedVaultSecret(id)
      if (isCancelled()) return
      if (!local && cached) {
        setRow(cached.row)
        setLoading(false)
      }
      const savedAt = cached?.savedAt ? Date.parse(cached.savedAt) : 0
      const fresh =
        cached !== null &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh) return
      try {
        const rows = await getVaultSecrets()
        if (isCancelled()) return
        const remote = rows.find((item) => item.id === id) ?? null
        if (remote) setRow(remote)
        else if (!local && !cached) setRow(null)
      } catch {
        if (isCancelled()) return
      }
      if (isCancelled()) return
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id])

  useEffect(() => {
    if (!row || !mek) {
      setFields(null)
      return
    }
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      try {
        const unsealed = await unsealVaultRow(
          {
            ...row,
            dek: readWrappedDek(row) ?? row.dek ?? null,
          },
          mek,
        )
        if (!isCancelled()) setFields(unsealed)
      } catch {
        if (!isCancelled()) setFields(null)
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [row, mek])

  const startEdit = () => {
    setDraft(draftFrom(fields))
    setError(null)
    setEditing(true)
  }

  const addCustomField = () => {
    setDraft((current) => ({
      ...current,
      customFields: [...current.customFields, { id: crypto.randomUUID(), label: '', value: '' }],
    }))
  }

  const updateCustomField = (fieldId: string, patch: Partial<DraftCustomField>) => {
    setDraft((current) => ({
      ...current,
      customFields: current.customFields.map((field) =>
        field.id === fieldId ? { ...field, ...patch } : field,
      ),
    }))
  }

  const removeCustomField = (fieldId: string) => {
    setDraft((current) => ({
      ...current,
      customFields: current.customFields.filter((field) => field.id !== fieldId),
    }))
  }

  const save = async () => {
    if (!row || !mek || busy || !draft.name.trim()) return
    const rowRecord = row as unknown as Record<string, unknown>
    const hasLockedFields = VAULT_ENCRYPTED_FIELDS.some((field) => {
      const raw = rowRecord[field]
      if (typeof raw !== 'string' || !looksEncrypted(raw)) return false
      return fields === null || fields[field] === raw
    })
    if (hasLockedFields) {
      setError('Unlock your vault to edit this item')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const customPayload = draft.customFields
        .map((field) => ({ id: field.id, label: field.label.trim(), value: field.value }))
        .filter((field) => field.label || field.value.trim())
      const customJson = customPayload.length > 0 ? JSON.stringify(customPayload) : ''
      const existingDek = readWrappedDek(row)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name: draft.name,
          username: draft.username,
          password: draft.password,
          url: draft.url,
          notes: draft.notes,
          customFields: customJson,
          cardNumber: draft.cardNumber,
          cardholderName: draft.cardholderName,
          cardExpiry: draft.cardExpiry,
          cardCVV: draft.cardCVV,
          cardPIN: draft.cardPIN,
        },
        VAULT_ENCRYPTED_FIELDS,
        mek,
        existingDek,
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
      const baseMeta = row.pendingMetadata ?? row.metadata
      const pendingMetadata = mergeMetadataJson(baseMeta, {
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
        customFields: customJson || null,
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

  const applyPrune = async () => {
    if (!row || !mek || !fields || pruneBusy) return
    if (!pruneSampleKeys.length) {
      setPruneError('Add a sample env list or variable names first')
      return
    }
    if (!envCollection || envCollection.pairs.length === 0) {
      setPruneError('This item has no environment variables to prune')
      return
    }
    if (!prunePreview) {
      setPruneError('Nothing to prune with this sample')
      return
    }
    setPruneBusy(true)
    setPruneError(null)
    try {
      const customPayload = prunePreview.kept.map((pair, index) => ({
        id: pair.id || `cf-${index}`,
        label: pair.label,
        value: pair.value,
      }))
      const customJson = customPayload.length > 0 ? JSON.stringify(customPayload) : ''
      const nextNotes = envCollection.sources.notes
        ? filterEnvNotes(fields.notes ?? '', pruneSampleKeys)
        : fields.notes ?? null
      const nextPassword = envCollection.sources.password ? '' : fields.password ?? null
      const existingDek = readWrappedDek(row)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name: fields.name || row.name || '',
          username: fields.username ?? '',
          password: nextPassword ?? '',
          url: fields.url ?? '',
          notes: nextNotes ?? '',
          customFields: customJson,
          cardNumber: fields.cardNumber ?? '',
          cardholderName: fields.cardholderName ?? '',
          cardExpiry: fields.cardExpiry ?? '',
          cardCVV: fields.cardCVV ?? '',
          cardPIN: fields.cardPIN ?? '',
        },
        VAULT_ENCRYPTED_FIELDS,
        mek,
        existingDek,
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
      const nextName = encryptedFields.name || fields.name || row.name || ''
      const baseMeta = row.pendingMetadata ?? row.metadata
      const pendingMetadata = mergeMetadataJson(baseMeta, {
        itemType: row.itemType || row.type || 'env',
        isEnv: true,
        dek: wrappedDek,
      })
      const pending = buildPendingVaultUpdate(row, {
        name: nextName,
        ...encryptedFieldsPayload,
        isEnv: true,
        dek: wrappedDek,
        pendingMetadata,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', row.id, 'upsert')
      nudgeSync()
      setRow(pending)
      setFields({
        name: fields.name ?? nextName,
        username: fields.username ?? '',
        password: nextPassword ?? '',
        url: fields.url ?? '',
        notes: nextNotes,
        customFields: customJson || null,
        cardNumber: fields.cardNumber ?? '',
        cardholderName: fields.cardholderName ?? '',
        cardExpiry: fields.cardExpiry ?? '',
        cardCVV: fields.cardCVV ?? '',
        cardPIN: fields.cardPIN ?? '',
      })
      setPruneSample('')
      setPruneOpen(false)
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      void recordVaultPruneAudit({
        data: {
          id: row.id,
          name: title,
          keptCount: prunePreview.kept.length,
          removedCount: prunePreview.removed.length,
          removed: prunePreview.removed,
          dryRun: false,
        },
      }).catch(() => undefined)
    } catch (caught) {
      setPruneError(caught instanceof Error ? caught.message : 'Could not prune variables')
    } finally {
      setPruneBusy(false)
    }
  }

  const updateShareState = async (nextPublic: boolean, copied: boolean) => {
    if (!row || !mek || shareBusy) return
    setShareBusy(true)
    setError(null)
    try {
      const baseMeta = row.pendingMetadata ?? row.metadata
      let wrappedDek = readWrappedDek(row) ?? row.dek
      let metadata = baseMeta
      let linkUrl: string | null = null
      let sealedPatch: ReturnType<typeof sealedVaultFieldPatch> = {}

      if (nextPublic) {
        const prepared = await buildCredentialShareLink(
          { id: row.id, dek: wrappedDek, metadata: baseMeta },
          mek,
        )
        if (prepared.fields) sealedPatch = sealedVaultFieldPatch(prepared.fields, row.name)
        wrappedDek = prepared.wrappedDek ?? wrappedDek
        metadata =
          prepared.metadata ??
          mergeMetadataJson(baseMeta, {
            itemType: row.itemType || row.type || 'login',
            ...(wrappedDek ? { dek: wrappedDek } : {}),
          })
        metadata = mergeMetadataJson(metadata, {
          ...(wrappedDek ? { dek: wrappedDek } : {}),
          isPublic: true,
          isGuest: true,
          isShared: true,
        })
        linkUrl = prepared.url
      } else {
        metadata = mergeMetadataJson(baseMeta, {
          isPublic: false,
          isGuest: false,
          isShared: false,
        })
      }

      if (!(row.localOnly && row.pendingKind === 'create')) {
        await setVaultSecretPublic({ data: { id: row.id, isPublic: nextPublic } })
      }

      const pending = buildPendingVaultUpdate(row, {
        ...sealedPatch,
        isPublic: nextPublic,
        isGuest: nextPublic,
        isShared: nextPublic,
        dek: wrappedDek,
        pendingMetadata: metadata,
        shareChanged: true,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', row.id, 'upsert')
      nudgeSync()
      setRow(pending)
      if (nextPublic && copied && linkUrl) {
        await navigator.clipboard.writeText(linkUrl)
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update sharing')
    } finally {
      setShareBusy(false)
    }
  }

  const copyShareLink = async () => {
    if (!row || !mek || shareBusy) return
    setShareBusy(true)
    setError(null)
    try {
      const baseMeta = row.pendingMetadata ?? row.metadata
      const prepared = await buildCredentialShareLink(
        { id: row.id, dek: readWrappedDek(row) ?? row.dek, metadata: baseMeta },
        mek,
      )
      if (prepared.metadata || prepared.fields) {
        const metadata = prepared.metadata
          ? mergeMetadataJson(prepared.metadata, {
              ...(prepared.wrappedDek ? { dek: prepared.wrappedDek } : {}),
            })
          : mergeMetadataJson(baseMeta, {
              ...(prepared.wrappedDek ? { dek: prepared.wrappedDek } : {}),
            })
        const pending = buildPendingVaultUpdate(row, {
          ...(prepared.fields ? sealedVaultFieldPatch(prepared.fields, row.name) : {}),
          dek: prepared.wrappedDek ?? row.dek,
          pendingMetadata: metadata,
        })
        await saveLocalVaultItem(pending)
        await enqueuePending('vault', row.id, 'upsert')
        nudgeSync()
        setRow(pending)
      }
      await navigator.clipboard.writeText(prepared.url)
      setShareCopied(true)
      window.setTimeout(() => setShareCopied(false), 1600)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not copy link')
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
        <VaultUnlock reason="Unlock your vault to read this item on this device" />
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
  const isEnvItem =
    (row.itemType || row.type || '').toLowerCase() === 'env' ||
    Boolean((row as { isEnv?: boolean | null }).isEnv)
  const namesOnlyText = pairs.map((pair) => `${pair.label}=`).join('\n')
  const envCollection = fields
    ? collectEnvPairs(fields, fields.name || row.name)
    : null
  const pruneSampleKeys = pruneOpen ? parseEnvSampleKeys(pruneSample) : []
  const prunePreview =
    pruneOpen && envCollection && pruneSampleKeys.length > 0 && envCollection.pairs.length > 0
      ? pruneEnvPairs(envCollection.pairs, pruneSampleKeys)
      : null
  const hasPreviewFields = Boolean(
    (preview &&
      (preview.username ||
        preview.password ||
        preview.url ||
        preview.cardNumber ||
        preview.cardholderName ||
        preview.notes)) ||
      pairs.length > 0,
  )
  const isCard = Boolean(
    (row.itemType || row.type) === 'card' ||
      preview?.cardNumber ||
      preview?.cardholderName ||
      preview?.cardExpiry ||
      preview?.cardCVV ||
      preview?.cardPIN,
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
          {isCard && (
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
          <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.06] bg-[#0A0908] p-3.5">
            <div className="flex items-center justify-between">
              <SidebarLabel>Custom fields</SidebarLabel>
              <button
                type="button"
                onClick={addCustomField}
                className="flex items-center gap-1 font-mono text-[10px] font-bold tracking-wider text-[#10B981] uppercase transition-colors hover:text-[#34D399]"
              >
                <Plus size={12} />
                <span>Add</span>
              </button>
            </div>
            {draft.customFields.length > 0 ? (
              <div className="flex flex-col gap-2">
                {draft.customFields.map((field) => (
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
      subtitle={vaultTypeLabel(row)}
      onClose={() => api.close()}
      headerActions={
        <>
          <SidebarIconAction label="Edit item" onClick={startEdit}>
            <Pencil size={14} />
          </SidebarIconAction>
          <SidebarIconAction
            label={row.isPublic ? 'Stop sharing' : 'Share item'}
            active={Boolean(row.isPublic)}
            onClick={() => void updateShareState(!row.isPublic, !row.isPublic)}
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
            <span className="font-mono text-[10px] text-white/30">Encrypted</span>
            <div className="flex items-center gap-2">
              {shareCopied && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-[#10B981]">
                  <Check size={12} /> Link copied
                </span>
              )}
              {row.isPublic && (
                <SidebarGhostButton disabled={shareBusy} onClick={() => void copyShareLink()}>
                  Copy link
                </SidebarGhostButton>
              )}
              <SidebarGhostButton
                disabled={shareBusy}
                onClick={() => void updateShareState(!row.isPublic, !row.isPublic)}
              >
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
        {isEnvItem && pairs.length > 0 && (
          <div className="rounded-xl border border-[#6366F1]/25 bg-[#6366F1]/10 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-bold tracking-widest text-[#A5B4FC] uppercase">
                  Environment variable names
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-white/70">
                  {pairs.map((pair) => pair.label).join(', ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard.writeText(namesOnlyText).catch(() => undefined)
                  }
                  className="rounded-lg border border-[#6366F1]/40 px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:bg-[#6366F1]/20"
                >
                  Copy names only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPruneOpen((open) => !open)
                    setPruneError(null)
                  }}
                  className="flex items-center gap-1 rounded-lg border border-[#10B981]/40 px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:bg-[#10B981]/20"
                >
                  <Filter size={11} />
                  <span>Prune</span>
                </button>
              </div>
            </div>
            {pruneOpen && (
              <div className="mt-3 flex flex-col gap-2.5 border-t border-white/[0.08] pt-3">
                <p className="text-[11px] leading-5 text-white/50">
                  Paste a sample list like env.example. Variables in this secret that are not in
                  the sample will be removed. Kept values stay encrypted.
                </p>
                <textarea
                  value={pruneSample}
                  onChange={(event) => {
                    setPruneSample(event.target.value)
                    setPruneError(null)
                  }}
                  placeholder={'# env.example\nPORT=\nDATABASE_URL=\n...'}
                  rows={5}
                  className={`${SIDEBAR_INPUT} resize-y font-mono text-[11px]`}
                />
                {pruneSampleKeys.length > 0 && prunePreview && (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-2.5 py-2">
                      <div className="font-bold text-emerald-300">
                        Keep {prunePreview.kept.length}
                      </div>
                      <div className="mt-1 max-h-24 overflow-y-auto font-mono text-[10px] text-white/55">
                        {prunePreview.kept.map((pair) => pair.label).join(', ') || 'None'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-red-500/20 bg-red-500/[0.06] px-2.5 py-2">
                      <div className="font-bold text-red-300">
                        Remove {prunePreview.removed.length}
                      </div>
                      <div className="mt-1 max-h-24 overflow-y-auto font-mono text-[10px] text-white/55">
                        {prunePreview.removed.join(', ') || 'None'}
                      </div>
                    </div>
                  </div>
                )}
                {pruneSample.trim().length > 0 && pruneSampleKeys.length === 0 && (
                  <p className="text-[11px] text-amber-300">
                    No valid variable names found in the sample.
                  </p>
                )}
                {pruneError && (
                  <p className="rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-300">
                    {pruneError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <SidebarGhostButton
                    onClick={() => {
                      setPruneOpen(false)
                      setPruneError(null)
                    }}
                    disabled={pruneBusy}
                  >
                    Cancel
                  </SidebarGhostButton>
                  <button
                    type="button"
                    disabled={
                      pruneBusy ||
                      pruneSampleKeys.length === 0 ||
                      !prunePreview ||
                      prunePreview.removed.length === 0
                    }
                    onClick={() => void applyPrune()}
                    className="rounded-xl border border-[#10B981]/40 bg-[#10B981]/15 px-3 py-2 text-xs font-extrabold text-[#6EE7B7] transition-colors hover:bg-[#10B981]/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {pruneBusy ? 'Pruning…' : 'Prune variables'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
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
