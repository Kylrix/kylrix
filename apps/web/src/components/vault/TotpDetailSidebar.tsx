import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Globe,
  GlobeLock,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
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
  findCachedTotpSecret,
} from '../../lib/local-first/vault-cache'
import {
  buildPendingTotpDelete,
  buildPendingTotpUpdate,
  deleteLocalTotpItem,
  listLocalTotpItems,
  saveLocalTotpItem,
} from '../../lib/offline/totp-store'
import { formatDateLabel } from '../../lib/format'
import { generateTotp, secondsRemaining } from '../../lib/totp'
import type { UnsealedVaultItem } from '../../lib/vault-crypto'
import {
  looksEncrypted,
  sealFields,
  TOTP_FIELDS,
  unsealFields,
} from '../../lib/vault-crypto'
import {
  buildTotpShareLink,
  buildTotpTempShareUrl,
  mergeMetadataJson,
  parseMetadataObject,
  readWrappedDek,
  sealedTotpFieldPatch,
} from '../../lib/vault-share'
import { getTotpSecrets, setTotpSecretPublic } from '../../server/vault'
import type { TotpSecretRow } from '../../server/vault'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'

type TotpView = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingMetadata?: string | null
}

const ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'] as const

export function TotpDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { mek, ensureVaultReadyForUse } = useVaultSession()
  const initialCachedRow =
    listCacheSync<TotpView>('vault_totp_')
      .flatMap((entry) => entry.items)
      .find((item) => item.id === id) ?? null
  const [row, setRow] = useState<TotpView | null>(initialCachedRow)
  const [fields, setFields] = useState<UnsealedVaultItem | null>(null)
  const [loading, setLoading] = useState(!initialCachedRow)
  const [editing, setEditing] = useState(false)
  const [issuer, setIssuer] = useState('')
  const [accountName, setAccountName] = useState('')
  const [secret, setSecret] = useState('')
  const [url, setUrl] = useState('')
  const [algorithm, setAlgorithm] = useState('SHA1')
  const [digits, setDigits] = useState('6')
  const [period, setPeriod] = useState('30')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    void ensureVaultReadyForUse().catch(() => undefined)
  }, [ensureVaultReadyForUse])

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: TotpView | null = null
      try {
        const rows = await listLocalTotpItems()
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
      const cached = local ? null : await findCachedTotpSecret(id)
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
        const rows = await getTotpSecrets()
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
        const unsealed = await unsealFields(
          {
            ...row,
            secretKey: row.encryptedSecret,
            dek: readWrappedDek(row) ?? row.dek ?? null,
          },
          TOTP_FIELDS,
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

  useEffect(() => {
    if (!mek || !fields?.secretKey) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [mek, fields?.secretKey])

  const startEdit = () => {
    if (!row) return
    const meta = parseMetadataObject(row.pendingMetadata ?? row.metadata)
    const metaDigits = Number(meta.digits)
    const metaPeriod = Number(meta.period)
    setIssuer(fields?.issuer ?? '')
    setAccountName(fields?.accountName ?? '')
    setSecret(fields?.secretKey ?? '')
    setUrl(fields?.url ?? '')
    setAlgorithm(
      row.algorithm || (typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1'),
    )
    setDigits(String(row.digits || (Number.isFinite(metaDigits) ? metaDigits : 6)))
    setPeriod(String(row.period || (Number.isFinite(metaPeriod) ? metaPeriod : 30)))
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    if (!row || !mek || busy) return
    if (!issuer.trim() || !accountName.trim() || !secret.trim()) {
      setError('Issuer, account name, and secure key are required')
      return
    }
    const digitsNum = Math.floor(Number(digits))
    const periodNum = Math.floor(Number(period))
    const algorithmNorm = algorithm.toUpperCase()
    if (!Number.isFinite(digitsNum) || digitsNum < 4 || digitsNum > 10) {
      setError('Digits must be between 4 and 10')
      return
    }
    if (!Number.isFinite(periodNum) || periodNum < 10 || periodNum > 180) {
      setError('Period must be between 10 and 180 seconds')
      return
    }
    if (!ALGORITHMS.includes(algorithmNorm as (typeof ALGORITHMS)[number])) {
      setError('Unsupported algorithm')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const cleanSecret = secret.trim().replace(/\s+/g, '')
      const existingDek = readWrappedDek(row)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          issuer,
          accountName,
          secretKey: cleanSecret,
          url,
        },
        TOTP_FIELDS,
        mek,
        existingDek,
      )
      const account = issuer.trim() || accountName.trim() || 'Authenticator'
      const baseMeta = row.pendingMetadata ?? row.metadata
      const metadata = mergeMetadataJson(baseMeta, {
        issuer: encryptedFields.issuer ?? null,
        accountName: encryptedFields.accountName ?? null,
        url: encryptedFields.url ?? null,
        algorithm: algorithmNorm,
        digits: digitsNum,
        period: periodNum,
        dek: wrappedDek,
      })
      const nextEncryptedSecret = encryptedFields.secretKey ?? row.encryptedSecret
      const pending = buildPendingTotpUpdate(row, {
        accountName: encryptedFields.accountName ?? null,
        issuer: encryptedFields.issuer ?? null,
        url: encryptedFields.url ?? null,
        encryptedSecret: nextEncryptedSecret,
        dek: wrappedDek,
        pendingAccount: account,
        pendingMetadata: metadata,
        algorithm: algorithmNorm,
        digits: digitsNum,
        period: periodNum,
      })
      await saveLocalTotpItem(pending)
      await enqueuePending('totp', row.id, 'upsert')
      nudgeSync()
      setRow(pending)
      setFields({
        issuer,
        accountName,
        secretKey: cleanSecret,
        url,
      })
      setEditing(false)
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save changes')
    } finally {
      setBusy(false)
    }
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  const updateShareState = async (nextPublic: boolean, copiedLink: boolean) => {
    if (!row || !mek || shareBusy) return
    setShareBusy(true)
    setError(null)
    try {
      const baseMeta = row.pendingMetadata ?? row.metadata
      let wrappedDek = readWrappedDek(row) ?? row.dek
      let metadata = baseMeta
      let linkUrl: string | null = null
      let sealedPatch: ReturnType<typeof sealedTotpFieldPatch> = {}

      if (nextPublic) {
        const prepared = await buildTotpShareLink(
          { id: row.id, dek: wrappedDek, metadata: baseMeta },
          mek,
        )
        if (prepared.fields) sealedPatch = sealedTotpFieldPatch(prepared.fields)
        wrappedDek = prepared.wrappedDek ?? wrappedDek
        metadata =
          prepared.metadata ??
          mergeMetadataJson(baseMeta, {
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
        await setTotpSecretPublic({ data: { id: row.id, isPublic: nextPublic } })
      }

      const pending = buildPendingTotpUpdate(row, {
        ...sealedPatch,
        isPublic: nextPublic,
        isGuest: nextPublic,
        isShared: nextPublic,
        dek: wrappedDek,
        pendingMetadata: metadata,
        shareChanged: true,
      })
      await saveLocalTotpItem(pending)
      await enqueuePending('totp', row.id, 'upsert')
      nudgeSync()
      setRow(pending)
      if (nextPublic && copiedLink && linkUrl) {
        await navigator.clipboard.writeText(linkUrl)
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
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
      const prepared = await buildTotpShareLink(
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
        const pending = buildPendingTotpUpdate(row, {
          ...(prepared.fields ? sealedTotpFieldPatch(prepared.fields) : {}),
          dek: prepared.wrappedDek ?? row.dek,
          pendingMetadata: metadata,
        })
        await saveLocalTotpItem(pending)
        await enqueuePending('totp', row.id, 'upsert')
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

  const copyTempLink = async () => {
    if (!row || !mek || shareBusy) return
    const seed = fields?.secretKey
    if (!seed) {
      setError('Unlock your vault to create a temporary link')
      return
    }
    setShareBusy(true)
    setError(null)
    try {
      const baseMeta = row.pendingMetadata ?? row.metadata
      const tempUrl = buildTotpTempShareUrl({
        id: row.id,
        secretKey: seed,
        digits: row.digits,
        period: row.period,
        algorithm: row.algorithm,
      })
      const metadata = mergeMetadataJson(baseMeta, {
        isPublic: true,
        isGuest: true,
        isShared: true,
      })
      if (!(row.localOnly && row.pendingKind === 'create')) {
        await setTotpSecretPublic({ data: { id: row.id, isPublic: true } })
      }
      const pending = buildPendingTotpUpdate(row, {
        isPublic: true,
        isGuest: true,
        isShared: true,
        pendingMetadata: metadata,
        shareChanged: true,
      })
      await saveLocalTotpItem(pending)
      await enqueuePending('totp', row.id, 'upsert')
      nudgeSync()
      setRow(pending)
      await navigator.clipboard.writeText(tempUrl)
      setShareCopied(true)
      window.setTimeout(() => setShareCopied(false), 1600)
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create temporary link')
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
        await deleteLocalTotpItem(row.id)
        await cancelPending('totp', row.id)
      } else {
        await saveLocalTotpItem(buildPendingTotpDelete(row))
        await enqueuePending('totp', row.id, 'delete')
        nudgeSync()
      }
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete authenticator')
      setBusy(false)
    }
  }

  if (!mek) {
    return (
      <SidebarFrame
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Smart Code"
        subtitle="Unlock to decrypt on this device"
        onClose={() => api.close()}
      >
        <VaultUnlock reason="Unlock your vault to read this authenticator on this device" />
      </SidebarFrame>
    )
  }

  if (loading) {
    return (
      <SidebarFrame
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Smart Code"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white/40">Decrypting authenticator…</p>
      </SidebarFrame>
    )
  }

  if (!row) {
    return (
      <SidebarFrame
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Smart Code"
        onClose={() => api.close()}
      >
        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/50">
          This authenticator could not be found.
        </p>
      </SidebarFrame>
    )
  }

  const title = fields?.issuer || 'Authenticator'
  const subtitle = fields?.accountName || `Added ${formatDateLabel(row.createdAt)}`

  if (editing) {
    return (
      <SidebarFrame
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Edit Smart Code"
        subtitle={subtitle}
        onBack={() => setEditing(false)}
        onClose={() => api.close()}
        footer={
          <div className="flex items-center justify-end gap-2">
            <SidebarGhostButton onClick={() => setEditing(false)}>Cancel</SidebarGhostButton>
            <SidebarDoneButton
              label="Save Changes"
              accent="#6366F1"
              busy={busy}
              disabled={!issuer.trim() || !accountName.trim() || !secret.trim()}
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
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Issuer</SidebarLabel>
            <input
              value={issuer}
              onChange={(event) => setIssuer(event.target.value)}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Account name</SidebarLabel>
            <input
              value={accountName}
              onChange={(event) => setAccountName(event.target.value)}
              autoComplete="off"
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Secure key</SidebarLabel>
            <input
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              className={`${SIDEBAR_INPUT} font-mono tracking-wide`}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Link</SidebarLabel>
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com"
              className={SIDEBAR_INPUT}
            />
          </label>
          <div className="rounded-2xl border border-white/[0.06] bg-[#0A0908] p-3.5">
            <p className="font-mono text-[10px] font-bold tracking-widest text-white/40 uppercase">
              Code settings
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Algorithm</SidebarLabel>
                <select
                  value={algorithm}
                  onChange={(event) => setAlgorithm(event.target.value)}
                  className={SIDEBAR_INPUT}
                >
                  {ALGORITHMS.map((value) => (
                    <option key={value} value={value} className="bg-[#0A0908]">
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Digits</SidebarLabel>
                <input
                  type="number"
                  min={4}
                  max={10}
                  value={digits}
                  onChange={(event) => setDigits(event.target.value)}
                  className={SIDEBAR_INPUT}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Period (s)</SidebarLabel>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={period}
                  onChange={(event) => setPeriod(event.target.value)}
                  className={SIDEBAR_INPUT}
                />
              </label>
            </div>
          </div>
          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </form>
      </SidebarFrame>
    )
  }

  const secretValue = fields?.secretKey ?? null
  const readable =
    Boolean(secretValue) &&
    (secretValue !== row.encryptedSecret || !looksEncrypted(row.encryptedSecret))
  const code = readable
    ? generateTotp(secretValue, {
        step: row.period,
        digits: row.digits,
        algorithm: row.algorithm,
        timestamp: now,
      })
    : null
  const remaining = secondsRemaining(row.period, now)
  const progress = Math.round((remaining / row.period) * 100)

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent="#10B981"
      title={title}
      titleAccessory={<SyncStatusDot kind="totp" id={row.id} />}
      subtitle={`${subtitle}${row.localOnly ? ' · on this device' : ''}`}
      onClose={() => api.close()}
      headerActions={
        <>
          <SidebarIconAction label="Edit authenticator" onClick={startEdit}>
            <Pencil size={14} />
          </SidebarIconAction>
          <SidebarIconAction
            label={row.isPublic ? 'Stop sharing' : 'Share authenticator'}
            active={Boolean(row.isPublic)}
            onClick={() => void updateShareState(!row.isPublic, !row.isPublic)}
          >
            {row.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
          </SidebarIconAction>
          <SidebarIconAction
            label="Delete authenticator"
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
              Delete “{title}” for {subtitle}? This cannot be undone.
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
                {busy ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white/30">
              {row.localOnly ? 'Waiting to sync' : 'Encrypted · synced'}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                disabled={shareBusy || !fields?.secretKey}
                onClick={() => void copyTempLink()}
              >
                Temp link
              </SidebarGhostButton>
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
      <div className="flex flex-col gap-3">
        {code ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0A0908] p-4 text-center">
            <p className="font-mono text-[10px] font-bold tracking-widest text-white/35 uppercase">
              Current code
            </p>
            <div className="mt-2 flex items-center justify-center gap-2">
              <span className="font-mono text-3xl font-black tracking-[0.18em] text-white">
                {code.slice(0, Math.ceil(code.length / 2))}{' '}
                {code.slice(Math.ceil(code.length / 2))}
              </span>
              <button
                type="button"
                onClick={() => void copyCode(code)}
                aria-label="Copy code"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-white/50 hover:bg-white/5 hover:text-white"
              >
                {copied ? (
                  <Check size={14} className="text-[#10B981]" />
                ) : (
                  <Copy size={14} />
                )}
              </button>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/5">
                <div
                  className="h-full rounded-full bg-[#10B981] transition-[width] duration-1000 ease-linear"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="w-8 shrink-0 text-right font-mono text-[10px] text-white/40">
                {remaining}s
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0A0908] px-4 py-6 text-center">
            <p className="text-sm text-white/50">
              This authenticator key could not be read on this device.
            </p>
          </div>
        )}
        <div className="rounded-2xl border border-white/[0.06] bg-[#0A0908] p-3.5">
          <p className="font-mono text-[10px] font-bold tracking-widest text-white/35 uppercase">
            Details
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
            <div>
              <dt className="text-white/35">Service</dt>
              <dd className="mt-0.5 truncate text-white">{fields?.issuer || '—'}</dd>
            </div>
            <div>
              <dt className="text-white/35">Account</dt>
              <dd className="mt-0.5 truncate text-white">{fields?.accountName || '—'}</dd>
            </div>
            <div>
              <dt className="text-white/35">Format</dt>
              <dd className="mt-0.5 text-white">
                {row.digits} digits · {row.period}s · {row.algorithm}
              </dd>
            </div>
            <div>
              <dt className="text-white/35">Added</dt>
              <dd className="mt-0.5 text-white">{formatDateLabel(row.createdAt)}</dd>
            </div>
            {fields?.url && (
              <div className="col-span-2">
                <dt className="text-white/35">Link</dt>
                <dd className="mt-0.5 truncate text-white">{fields.url}</dd>
              </div>
            )}
          </dl>
        </div>
        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
