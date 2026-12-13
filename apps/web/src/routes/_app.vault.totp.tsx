import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Check, CloudOff, Copy, Globe, GlobeLock, Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { VaultUnlock } from '../components/vault/VaultUnlock'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel } from '../lib/format'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import {
  encodeDekFragment,
  sealFields,
  unsealFields,
  unwrapDekBase64,
} from '../lib/vault-crypto'
import { generateTotp, secondsRemaining } from '../lib/totp'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import {
  deleteLocalTotpItem,
  listLocalTotpItems,
  saveLocalTotpItem,
} from '../lib/offline/totp-store'
import type { LocalTotpItem } from '../lib/offline/totp-store'
import { getCurrentSession } from '../server/session'
import type { TotpSecretRow, VaultKeychainEntry } from '../server/vault'
import {
  createTotpSecret,
  deleteTotpSecret,
  getTotpSecrets,
  getVaultKeychain,
  setTotpSecretPublic,
} from '../server/vault'

export const Route = createFileRoute('/_app/vault/totp')({
  head: () => ({ meta: [{ title: 'One-time passwords · Kylrix' }] }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const [keychain, items] = user
        ? await Promise.all([getVaultKeychain(), getTotpSecrets()])
        : [[], []]
      return { signedIn: Boolean(user), keychain, items, offline: false }
    } catch {
      return { signedIn: false, keychain: [], items: [], offline: true }
    }
  },
  component: TotpPage,
})

type TotpView = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'delete'
}

const TOTP_FIELDS = ['issuer', 'accountName', 'secretKey', 'url'] as const

function TotpCard({
  item,
  fields,
  now,
  onDelete,
  onToggleShare,
}: {
  item: TotpView
  fields: UnsealedVaultItem | undefined
  now: number
  onDelete: () => void
  onToggleShare: () => Promise<boolean>
}) {
  const [copied, setCopied] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)

  const secret = fields?.secretKey ?? null
  const readable = Boolean(secret) && secret !== item.encryptedSecret
  const code = readable
    ? generateTotp(secret, {
        step: item.period,
        digits: item.digits,
        algorithm: item.algorithm,
        timestamp: now,
      })
    : null
  const remaining = secondsRemaining(item.period, now)
  const progress = Math.round((remaining / item.period) * 100)

  const copy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  const share = async () => {
    if (shareBusy) return
    setShareBusy(true)
    setShareError(null)
    try {
      const didCopy = await onToggleShare()
      if (didCopy) {
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not update sharing')
    } finally {
      setShareBusy(false)
    }
  }

  return (
    <li className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
          <ShieldCheck size={14} className={readable ? 'text-[var(--ob-primary)]' : undefined} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
            {fields?.issuer || (readable ? 'Authenticator' : 'Encrypted authenticator')}
          </p>
          <p className="truncate text-xs text-[var(--ob-text-muted)]">
            {fields?.accountName || `Added ${formatDateLabel(item.createdAt)}`}
          </p>
        </div>
        {code ? (
          <div className="flex items-center gap-2">
            <span className="font-mono text-lg font-semibold tracking-[0.18em] text-[var(--ob-text-strong)]">
              {code.slice(0, Math.ceil(code.length / 2))} {code.slice(Math.ceil(code.length / 2))}
            </span>
            <button
              type="button"
              onClick={() => void copy()}
              aria-label="Copy code"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              {copied ? <Check size={14} className="text-[var(--ob-success)]" /> : <Copy size={14} />}
            </button>
          </div>
        ) : (
          <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
            {fields ? 'Unreadable' : 'Locked'}
          </span>
        )}
        {item.localOnly && (
          <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
            {item.pendingKind === 'create' ? 'On this device' : 'Waiting to sync'}
          </span>
        )}
        {fields && (
          <button
            type="button"
            onClick={() => void share()}
            disabled={shareBusy}
            aria-label={item.isPublic ? 'Stop sharing authenticator' : 'Share authenticator'}
            title={shareCopied ? 'Link copied' : item.isPublic ? 'Stop sharing' : 'Share'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${
              item.isPublic
                ? 'text-[var(--ob-success)] hover:bg-[var(--ob-hover)]'
                : 'text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            {shareCopied ? (
              <Check size={13} />
            ) : item.isPublic ? (
              <GlobeLock size={13} />
            ) : (
              <Globe size={13} />
            )}
          </button>
        )}
        {fields && (
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete authenticator"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
      {shareError && (
        <p className="mt-1 text-right text-[10px] text-[var(--ob-danger)]">{shareError}</p>
      )}
      {code && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--ob-chip)]">
            <div
              className="h-full rounded-full bg-[var(--ob-primary)] transition-[width] duration-1000 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="w-8 shrink-0 text-right text-[10px] font-medium text-[var(--ob-text-subtle)]">
            {remaining}s
          </span>
        </div>
      )}
    </li>
  )
}

