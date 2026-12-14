import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Check, CloudOff, Copy, Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { VaultUnlock } from '../components/vault/VaultUnlock'
import { TotpComposer } from '../components/vault/TotpComposer'
import { useVaultSession } from '../components/vault/VaultSession'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useLongPress } from '../components/context-menu/useLongPress'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import {
  encodeDekFragment,
  looksEncrypted,
  TOTP_FIELDS,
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
  updateTotpSecret,
} from '../server/vault'

export const Route = createFileRoute('/_app/totp')({
  head: () => ({ meta: [{ title: 'One-time passwords · Kylrix' }] }),
  loader: async () => {
    try {
      const [user, keychain, items] = await Promise.all([
        getCurrentSession(),
        getVaultKeychain(),
        getTotpSecrets(),
      ])
      return { signedIn: Boolean(user), keychain, items, offline: false }
    } catch {
      return { signedIn: false, keychain: [], items: [], offline: true }
    }
  },
  component: TotpPage,
})

type TotpView = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
}

function TotpCard({
  item,
  fields,
  now,
  onOpen,
  onDelete,
  onToggleShare,
  onCopyLink,
}: {
  item: TotpView
  fields: UnsealedVaultItem | undefined
  now: number
  onOpen: () => void
  onDelete: () => void
  onToggleShare: () => Promise<boolean>
  onCopyLink: () => Promise<void>
}) {
  const { openMenu } = useContextMenu()
  const [copied, setCopied] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const [faviconFailed, setFaviconFailed] = useState(false)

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
  const radius = 10
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (progress / 100) * circumference

  const rawIssuer = fields?.issuer ?? item.issuer
  const issuerEncrypted = looksEncrypted(rawIssuer)
  const issuerTitle = issuerEncrypted
    ? 'Encrypted Code'
    : rawIssuer || 'Smart Code'
  const rawAccount = fields?.accountName ?? item.accountName
  const accountLabel = looksEncrypted(rawAccount)
    ? '••••••••'
    : rawAccount || 'No account info'
  const rawUrl = fields?.url ?? item.url
  const faviconUrl = (() => {
    if (!rawUrl || looksEncrypted(rawUrl)) return null
    try {
      const host = new URL(rawUrl).hostname
      return `https://www.google.com/s2/favicons?domain=${host}&sz=64`
    } catch {
      return null
    }
  })()
  const issuerInitials = !issuerEncrypted && rawIssuer ? rawIssuer.trim().charAt(0).toUpperCase() : '?'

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

  const copyLink = async () => {
    setShareError(null)
    try {
      await onCopyLink()
      setShareCopied(true)
      window.setTimeout(() => setShareCopied(false), 1600)
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not copy link')
    }
  }

  const showMenu = () => {
    openMenu({
      title: `Smart code: ${issuerTitle}`,
      items: buildObjectMenuItems({
        kind: 'totp',
        title: issuerTitle,
        isPublic: item.isPublic,
        onOpen,
        onCopyText: code ? () => navigator.clipboard.writeText(code) : undefined,
        onToggleShare: share,
        onCopyLink: copyLink,
        onDelete: () => onDelete(),
      }),
    })
  }

  const { longPressHandlers, consumeClick } = useLongPress(showMenu)

  return (
    <li
      {...longPressHandlers}
      onClick={() => {
        if (consumeClick()) return
        onOpen()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        showMenu()
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      role="button"
      tabIndex={0}
      className="ob-depth-card group flex h-full cursor-pointer flex-col gap-4 rounded-3xl border-2 border-white/20 bg-[#000000] p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#10B981]"
    >
      <div className="flex w-full min-w-0 items-center gap-3.5">
        <div className="flex h-[52px] w-[52px] flex-shrink-0 items-center justify-center rounded-2xl border-2 border-white/20 bg-[#161412] transition-colors group-hover:border-[#10B981]/60">
          {faviconUrl && !faviconFailed ? (
            <img
              src={faviconUrl}
              alt={issuerTitle}
              onError={() => setFaviconFailed(true)}
              className="h-7 w-7 rounded-md"
            />
          ) : (
            <span className="text-xl font-black text-emerald-500 [font-family:var(--font-display)]">
              {issuerInitials}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            <div className="min-w-0 flex-1 truncate text-[1.05rem] font-extrabold leading-tight text-white [font-family:var(--font-display)]">
              {issuerTitle}
            </div>
            {item.localOnly && (
              <span className="shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                {item.pendingKind === 'create' ? 'On this device' : 'Waiting to sync'}
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-sm font-medium text-white/70">
            {accountLabel}
          </div>
        </div>
      </div>

      <div className="mt-auto flex w-full items-center justify-between gap-4 border-t-2 border-white/10 pt-4">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xl font-black tracking-wider text-emerald-500">
            {code
              ? `${code.substring(0, 3)} ${code.substring(3)}`
              : '••• •••'}
          </span>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              void copy()
            }}
            disabled={!code}
            aria-label="Copy code"
            className="rounded-xl border border-emerald-500/10 bg-emerald-500/5 p-2 text-emerald-500 transition-colors hover:bg-emerald-500/10 disabled:opacity-40"
          >
            {copied ? (
              <Check className="h-[15px] w-[15px]" />
            ) : (
              <Copy className="h-[15px] w-[15px]" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`min-w-[22px] text-right text-xs font-black ${
              remaining <= 5 ? 'text-red-500' : 'text-[#9B9691]'
            }`}
          >
            {remaining}s
          </span>
          <div className="relative inline-flex items-center justify-center">
            <svg className="h-7 w-7 -rotate-90">
              <circle
                cx="14"
                cy="14"
                r={radius}
                className="fill-transparent stroke-white/5"
                strokeWidth="2.5"
              />
              <circle
                cx="14"
                cy="14"
                r={radius}
                className={`fill-transparent transition-[stroke-dashoffset] duration-1000 ${
                  remaining <= 5 ? 'stroke-[#EF4444]' : 'stroke-[#10B981]'
                }`}
                strokeWidth="2.5"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        <div
          className="flex items-center gap-0.5"
          onClick={(event) => event.stopPropagation()}
        >
          <ShareStatusButton
            isPublic={item.isPublic}
            accentColor="#10B981"
            busy={shareBusy}
            copied={shareCopied}
            onClick={() => share()}
            label={item.isPublic ? 'Stop sharing authenticator' : 'Share authenticator'}
          />
          {fields && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Delete authenticator"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white/40 opacity-100 transition-all hover:bg-white/[0.08] hover:text-red-400 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
      {shareError && (
        <p className="text-right text-[10px] text-red-400">{shareError}</p>
      )}
    </li>
  )
}

function TotpPage() {
  const { signedIn, keychain, items, offline } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { mek, setMek } = useVaultSession()
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [now, setNow] = useState(() => Date.now())
  const [creating, setCreating] = useState(false)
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
    const handler = () => {
      void listLocalTotpItems().then(setLocalItems)
      void router.invalidate()
    }
    window.addEventListener('kylrix:totp-changed', handler)
    return () => window.removeEventListener('kylrix:totp-changed', handler)
  }, [router])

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
          } else if (item.pendingKind === 'update') {
            await updateTotpSecret({
              data: {
                id: item.id,
                account: item.pendingAccount ?? 'Authenticator',
                encryptedSecret: item.encryptedSecret,
                metadata: item.pendingMetadata ?? null,
              },
            })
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
      const url = `${window.location.origin}/totp/${item.id}#${encodeDekFragment(dek)}`
      await navigator.clipboard.writeText(url)
      copied = true
    }
    await refreshAfterSave()
    return copied
  }


  const copyTotpLink = async (item: TotpView) => {
    if (!mek) throw new Error('Unlock your vault first')
    const dek = await unwrapDekBase64({ dek: item.dek }, mek)
    if (!dek) throw new Error('This authenticator has no unlock key yet')
    await navigator.clipboard.writeText(
      `${window.location.origin}/totp/${item.id}#${encodeDekFragment(dek)}`,
    )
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
          action={<SignInButton />}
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
            <>
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="mb-4 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
              >
                <Plus size={15} />
                Add Smart Code
              </button>
              <TotpComposer
                open={creating}
                onClose={() => setCreating(false)}
                offline={offline}
                onSaved={() => void refreshAfterSave()}
              />
            </>
          )}
          <ul className="flex max-w-3xl flex-col gap-3.5">
            {codes.map(({ item, fields }) => (
              <TotpCard
                key={item.id}
                item={item}
                fields={fields}
                now={now}
                onOpen={() => openDetail('totp', item.id)}
                onDelete={() => void removeItem(item.id)}
                onToggleShare={() => toggleShare(item)}
                onCopyLink={() => copyTotpLink(item)}
              />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
