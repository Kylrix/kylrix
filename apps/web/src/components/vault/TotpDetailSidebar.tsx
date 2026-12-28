import { useEffect, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import {
  Check,
  Copy,
  Globe,
  GlobeLock,
  Pencil,
  ShieldCheck,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarFrame,
  SidebarGhostButton,
  SidebarIconAction,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { useVaultSession } from './vault-session-context'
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
  parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey,
  workspaceObjectAadsForMeta,
} from '../../lib/workspace-keys'
import {
  buildTotpShareLink,
  buildTotpTempShareUrl,
  mergeMetadataJson,
  parseMetadataObject,
  readWrappedDek,
  rotateTotpShareDek,
  rotateTotpShareDekWithKey,
  sealedTotpFieldPatch,
} from '../../lib/vault-share'
import { getTotpSecrets, setTotpSecretPublic } from '../../server/vault'
import type { TotpSecretRow } from '../../server/vault'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { useShareSidebar } from '../share/ShareSidebarProvider'

type TotpView = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingMetadata?: string | null
}

const ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'] as const

export function TotpDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { mek, ensureVaultReadyForUse, requestSudo, resolveScopeKey } = useVaultSession()
  const { openShare } = useShareSidebar()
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
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [editSaved, setEditSaved] = useState(true)
  const editValuesRef = useRef({ issuer, accountName, secret, url, algorithm, digits, period })
  editValuesRef.current = { issuer, accountName, secret, url, algorithm, digits, period }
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
        reason: 'Unlock your vault to view this authenticator',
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
        const unsealed = await unsealFields(
          {
            ...row,
            secretKey: row.encryptedSecret,
            dek: readWrappedDek(row) ?? row.dek ?? null,
          },
          TOTP_FIELDS,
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

  useEffect(() => {
    if (!mek || !fields?.secretKey) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [mek, fields?.secretKey])

  const startEdit = (current: TotpView) => {
    const meta = parseMetadataObject(current.pendingMetadata ?? current.metadata)
    const metaDigits = Number(meta.digits)
    const metaPeriod = Number(meta.period)
    const initial = {
      issuer: fields?.issuer ?? '',
      accountName: fields?.accountName ?? '',
      secret: fields?.secretKey ?? '',
      url: fields?.url ?? '',
      algorithm:
        current.algorithm ||
        (typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1'),
      digits: String(current.digits || (Number.isFinite(metaDigits) ? metaDigits : 6)),
      period: String(current.period || (Number.isFinite(metaPeriod) ? metaPeriod : 30)),
    }
    editInitialSnapshotRef.current = JSON.stringify(initial)
    editDirtyRef.current = false
    setEditSaved(true)
    setIssuer(initial.issuer)
    setAccountName(initial.accountName)
    setSecret(initial.secret)
    setUrl(initial.url)
    setAlgorithm(initial.algorithm)
    setDigits(initial.digits)
    setPeriod(initial.period)
    setError(null)
    setEditing(true)
  }

  const persistEdit = async (typing = true, finish = false) => {
    const values = editValuesRef.current
    if (!row || !mek || busy) return
    if (!values.issuer.trim() || !values.accountName.trim() || !values.secret.trim()) {
      return
    }
    const digitsNum = Math.floor(Number(values.digits))
    const periodNum = Math.floor(Number(values.period))
    const algorithmNorm = values.algorithm.toUpperCase()
    if (
      !Number.isFinite(digitsNum) ||
      digitsNum < 4 ||
      digitsNum > 10 ||
      !Number.isFinite(periodNum) ||
      periodNum < 10 ||
      periodNum > 180 ||
      !ALGORITHMS.includes(algorithmNorm as (typeof ALGORITHMS)[number])
    ) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const cleanSecret = values.secret.trim().replace(/\s+/g, '')
      const meta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
      const resolved = await resolveScopeKey(meta?.workspaceId ?? row.workspaceId ?? null)
      const aads = workspaceObjectAadsForKey(resolved, row.id, 2)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          issuer: values.issuer,
          accountName: values.accountName,
          secretKey: cleanSecret,
          url: values.url,
        },
        TOTP_FIELDS,
        resolved.key,
        undefined,
        aads?.dataAad,
        aads?.dekAad,
      )
      const account = values.issuer.trim()
      const baseMeta = row.pendingMetadata ?? row.metadata
      const metadata = mergeMetadataJson(baseMeta, {
        issuer: encryptedFields.issuer ?? null,
        accountName: encryptedFields.accountName ?? null,
        url: encryptedFields.url ?? null,
        algorithm: algorithmNorm,
        digits: digitsNum,
        period: periodNum,
        dek: wrappedDek,
        ...workspaceKeyMetadataPatch(resolved),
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
      await enqueuePending('totp', row.id, 'upsert', { typing })
      nudgeSync({ typing })
      setRow(pending)
      setFields({
        issuer: values.issuer,
        accountName: values.accountName,
        secretKey: cleanSecret,
        url: values.url,
      })
      editInitialSnapshotRef.current = JSON.stringify(values)
      editDirtyRef.current = false
      setEditSaved(true)
      if (finish) setEditing(false)
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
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
    const values = editValuesRef.current
    const snapshot = JSON.stringify(values)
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
  }, [editing, issuer, accountName, secret, url, algorithm, digits, period, mek])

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

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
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
      const tempUrl = await buildTotpTempShareUrl({
        id: row.id,
        secretKey: seed,
        digits: row.digits,
        period: row.period,
        algorithm: row.algorithm,
      })
      await navigator.clipboard.writeText(tempUrl)
      setShareCopied(true)
      window.setTimeout(() => setShareCopied(false), 1600)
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

  const restoreTotp = async (raw: Record<string, unknown>) => {
    if (editTimerRef.current) {
      window.clearTimeout(editTimerRef.current)
      editTimerRef.current = null
    }
    editDirtyRef.current = false
    setEditSaved(true)
    setError(null)
    const next = raw as unknown as TotpView
    setRow(next)
    window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
    if (!editing || !mek) return
    try {
      const meta = parseWorkspaceObjectKeyMeta(next.pendingMetadata ?? next.metadata)
      const resolved = await resolveScopeKey(
        meta?.workspaceId ?? null,
        meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
      )
      const aads = meta ? workspaceObjectAadsForMeta(meta, next.id) : undefined
      const unsealed = await unsealFields(
        {
          ...next,
          secretKey: next.encryptedSecret,
          dek: readWrappedDek(next) ?? next.dek ?? null,
        },
        TOTP_FIELDS,
        resolved.key,
        aads?.dataAad,
        aads?.dekAad,
      )
      const restored = {
        issuer: unsealed.issuer ?? '',
        accountName: unsealed.accountName ?? '',
        secret: unsealed.secretKey ?? '',
        url: unsealed.url ?? '',
        algorithm: next.algorithm || 'SHA1',
        digits: String(next.digits || 6),
        period: String(next.period || 30),
      }
      editInitialSnapshotRef.current = JSON.stringify(restored)
      setIssuer(restored.issuer)
      setAccountName(restored.accountName)
      setSecret(restored.secret)
      setUrl(restored.url)
      setAlgorithm(restored.algorithm)
      setDigits(restored.digits)
      setPeriod(restored.period)
    } catch {
      setEditing(false)
    }
  }

  if (!mek) {
    return (
      <SidebarFrame
        dataSearchHit={`totp:${id}`}
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Smart Code"
        subtitle="Decrypting on this device"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white">Decrypting authenticator…</p>
      </SidebarFrame>
    )
  }

  if (loading) {
    return (
      <SidebarFrame
        dataSearchHit={`totp:${id}`}
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Smart Code"
        onClose={() => api.close()}
      >
        <p className="py-10 text-center text-xs text-white">Decrypting authenticator…</p>
      </SidebarFrame>
    )
  }

  if (!row) {
    return (
      <SidebarFrame
        dataSearchHit={`totp:${id}`}
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Smart Code"
        onClose={() => api.close()}
      >
        <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white">
          This authenticator could not be found.
        </p>
      </SidebarFrame>
    )
  }

  const cleanText = (value: string | null | undefined) =>
    value && !looksEncrypted(value) ? value : ''
  const title = cleanText(fields?.issuer) || cleanText(row.issuer) || 'Authenticator'
  const subtitle =
    cleanText(fields?.accountName) ||
    cleanText(row.accountName) ||
    `Added ${formatDateLabel(row.createdAt)}`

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
      let sealedPatch: ReturnType<typeof sealedTotpFieldPatch> = {}

      if (nextPublic) {
        const prepared = await buildTotpShareLink(
          { id: row.id, dek: wrappedDek, metadata: baseMeta },
          resolved.key,
          aads?.dataAad ?? null,
          aads?.dekAad ?? null,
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
      } else if (resolved.scheme === 'wdek_v1') {
        const rotated = await rotateTotpShareDekWithKey(
          fields,
          resolved.key,
          aads?.dataAad ?? null,
          aads?.dekAad ?? null,
        )
        if (!rotated) throw new Error('Unlock your vault to manage sharing')
        sealedPatch = sealedTotpFieldPatch(rotated.fields)
        wrappedDek = rotated.wrappedDek
        metadata = mergeMetadataJson(baseMeta, {
          ...(wrappedDek ? { dek: wrappedDek } : {}),
          isPublic: false,
          isGuest: false,
          isShared: false,
        })
      } else {
        const rotated = await rotateTotpShareDek(
          { id: row.id, dek: wrappedDek, metadata: baseMeta },
          resolved.key,
        )
        sealedPatch = sealedTotpFieldPatch(rotated.fields)
        wrappedDek = rotated.wrappedDek ?? wrappedDek
        metadata = mergeMetadataJson(rotated.metadata ?? baseMeta, {
          ...(wrappedDek ? { dek: wrappedDek } : {}),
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
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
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
      resourceType: 'smart code',
      resourceId: row.id,
      title,
      isPublic: Boolean(row.isPublic),
      accentColor: '#10B981',
      description:
        'A live link to this authenticator. The unlock key stays in the link itself and never touches the server.',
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

  if (editing) {
    return (
      <SidebarFrame
        dataSearchHit={`totp:${id}`}
        icon={<ShieldCheck size={15} />}
        accent="#10B981"
        title="Edit Smart Code"
        subtitle={subtitle}
        onBack={finishEdit}
        onClose={() => api.close()}
        headerActions={
          <ObjectHistoryControls
            kind="totp"
            id={row.id}
            current={row}
            disabled={busy}
            onRestored={restoreTotp}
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
            value={issuer}
            onChange={setIssuer}
            maxLength={120}
            placeholder="Service name"
            label="Issuer"
          />
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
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
          </div>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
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
                    <option key={value} value={value} className="bg-[var(--ob-surface)]">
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
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
              {error}
            </p>
          )}
        </form>
      </SidebarFrame>
    )
  }

  const secretValue = cleanText(fields?.secretKey) || null
  const code = secretValue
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
      dataSearchHit={`totp:${id}`}
      icon={<ShieldCheck size={15} />}
      accent="#10B981"
      title={title}
      titleAccessory={<SyncStatusDot kind="totp" id={row.id} />}
      subtitle={subtitle}
      onClose={() => api.close()}
      headerActions={
        <>
          <ObjectHistoryControls
            kind="totp"
            id={row.id}
            current={row}
            disabled={busy}
            onRestored={restoreTotp}
          />
          <ObjectSessionActions
            kind="totp"
            id={row.id}
            title={title}
            workspaceId={row.workspaceId ?? null}
          />
          <SidebarIconAction label="Edit authenticator" onClick={() => startEdit(row)}>
            <Pencil size={14} />
          </SidebarIconAction>
          <SidebarIconAction
            label={row.isPublic ? 'Manage sharing' : 'Share authenticator'}
            active={Boolean(row.isPublic)}
            onClick={openSharePanel}
          >
            {row.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
          </SidebarIconAction>
          <ObjectOverflowButton
            kind="totp"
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white">
            Encrypted · decrypts only on this device
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {shareCopied && (
              <span className="flex items-center gap-1 text-[11px] font-bold text-white">
                <Check size={12} /> Link copied
              </span>
            )}
            <SidebarGhostButton
              disabled={shareBusy || !fields?.secretKey}
              onClick={() => void copyTempLink()}
            >
              Temp link
            </SidebarGhostButton>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {code ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-center">
            <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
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
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white"
              >
                {copied ? (
                  <Check size={14} className="text-white" />
                ) : (
                  <Copy size={14} />
                )}
              </button>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--ob-surface)]">
                <div
                  className="h-full rounded-full bg-[#10B981] transition-[width] duration-1000 ease-linear"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="w-8 shrink-0 text-right font-mono text-[10px] text-white">
                {remaining}s
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-6 text-center">
            <p className="text-sm text-white">
              This authenticator key could not be read on this device.
            </p>
          </div>
        )}
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
            Details
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
            <div>
              <dt className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">Service</dt>
              <dd className="mt-1 truncate text-sm font-bold text-white">{cleanText(fields?.issuer) || '—'}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">Account</dt>
              <dd className="mt-1 truncate text-sm font-bold text-white">{cleanText(fields?.accountName) || '—'}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">Format</dt>
              <dd className="mt-1 text-sm font-bold text-white">
                {row.digits} digits · {row.period}s · {row.algorithm}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">Added</dt>
              <dd className="mt-1 text-sm font-bold text-white">{formatDateLabel(row.createdAt)}</dd>
            </div>
            {cleanText(fields?.url) && (
              <div className="col-span-2">
                <dt className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">Link</dt>
                <dd className="mt-1 truncate text-sm font-bold text-white">{cleanText(fields?.url)}</dd>
              </div>
            )}
          </dl>
        </div>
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