function NewTotp({
  mek,
  offline,
  onSaved,
}: {
  mek: Uint8Array<ArrayBuffer>
  offline: boolean
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const [issuer, setIssuer] = useState('')
  const [accountName, setAccountName] = useState('')
  const [secret, setSecret] = useState('')
  const [algorithm, setAlgorithm] = useState('SHA1')
  const [digits, setDigits] = useState('6')
  const [period, setPeriod] = useState('30')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !secret.trim()) return
    setBusy(true)
    setError(null)
    try {
      const { encryptedFields, wrappedDek } = await sealFields(
        { issuer, accountName, secretKey: secret.trim().replace(/\s+/g, '') },
        TOTP_FIELDS,
        mek,
      )
      const account = issuer.trim() || accountName.trim() || 'Authenticator'
      const metadata = JSON.stringify({
        issuer: encryptedFields.issuer ?? null,
        accountName: encryptedFields.accountName ?? null,
        algorithm,
        digits: Number(digits),
        period: Number(period),
        dek: wrappedDek,
      })
      try {
        if (offline) throw new Error('offline')
        await createTotpSecret({
          data: {
            account,
            encryptedSecret: encryptedFields.secretKey ?? '',
            metadata,
          },
        })
      } catch {
        const pending: LocalTotpItem = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          encryptedSecret: encryptedFields.secretKey ?? '',
          accountName: encryptedFields.accountName ?? null,
          issuer: encryptedFields.issuer ?? null,
          url: null,
          dek: wrappedDek,
          algorithm,
          digits: Number(digits),
          period: Number(period),
          localOnly: true,
          pendingKind: 'create',
          pendingAccount: account,
          pendingMetadata: metadata,
        }
        await saveLocalTotpItem(pending)
      }
      setIssuer('')
      setAccountName('')
      setSecret('')
      setAlgorithm('SHA1')
      setDigits('6')
      setPeriod('30')
      setOpen(false)
      onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the authenticator')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
      >
        <Plus size={15} />
        Add authenticator
      </button>
    )
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="mb-4 flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4"
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <input
          value={issuer}
          onChange={(event) => setIssuer(event.target.value)}
          placeholder="Service (e.g. GitHub)"
          className={inputClass}
        />
        <input
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
          placeholder="Account name"
          className={inputClass}
        />
        <input
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          placeholder="Base32 secret"
          autoComplete="off"
          className={inputClass}
        />
        <select
          value={algorithm}
          onChange={(event) => setAlgorithm(event.target.value)}
          className={inputClass}
        >
          <option value="SHA1">SHA-1</option>
          <option value="SHA256">SHA-256</option>
          <option value="SHA512">SHA-512</option>
        </select>
        <select
          value={digits}
          onChange={(event) => setDigits(event.target.value)}
          className={inputClass}
        >
          <option value="6">6 digits</option>
          <option value="8">8 digits</option>
        </select>
        <select
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
          className={inputClass}
        >
          <option value="30">30 seconds</option>
          <option value="60">60 seconds</option>
        </select>
      </div>
      <p className="text-[11px] text-[var(--ob-text-subtle)]">
        Paste the setup key from the service. It is encrypted on this device before saving.
      </p>
      {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy || !secret.trim()}
          className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save authenticator'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

