import { useEffect, useState } from 'react'
import { Filter, Lock } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { useVaultSession } from './VaultSession'
import { LOCAL_FIRST_TTL_MS, findCachedVaultSecret } from '../../lib/local-first/vault-cache'
import {
  buildPendingVaultUpdate,
  listLocalVaultItems,
  saveLocalVaultItem,
} from '../../lib/offline/vault-store'
import {
  sealFields,
  unsealVaultRow,
  VAULT_ENCRYPTED_FIELDS,
} from '../../lib/vault-crypto'
import type { UnsealedVaultItem } from '../../lib/vault-crypto'
import { mergeMetadataJson, readWrappedDek } from '../../lib/vault-share'
import {
  parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch,
  workspaceObjectAad,
} from '../../lib/workspace-keys'
import { getVaultSecrets } from '../../server/vault'
import { recordVaultPruneAudit } from '../../server/access'
import {
  collectEnvPairs,
  filterEnvNotes,
  parseEnvSampleKeys,
  pruneEnvPairs,
} from '../../lib/env-prune'
import type { VaultSecretRow } from '../../server/vault'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

const SIDEBAR_TEXTAREA_NESTED = SIDEBAR_TEXTAREA.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

type VaultView = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingMetadata?: string | null
}

export function VaultEnvPruneSidebar({
  api,
  id,
  title,
}: {
  api: SidebarLayerApi
  id: string
  title?: string
}) {
  const { mek, ensureVaultReadyForUse, requestSudo, resolveScopeKey } = useVaultSession()
  const [row, setRow] = useState<VaultView | null>(null)
  const [fields, setFields] = useState<UnsealedVaultItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [fieldsReady, setFieldsReady] = useState(false)
  const [mould, setMould] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (mek) return
    let cancelled = false
    const ensure = async () => {
      const active = await ensureVaultReadyForUse().catch(() => null)
      if (cancelled || active) return
      requestSudo({
        reason: 'Unlock your vault to prune variables on this device',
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
      setFieldsReady(false)
      return
    }
    const state = { cancelled: false }
    setFieldsReady(false)
    void (async () => {
      try {
        const meta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
        const resolved = await resolveScopeKey(
          meta?.workspaceId ?? row.workspaceId ?? null,
          meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
        )
        const aad = meta
          ? workspaceObjectAad({
              workspaceId: meta.workspaceId,
              objectId: row.id,
              workspaceKeyId: meta.workspaceKeyId,
              epoch: meta.epoch,
            })
          : undefined
        const unsealed = await unsealVaultRow(
          {
            ...row,
            dek: readWrappedDek(row) ?? row.dek ?? null,
          },
          resolved.key,
          aad,
        )
        if (!state.cancelled) setFields(unsealed)
      } catch {
        if (!state.cancelled) setFields(null)
      } finally {
        if (!state.cancelled) setFieldsReady(true)
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [row, mek, resolveScopeKey])

  if (!mek) {
    return (
      <SidebarFrame
        icon={<Filter size={15} />}
        accent="#10B981"
        title="Prune env variables"
        subtitle="Decrypting on this device"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white">Decrypting item…</p>
      </SidebarFrame>
    )
  }

  if (loading || (row && !fieldsReady)) {
    return (
      <SidebarFrame
        icon={<Filter size={15} />}
        accent="#10B981"
        title="Prune env variables"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white">Decrypting item…</p>
      </SidebarFrame>
    )
  }

  if (!row) {
    return (
      <SidebarFrame
        icon={<Filter size={15} />}
        accent="#10B981"
        title="Prune env variables"
        onClose={() => api.close()}
      >
        <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white">
          This item could not be found.
        </p>
      </SidebarFrame>
    )
  }

  if (!fields) {
    return (
      <SidebarFrame
        icon={<Filter size={15} />}
        accent="#10B981"
        title="Prune env variables"
        onClose={() => api.close()}
      >
        <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white">
          Could not decrypt this item on this device. Try opening it again.
        </p>
      </SidebarFrame>
    )
  }

  const titleText = fields.name || title || row.name || 'Env variables'
  const envCollection = collectEnvPairs(fields, fields.name || row.name)
  const pairs = envCollection.pairs
  const mouldKeys = parseEnvSampleKeys(mould)
  const preview =
    mouldKeys.length > 0 && pairs.length > 0 ? pruneEnvPairs(pairs, mouldKeys) : null
  const canPrune = Boolean(preview && preview.removed.length > 0 && !busy)

  const applyPrune = async () => {
    if (!preview || busy) return
    if (!mouldKeys.length) {
      setError('Paste your mould first: the variables that should remain')
      return
    }
    if (envCollection.pairs.length === 0) {
      setError('This item has no environment variables to prune')
      return
    }
    if (preview.removed.length === 0) {
      setError('Nothing to prune — every variable is already in your mould')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const customPayload = preview.kept.map((pair, index) => ({
        id: pair.id || `cf-${index}`,
        label: pair.label,
        value: pair.value,
      }))
      const customJson = customPayload.length > 0 ? JSON.stringify(customPayload) : ''
      const nextNotes = envCollection.sources.notes
        ? filterEnvNotes(fields.notes ?? '', mouldKeys)
        : fields.notes ?? null
      const nextPassword = envCollection.sources.password ? '' : fields.password ?? null
      const existingDek = readWrappedDek(row)
      const meta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
      const resolved = await resolveScopeKey(
        meta?.workspaceId ?? row.workspaceId ?? null,
        meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
      )
      const aad = meta
        ? workspaceObjectAad({
            workspaceId: meta.workspaceId,
            objectId: row.id,
            workspaceKeyId: meta.workspaceKeyId,
            epoch: meta.epoch,
          })
        : undefined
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
        resolved.key,
        existingDek,
        aad,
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
        ...workspaceKeyMetadataPatch(resolved),
      })
      const pending = buildPendingVaultUpdate(row, {
        name: nextName,
        ...encryptedFieldsPayload,
        itemType: row.itemType || row.type || 'env',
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
      setMould('')
      setNotice(
        `Pruned ${preview.removed.length} variable${preview.removed.length === 1 ? '' : 's'}. ${preview.kept.length} kept.`,
      )
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      void recordVaultPruneAudit({
        data: {
          id: row.id,
          name: titleText,
          keptCount: preview.kept.length,
          removedCount: preview.removed.length,
          removed: preview.removed,
          dryRun: false,
        },
      }).catch(() => undefined)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not prune variables')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Filter size={15} />}
      accent="#10B981"
      title="Prune env variables"
      subtitle={titleText}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton disabled={busy} onClick={() => api.close()}>
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            accent="#10B981"
            disabled={!canPrune}
            onClick={() => void applyPrune()}
          >
            {busy ? 'Pruning…' : 'Prune variables'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <SidebarLabel>Mould</SidebarLabel>
          <p className="mt-2 text-xs leading-5 text-white">
            Your mould is the list of variables that should remain. Delete the variables you no
            longer need in your IDE, copy the remaining list, and paste it here. Anything in this
            secret that is not in your mould is removed. Kept values stay encrypted.
          </p>
        </div>

        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Mould — variables to keep</SidebarLabel>
            <span className="font-mono text-[10px] text-white">
              {pairs.length} in this secret
            </span>
          </div>
          <textarea
            value={mould}
            onChange={(event) => {
              setMould(event.target.value)
              setError(null)
              setNotice(null)
            }}
            placeholder={'# Paste your mould here\nPORT=\nDATABASE_URL=\nBETTER_AUTH_SECRET='}
            rows={8}
            className={`${SIDEBAR_TEXTAREA_NESTED} resize-y font-mono text-[11.5px]`}
          />
          <p className="text-[10.5px] leading-4 text-white">
            Variable names or KEY=value lines both work. Values and comments are ignored.
          </p>
        </label>

        {envCollection.pairs.length === 0 && (
          <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-white">
            No environment variables were found in this secret.
          </p>
        )}

        {mouldKeys.length > 0 && preview && (
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-2.5 py-2">
              <div className="font-bold text-white">Keep {preview.kept.length}</div>
              <div className="mt-1 max-h-32 overflow-y-auto font-mono text-[10px] text-white">
                {preview.kept.map((pair) => pair.label).join(', ') || 'None'}
              </div>
            </div>
            <div className="rounded-xl border border-red-500/20 bg-red-500/[0.06] px-2.5 py-2">
              <div className="font-bold text-white">Remove {preview.removed.length}</div>
              <div className="mt-1 max-h-32 overflow-y-auto font-mono text-[10px] text-white">
                {preview.removed.join(', ') || 'None'}
              </div>
            </div>
          </div>
        )}

        {mould.trim().length > 0 && mouldKeys.length === 0 && (
          <p className="text-[11px] text-white">
            No valid variable names found in your mould yet.
          </p>
        )}

        {preview && preview.removed.length === 0 && (
          <p className="text-[11px] text-white">
            Nothing to prune — every variable is already in your mould.
          </p>
        )}

        {notice && (
          <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-white">
            {notice}
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-2 text-[11px] text-white">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
