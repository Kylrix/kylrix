import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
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
import { readCache } from '../../lib/offline/store'
import {
  deleteLocalTotpItem,
  listLocalTotpItems,
  saveLocalTotpItem,
} from '../../lib/offline/totp-store'
import type { LocalTotpItem } from '../../lib/offline/totp-store'
import { formatDateLabel } from '../../lib/format'
import { generateTotp, secondsRemaining } from '../../lib/totp'
import type { UnsealedVaultItem } from '../../lib/vault-crypto'
import {
  encodeDekFragment,
  sealFields,
  TOTP_FIELDS,
  unsealFields,
  unwrapDekBase64,
} from '../../lib/vault-crypto'
import {
  deleteTotpSecret,
  getTotpSecrets,
  getVaultKeychain,
  setTotpSecretPublic,
  updateTotpSecret,
} from '../../server/vault'
import type { TotpSecretRow, VaultKeychainEntry } from '../../server/vault'

type TotpView = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
}

export function TotpDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const router = useRouter()
  const { mek, setMek } = useVaultSession()
  const [row, setRow] = useState<TotpView | null>(null)
  const [fields, setFields] = useState<UnsealedVaultItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [keychain, setKeychain] = useState<VaultKeychainEntry[]>([])
  const [editing, setEditing] = useState(false)
  const [issuer, setIssuer] = useState('')
  const [accountName, setAccountName] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())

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
      let remote: TotpSecretRow | null = null
      try {
        const rows = await getTotpSecrets()
        remote = rows.find((item) => item.id === id) ?? null
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (local?.pendingKind === 'delete') {
        setLoading(false)
        return
      }
      let next: TotpView | null = local ?? remote
      if (!next) {
        const cached = await readCache<TotpSecretRow>('vault:totp').catch(() => [])
        next = cached.find((item) => item.id === id) ?? null
      }
      if (isCancelled()) return
      setRow(next)
      if (next && mek) {
        try {
          const unsealed = await unsealFields(
            { ...next, secretKey: next.encryptedSecret },
            TOTP_FIELDS,
            mek,
          )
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

  useEffect(() => {
    if (!mek || !fields?.secretKey) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [mek, fields?.secretKey])

  const startEdit = () => {
    setIssuer(fields?.issuer ?? '')
    setAccountName(fields?.accountName ?? '')
    setSecret(fields?.secretKey ?? '')
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    if (!row || !mek || busy) return
    if (!issuer.trim() || !accountName.trim() || !secret.trim()) {
      setError('Issuer, account name, and secure key are required')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          issuer,
          accountName,
          secretKey: secret.trim().replace(/\s+/g, ''),
          url: fields?.url ?? '',
        },
        TOTP_FIELDS,
        mek,
        row.dek,
      )
      const account = issuer.trim() || accountName.trim() || 'Authenticator'
      const metadata = JSON.stringify({
        issuer: encryptedFields.issuer ?? null,
        accountName: encryptedFields.accountName ?? null,
        url: encryptedFields.url ?? null,
        algorithm: row.algorithm,
        digits: row.digits,
        period: row.period,
        dek: wrappedDek,
      })
      const nextEncryptedSecret = encryptedFields.secretKey ?? row.encryptedSecret
      const updated: TotpView = {
        ...row,
        accountName: encryptedFields.accountName ?? null,
        issuer: encryptedFields.issuer ?? null,
        url: encryptedFields.url ?? null,
        encryptedSecret: nextEncryptedSecret,
        dek: wrappedDek,
      }
      try {
        await updateTotpSecret({
          data: {
            id: row.id,
            account,
            encryptedSecret: nextEncryptedSecret,
            metadata,
          },
        })
        setRow({ ...updated, localOnly: false, pendingKind: undefined })
        await router.invalidate()
      } catch {
        const pending: LocalTotpItem = {
          ...updated,
          localOnly: true,
          pendingKind: 'update',
          pendingAccount: account,
          pendingMetadata: metadata,
        }
        await saveLocalTotpItem(pending)
        setRow(pending)
      }
      setFields({
        issuer,
        accountName,
        secretKey: secret.trim().replace(/\s+/g, ''),
        url: fields?.url ?? null,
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

  const toggleShare = async () => {
    if (!row || !mek || shareBusy) return
    setShareBusy(true)
    setError(null)
    try {
      if (row.localOnly) throw new Error('Sync this authenticator first')
      const next = !row.isPublic
      await setTotpSecretPublic({ data: { id: row.id, isPublic: next } })
      if (next) {
        const dek = await unwrapDekBase64({ dek: row.dek }, mek)
        if (!dek) throw new Error('This authenticator has no unlock key yet')
        const url = `${window.location.origin}/vault/totp/${row.id}#${encodeDekFragment(dek)}`
        await navigator.clipboard.writeText(url)
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
      setRow({ ...row, isPublic: next })
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
      await router.invalidate()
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
      if (row.pendingKind === 'create') {
        await deleteLocalTotpItem(row.id)
      } else {
        try {
          await deleteTotpSecret({ data: { id: row.id } })
          await router.invalidate()
        } catch {
          await saveLocalTotpItem({ ...row, localOnly: true, pendingKind: 'delete' })
        }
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
        <VaultUnlock keychain={keychain} onUnlock={(nextMek) => setMek(nextMek)} />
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
  const readable = Boolean(secretValue) && secretValue !== row.encryptedSecret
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
            onClick={() => void toggleShare()}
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