function TotpPage() {
  const { signedIn, keychain, items, offline } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [mek, setMek] = useState<Uint8Array<ArrayBuffer> | null>(null)
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [now, setNow] = useState(() => Date.now())
  const [cachedKeychain, setCachedKeychain] = useState<VaultKeychainEntry[]>([])
  const [cachedItems, setCachedItems] = useState<TotpSecretRow[]>([])
  const [localItems, setLocalItems] = useState<LocalTotpItem[]>([])
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  const refreshLocal = async () => {
    setLocalItems(await listLocalTotpItems())
  }

  useEffect(() => {
    const state = { cancelled: false }
    void listLocalTotpItems().then((rows) => {
      if (!state.cancelled) setLocalItems(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [])

  useEffect(() => {
    if (offline || !signedIn) return
    void writeCache('vault:keychain', keychain)
    void writeCache('vault:totp', items)
  }, [offline, signedIn, keychain, items])

  useEffect(() => {
    if (!offline) return
    const state = { cancelled: false }
    void Promise.all([
      readCache<VaultKeychainEntry>('vault:keychain'),
      readCache<TotpSecretRow>('vault:totp'),
    ]).then(([cachedChain, cachedRows]) => {
      if (state.cancelled) return
      setCachedKeychain(cachedChain)
      setCachedItems(cachedRows)
    })
    return () => {
      state.cancelled = true
    }
  }, [offline])

  useEffect(() => {
    if (offline || localItems.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const item of localItems) {
          if (item.pendingKind === 'delete') {
            await deleteTotpSecret({ data: { id: item.id } })
          } else {
            await createTotpSecret({
              data: {
                account: item.pendingAccount ?? 'Authenticator',
                encryptedSecret: item.encryptedSecret,
                metadata: item.pendingMetadata ?? null,
              },
            })
          }
          await deleteLocalTotpItem(item.id)
          pushed.push(item.id)
        }
        setLocalItems((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalItems((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [offline, localItems, router, onlineTick])

  const allItems = useMemo<TotpView[]>(() => {
    const source = offline ? cachedItems : items
    const localById = new Map(localItems.map((row) => [row.id, row]))
    const deletedIds = new Set(
      localItems.filter((row) => row.pendingKind === 'delete').map((row) => row.id),
    )
    const seen = new Set<string>()
    const merged: TotpView[] = []
    for (const item of source) {
      if (deletedIds.has(item.id)) continue
      seen.add(item.id)
      merged.push(localById.get(item.id) ?? item)
    }
    for (const item of localItems) {
      if (seen.has(item.id) || item.pendingKind === 'delete') continue
      seen.add(item.id)
      merged.push(item)
    }
    return merged
  }, [offline, cachedItems, items, localItems])

  useEffect(() => {
    if (!mek) {
      setUnsealed({})
      return
    }
    const state = { cancelled: false }
    const run = async () => {
      const entries = await Promise.all(
        allItems.map(async (item) => {
          const fields = await unsealFields(
            { ...item, secretKey: item.encryptedSecret },
            TOTP_FIELDS,
            mek,
          )
          return [item.id, fields] as const
        }),
      )
      if (!state.cancelled) setUnsealed(Object.fromEntries(entries))
    }
    void run()
    return () => {
      state.cancelled = true
    }
  }, [mek, allItems])

  useEffect(() => {
    if (!mek) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [mek])

  const unlocked = Boolean(mek)
  const lock = () => {
    setMek(null)
    setUnsealed({})
  }

  const removeItem = async (id: string) => {
    const row = allItems.find((item) => item.id === id)
    if (row?.pendingKind === 'create') {
      await deleteLocalTotpItem(id)
      await refreshLocal()
      return
    }
    try {
      if (offline) throw new Error('offline')
      await deleteTotpSecret({ data: { id } })
      await router.invalidate()
    } catch {
      if (!row) return
      await saveLocalTotpItem({ ...row, localOnly: true, pendingKind: 'delete' })
      await refreshLocal()
    }
  }

  const chain = offline ? cachedKeychain : keychain
  const refreshAfterSave = async () => {
    await refreshLocal()
    if (!offline) await router.invalidate()
  }

  const toggleShare = async (item: TotpView): Promise<boolean> => {
    if (!mek) throw new Error('Unlock your vault first')
    if (item.localOnly) throw new Error('Sync this authenticator first')
    if (offline) throw new Error('Connect to change sharing')
    const next = !item.isPublic
    await setTotpSecretPublic({ data: { id: item.id, isPublic: next } })
    let copied = false
    if (next) {
      const dek = await unwrapDekBase64({ dek: item.dek }, mek)
      if (!dek) throw new Error('This authenticator has no unlock key yet')
      const url = `${window.location.origin}/vault/totp/${item.id}#${encodeDekFragment(dek)}`
      await navigator.clipboard.writeText(url)
      copied = true
    }
    await refreshAfterSave()
    return copied
  }

  const codes = useMemo(
    () => allItems.map((item) => ({ item, fields: unsealed[item.id] })),
    [allItems, unsealed],
  )

  return (
    <>
      <PageHeader
        title="TOTPs"
        description={
          unlocked
            ? 'Codes are generated on this device. Lock when you are done.'
            : 'Codes are generated on this device, never on a server. Unlock to start.'
        }
        action={
          unlocked ? (
            <button
              type="button"
              onClick={lock}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Lock size={15} />
              Lock
            </button>
          ) : undefined
        }
      />

      {active && (
        <p className="mb-4 text-xs text-[var(--ob-text-subtle)]">
          Authenticators are personal and not shared into workspaces.
        </p>
      )}

      {offline && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Codes still generate on this device from saved authenticators.</span>
        </div>
      )}

      {offline && chain.length === 0 && allItems.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="Authenticators not saved on this device"
          description="Open your vault once while online so authenticators can unlock here next time."
        />
      ) : !signedIn && !offline ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="Sign in to see your authenticators"
          description="TOTP entries belong to your account and are decrypted only on your devices."
          action={
            <SignInButton />
          }
        />
      ) : allItems.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="No authenticators yet"
          description="TOTP entries you add in a Kylrix app will appear here with live codes."
        />
      ) : (
        <>
          {!unlocked && (
            <div className="mb-4">
              <VaultUnlock keychain={chain} onUnlock={setMek} />
            </div>
          )}
          {mek && (
            <NewTotp mek={mek} offline={offline} onSaved={() => void refreshAfterSave()} />
          )}
          <ul className="flex flex-col gap-2">
            {codes.map(({ item, fields }) => (
              <TotpCard
                key={item.id}
                item={item}
                fields={fields}
                now={now}
                onDelete={() => void removeItem(item.id)}
                onToggleShare={() => toggleShare(item)}
              />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
