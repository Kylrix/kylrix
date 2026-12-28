import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  GlobeLock,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { MarkdownContent } from '../markdown/MarkdownContent'
import {
  SIDEBAR_INPUT,
  SidebarFrame,
  SidebarIconAction,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { useVaultSession } from './vault-session-context'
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
  parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey,
  workspaceObjectAadsForMeta,
} from '../../lib/workspace-keys'
import {
  buildCredentialShareLink,
  mergeMetadataJson,
  readWrappedDek,
  rotateVaultShareDek,
  rotateVaultShareDekWithKey,
  sealedVaultFieldPatch,
} from '../../lib/vault-share'
import { getVaultSecrets, setVaultSecretPublic } from '../../server/vault'
import type { VaultSecretRow } from '../../server/vault'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { useShareSidebar } from '../share/ShareSidebarProvider'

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
    <div className="flex items-start gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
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
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border-strong)] hover:text-white"
          >
            {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copy ${label}`}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border-strong)] hover:text-white"
        >
          {copied ? <Check size={13} className="text-white" /> : <Copy size={13} />}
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
      id: field.id || ulid(),
      label: field.label,
      value: field.value,
    })),
  }
}

export function VaultDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { mek, ensureVaultReadyForUse, requestSudo, resolveScopeKey } = useVaultSession()
  const { openShare } = useShareSidebar()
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
  const [shareBusy, setShareBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editSaved, setEditSaved] = useState(true)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const editTimerRef = useRef<number | null>(null)
  const editDirtyRef = useRef(false)
  const editInitialSnapshotRef = useRef('')

  useEffect(() => {
    if (mek) return
    let cancelled = false
    const ensure = async () => {
      const active = await ensureVaultReadyForUse().catch(() => null)
      if (cancelled || active) return
      requestSudo({
        reason: 'Unlock your vault to view this item',
        onCancel: () => api.close(),
      })
    }
    void ensure()
    return () => {
      cancelled = true
    }
  }, [mek, ensureVaultReadyForUse, requestSudo, api])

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
        const meta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
        const resolved = await resolveScopeKey(
          meta?.workspaceId ?? null,
          meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
        )
        const aads = meta ? workspaceObjectAadsForMeta(meta, row.id) : undefined
        const unsealed = await unsealVaultRow(
          {
            ...row,
            dek: readWrappedDek(row) ?? row.dek ?? null,
          },
          resolved.key,
          aads?.dataAad,
          aads?.dekAad,
        )
        if (!isCancelled()) setFields(unsealed)
      } catch {
        if (!isCancelled()) setFields(null)
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [row, mek, resolveScopeKey])

  const startEdit = () => {
    const initial = draftFrom(fields)
    editInitialSnapshotRef.current = JSON.stringify(initial)
    editDirtyRef.current = false
    setEditSaved(true)
    setDraft(initial)
    setError(null)
    setEditing(true)
  }

  const addCustomField = () => {
    setDraft((current) => ({
      ...current,
      customFields: [...current.customFields, { id: ulid(), label: '', value: '' }],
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

  const persistEdit = async (typing = true, finish = false) => {
    const currentDraft = draftRef.current
    if (!row || !mek || busy || !currentDraft.name.trim()) return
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
      const customPayload = currentDraft.customFields
        .map((field) => ({ id: field.id, label: field.label.trim(), value: field.value }))
        .filter((field) => field.label || field.value.trim())
      const customJson = customPayload.length > 0 ? JSON.stringify(customPayload) : ''
      const meta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
      const resolved = await resolveScopeKey(meta?.workspaceId ?? row.workspaceId ?? null)
      const aads = workspaceObjectAadsForKey(resolved, row.id, 2)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name: currentDraft.name,
          username: currentDraft.username,
          password: currentDraft.password,
          url: currentDraft.url,
          notes: currentDraft.notes,
          customFields: customJson,
          cardNumber: currentDraft.cardNumber,
          cardholderName: currentDraft.cardholderName,
          cardExpiry: currentDraft.cardExpiry,
          cardCVV: currentDraft.cardCVV,
          cardPIN: currentDraft.cardPIN,
        },
        VAULT_ENCRYPTED_FIELDS,
        resolved.key,
        undefined,
        aads?.dataAad,
        aads?.dekAad,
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
      const nextName = encryptedFields.name ?? currentDraft.name.trim()
      const baseMeta = row.pendingMetadata ?? row.metadata
      const pendingMetadata = mergeMetadataJson(baseMeta, {
        itemType: row.itemType || row.type || 'login',
        dek: wrappedDek,
        ...workspaceKeyMetadataPatch(resolved),
      })
      const pending = buildPendingVaultUpdate(row, {
        name: nextName,
        ...encryptedFieldsPayload,
        dek: wrappedDek,
        pendingMetadata,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', row.id, 'upsert', { typing })
      nudgeSync({ typing })
      setRow(pending)
      setFields({
        name: currentDraft.name,
        username: currentDraft.username,
        password: currentDraft.password,
        url: currentDraft.url,
        notes: currentDraft.notes,
        customFields: customJson || null,
        cardNumber: currentDraft.cardNumber,
        cardholderName: currentDraft.cardholderName,
        cardExpiry: currentDraft.cardExpiry,
        cardCVV: currentDraft.cardCVV,
        cardPIN: currentDraft.cardPIN,
      })
      editInitialSnapshotRef.current = JSON.stringify(currentDraft)
      editDirtyRef.current = false
      setEditSaved(true)
      if (finish) setEditing(false)
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save changes')
    } finally {
      setBusy(false)
    }
  }
  const persistEditRef = useRef(persistEdit)
  persistEditRef.current = persistEdit

  useEffect(() => {
    if (!editing || !mek) return
    const snapshot = JSON.stringify(draft)
    if (snapshot === editInitialSnapshotRef.current) return
    editDirtyRef.current = true
    setEditSaved(false)
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current)
    editTimerRef.current = window.setTimeout(() => {
      editTimerRef.current = null
      void persistEditRef.current()
    }, 600)
    return () => {
      if (editTimerRef.current) {
        window.clearTimeout(editTimerRef.current)
        editTimerRef.current = null
      }
    }
  }, [editing, draft, mek])

  useEffect(() => {
    return () => {
      if (editTimerRef.current) {
        window.clearTimeout(editTimerRef.current)
        editTimerRef.current = null
      }
      if (editing && editDirtyRef.current) void persistEditRef.current(false)
    }
  }, [editing])

  const finishEdit = () => {
    if (editTimerRef.current) {
      window.clearTimeout(editTimerRef.current)
      editTimerRef.current = null
    }
    if (editDirtyRef.current) {
      void persistEditRef.current(false, true)
    } else {
      setEditing(false)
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

  const restoreVault = async (raw: Record<string, unknown>) => {
    if (editTimerRef.current) {
      window.clearTimeout(editTimerRef.current)
      editTimerRef.current = null
    }
    editDirtyRef.current = false
    setEditSaved(true)
    setError(null)
    const next = raw as unknown as VaultView
    setRow(next)
    window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    if (!editing || !mek) return
    try {
      const meta = parseWorkspaceObjectKeyMeta(next.pendingMetadata ?? next.metadata)
      const resolved = await resolveScopeKey(
        meta?.workspaceId ?? null,
        meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
      )
      const aads = meta ? workspaceObjectAadsForMeta(meta, next.id) : undefined
      const unsealed = await unsealVaultRow(
        {
          ...next,
          dek: readWrappedDek(next) ?? next.dek ?? null,
        },
        resolved.key,
        aads?.dataAad,
        aads?.dekAad,
      )
      const restored = draftFrom(unsealed)
      setDraft(restored)
      editInitialSnapshotRef.current = JSON.stringify(restored)
    } catch {
      setEditing(false)
    }
  }

  if (!mek) {
    return (
      <SidebarFrame
        dataSearchHit={`vault:${id}`}
        icon={<Lock size={15} />}
        accent="#10B981"
        title="Vault item"
        subtitle="Decrypting on this device"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white">Decrypting item…</p>
      </SidebarFrame>
    )
  }

  if (loading) {
    return (
      <SidebarFrame
        dataSearchHit={`vault:${id}`}
        icon={<Lock size={15} />}
        accent="#10B981"
        title="Vault item"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white">Decrypting item…</p>
      </SidebarFrame>
    )
  }

  if (!row) {
    return (
      <SidebarFrame
        dataSearchHit={`vault:${id}`}
        icon={<Lock size={15} />}
        accent="#10B981"
        title="Vault item"
        onClose={() => api.close()}
      >
        <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white">
          This item could not be found.
        </p>
      </SidebarFrame>
    )
  }

  const cleanText = (value: string | null | undefined) =>
    value && !looksEncrypted(value) ? value : ''
  const title = cleanText(fields?.name) || cleanText(row.name) || vaultTypeLabel(row)

  const shareTitle =
    cleanText(fields?.name) || cleanText(row.name) || vaultTypeLabel(row)

  const updateShareState = async (nextPublic: boolean): Promise<string | null> => {
    if (shareBusy) return null
    setShareBusy(true)
    setError(null)
    try {
      const baseMeta = row.pendingMetadata ?? row.metadata
      const meta = parseWorkspaceObjectKeyMeta(baseMeta)
      const resolved = await resolveScopeKey(
        meta?.workspaceId ?? null,
        meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
      )
      const aads = meta ? workspaceObjectAadsForMeta(meta, row.id) : null
      let wrappedDek = readWrappedDek(row) ?? row.dek
      let metadata = baseMeta
      let linkUrl: string | null = null
      let sealedPatch: ReturnType<typeof sealedVaultFieldPatch> = {}

      if (nextPublic) {
        const prepared = await buildCredentialShareLink(
          { id: row.id, dek: wrappedDek, metadata: baseMeta },
          resolved.key,
          aads?.dataAad ?? null,
          aads?.dekAad ?? null,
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
      } else if (resolved.scheme === 'wdek_v1') {
        const rotated = await rotateVaultShareDekWithKey(
          fields,
          resolved.key,
          aads?.dataAad ?? null,
          aads?.dekAad ?? null,
        )
        if (!rotated) throw new Error('Unlock your vault to manage sharing')
        sealedPatch = sealedVaultFieldPatch(rotated.fields, row.name)
        wrappedDek = rotated.wrappedDek
        metadata = mergeMetadataJson(baseMeta, {
          itemType: row.itemType || row.type || 'login',
          ...(wrappedDek ? { dek: wrappedDek } : {}),
          isPublic: false,
          isGuest: false,
          isShared: false,
        })
      } else {
        const rotated = await rotateVaultShareDek(
          { id: row.id, dek: wrappedDek, metadata: baseMeta },
          resolved.key,
        )
        sealedPatch = sealedVaultFieldPatch(rotated.fields, row.name)
        wrappedDek = rotated.wrappedDek ?? wrappedDek
        metadata = mergeMetadataJson(rotated.metadata ?? baseMeta, {
          ...(wrappedDek ? { dek: wrappedDek } : {}),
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
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      return nextPublic ? linkUrl : null
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not update sharing'
      setError(message)
      throw caught instanceof Error ? caught : new Error(message)
    } finally {
      setShareBusy(false)
    }
  }


  const openSharePanel = () => {
    openShare({
      resourceType: 'vault item',
      resourceId: row.id,
      title: shareTitle,
      isPublic: Boolean(row.isPublic),
      accentColor: '#6366F1',
      description:
        'A link to this encrypted item. The unlock key stays in the link itself and is never stored on the server.',
      getShareUrl: async () => {
        const next = await updateShareState(true)
        if (!next) throw new Error('Unlock your vault to open the share link')
        return next
      },
      enableShare: async () => {
        const next = await updateShareState(true)
        if (!next) throw new Error('Could not create a share link')
        return next
      },
      disableShare: async () => {
        await updateShareState(false)
      },
    })
  }
  const preview = fields
    ? {
        username: cleanText(fields.username),
        password: cleanText(fields.password),
        url: cleanText(fields.url),
        cardNumber: cleanText(fields.cardNumber),
        cardholderName: cleanText(fields.cardholderName),
        cardExpiry: cleanText(fields.cardExpiry),
        cardCVV: cleanText(fields.cardCVV),
        cardPIN: cleanText(fields.cardPIN),
        notes: cleanText(fields.notes),
      }
    : null
  const pairs =
    fields?.customFields && !looksEncrypted(fields.customFields)
      ? customFieldPairs(fields.customFields)
      : []
  const isEnvItem =
    (row.itemType || row.type || '').toLowerCase() === 'env' ||
    Boolean((row as { isEnv?: boolean | null }).isEnv)
  const namesOnlyText = pairs.map((pair) => `${pair.label}=`).join('\n')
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
        dataSearchHit={`vault:${id}`}
        icon={<Lock size={15} />}
        accent="#10B981"
        title={`Edit ${title}`}
        subtitle={vaultTypeLabel(row)}
        onBack={finishEdit}
        onClose={() => api.close()}
        headerActions={
          <ObjectHistoryControls
            kind="vault"
            id={row.id}
            current={row}
            disabled={busy}
            onRestored={restoreVault}
          />
        }
        footer={
          <span className="font-mono text-[10px] text-white">
            {editSaved ? 'Saved automatically' : 'Saving…'}
          </span>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
          }}
          className="flex flex-col gap-4"
        >
          <SidebarTitleField
            value={draft.name}
            onChange={(next) => setDraft({ ...draft, name: next })}
            maxLength={200}
            placeholder="Item name"
            label="Item name"
          />
          <div className="grid gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:grid-cols-2">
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
            <div className="grid gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:grid-cols-2">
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
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <div className="flex items-center justify-between">
              <SidebarLabel>Custom fields</SidebarLabel>
              <button
                type="button"
                onClick={addCustomField}
                className="flex items-center gap-1 font-mono text-[10px] font-bold tracking-wider text-white uppercase transition-colors hover:text-white"
              >
                <Plus size={12} />
                <span>Add</span>
              </button>
            </div>
            {draft.customFields.length > 0 ? (
              <div className="flex flex-col gap-2">
                {draft.customFields.map((field) => (
                  <div key={field.id} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      value={field.label}
                      onChange={(event) =>
                        updateCustomField(field.id, { label: event.target.value })
                      }
                      placeholder="Label"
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
                      className="flex h-9 w-9 shrink-0 items-center justify-center self-end rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] sm:self-auto"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-white">
                Add extra fields for recovery codes, API keys, or anything else.
              </p>
            )}
          </div>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Notes</SidebarLabel>
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#10B981]/40">
              <MarkdownEditor
                value={draft.notes}
                onChange={(next) => setDraft({ ...draft, notes: next })}
                minHeight={100}
              />
            </div>
          </label>
          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
              {error}
            </p>
          )}
        </form>
      </SidebarFrame>
    )
  }

  return (
    <SidebarFrame
      dataSearchHit={`vault:${id}`}
      icon={<Lock size={15} />}
      accent="#10B981"
      title={title}
      titleAccessory={<SyncStatusDot kind="vault" id={row.id} />}
      subtitle={vaultTypeLabel(row)}
      onClose={() => api.close()}
      headerActions={
        <>
          <ObjectHistoryControls
            kind="vault"
            id={row.id}
            current={row}
            disabled={busy}
            onRestored={restoreVault}
          />
          <ObjectSessionActions
            kind="vault"
            id={row.id}
            title={title}
            workspaceId={row.workspaceId ?? null}
          />
          <SidebarIconAction label="Edit item" onClick={startEdit}>
            <Pencil size={14} />
          </SidebarIconAction>
          <SidebarIconAction
            label={row.isPublic ? 'Manage sharing' : 'Share item'}
            active={Boolean(row.isPublic)}
            onClick={openSharePanel}
          >
            {row.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
          </SidebarIconAction>
          <ObjectOverflowButton
            kind="vault"
            id={row.id}
            title={title}
            workspaceId={row.workspaceId ?? null}
            row={row}
            onDelete={remove}
            disabled={busy}
          />
        </>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white">
            Encrypted · decrypts only on this device
          </span>
        </div>
      }
    >
      <div className="flex flex-col gap-2.5">
        {!hasPreviewFields && (
          <div className="flex items-center gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3 text-xs text-white">
            <ShieldCheck size={14} className="text-white" />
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
          <div className="rounded-2xl border border-[#6366F1]/25 bg-[#6366F1]/10 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
                  Environment variable names
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-white">
                  {pairs.map((pair) => pair.label).join(', ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard.writeText(namesOnlyText).catch(() => undefined)
                  }
                  className="rounded-lg border border-[#6366F1]/40 px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:border-[#6366F1]/60"
                >
                  Copy names only
                </button>
              </div>
            </div>
          </div>
        )}
        {pairs.map((pair) => (
          <FieldRow key={`${pair.label}-${pair.value}`} label={pair.label} value={pair.value} />
        ))}
        {preview?.notes && (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3">
            <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
              Notes
            </p>
            <MarkdownContent content={preview.notes} className="mt-0.5 text-sm" />
          </div>
        )}
        <ObjectMetadataCard
          id={row.id}
          workspaceId={row.workspaceId}
          workspaceIds={row.workspaceIds}
          createdAt={row.createdAt}
          updatedAt={row.updatedAt}
        />
        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
