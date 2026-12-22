import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { Check, Copy, Lock, Plus, ShieldCheck, Timer } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { TotpComposer } from '../components/vault/TotpComposer'
import { TotpDetailSidebar } from '../components/vault/TotpDetailSidebar'
import { useVaultSession } from '../components/vault/VaultSession'
import { useNativeSidebar } from '../components/sidebar/NativeSidebar'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { useLongPress } from '../components/context-menu/useLongPress'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useWorkspace, workspaceScopeId } from '../components/workspace/WorkspaceProvider'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import {
  looksEncrypted,
  TOTP_FIELDS,
  unsealFields,
} from '../lib/vault-crypto'
import { parseWorkspaceObjectKeyMeta, workspaceObjectAad } from '../lib/workspace-keys'
import {
  buildTotpShareLink,
  buildTotpTempShareUrl,
  mergeMetadataJson,
  readWrappedDek,
  sealedTotpFieldPatch,
} from '../lib/vault-share'
import { generateTotp, secondsRemaining } from '../lib/totp'
import {
  buildPendingTotpDelete,
  buildPendingTotpUpdate,
  deleteLocalTotpItem,
  saveLocalTotpItem,
} from '../lib/offline/totp-store'
import type { LocalTotpItem } from '../lib/offline/totp-store'
import { getCurrentSession } from '../server/session'
import type { TotpSecretRow } from '../server/vault'
import { getTotpSecrets, setTotpSecretPublic } from '../server/vault'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import {
  resolveCachedShelfUserId,
  vaultItemMatchesScope,
  vaultTotpCacheKey,
  vaultTotpFallbackKey,
  writeVaultTotpCache,
} from '../lib/local-first/vault-cache'

export const Route = createFileRoute('/_app/codes')({
  head: () => staticPageHead('codes'),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        userId: snapshot?.user?.id ?? null,
        offline: false,
      }
    }
    try {
      const user = await getCurrentSession()
      return {
        signedIn: Boolean(user),
        userId: user?.id ?? null,
        offline: false,
      }
    } catch {
      return { signedIn: false, userId: null, offline: true }
    }
  },
  component: TotpPage,
})

type TotpView = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingMetadata?: string | null
}

function totpTitle(item: TotpView, fields: UnsealedVaultItem | undefined): string {
  const candidates = [fields?.issuer, fields?.accountName, item.issuer, item.accountName, item.account]
  for (const candidate of candidates) {
    if (candidate && !looksEncrypted(candidate)) return candidate
  }
  return 'Smart code'
}

function TotpCard({
  item,
  fields,
  now,
  onOpen,
  onCollaboratorKeys,
  onOpenShare,
  onTempLink,
  onDelete,
}: {
  item: TotpView
  fields: UnsealedVaultItem | undefined
  now: number
  onOpen: () => void
  onCollaboratorKeys: () => void
  onOpenShare: () => void
  onTempLink: () => Promise<boolean>
  onDelete: () => void | Promise<void>
}) {
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const [copied, setCopied] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const [faviconFailed, setFaviconFailed] = useState(false)

  const secret = fields?.secretKey ?? null
  const readable =
    Boolean(secret) && (secret !== item.encryptedSecret || !looksEncrypted(item.encryptedSecret))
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

  const tempLink = async () => {
    if (shareBusy) return
    setShareBusy(true)
    setShareError(null)
    try {
      const didCopy = await onTempLink()
      if (didCopy) {
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not copy temporary link')
    } finally {
      setShareBusy(false)
    }
  }

  const showMenu = () => {
    openMenu({
      title: `Smart code: ${issuerTitle}`,
      items: buildObjectMenuItems({
        kind: 'totp',
        title: issuerTitle,
        isPublic: item.isPublic,
        moveItems: getMoveItems({
          kind: 'totp',
          id: item.id,
          title: issuerTitle,
          row: item,
          sourceWorkspaceId: item.workspaceId ?? null,
        }),
        onOpen,
        onCollaboratorKeys,
        onCopyText: code ? () => navigator.clipboard.writeText(code) : undefined,
        onToggleShare: onOpenShare,
        onDelete,
      }),
    })
  }

  const { longPressHandlers, consumeClick } = useLongPress(showMenu)

  return (
    <li
      data-search-hit={`totp:${item.id}`}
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
      className="ob-depth-card group flex h-full cursor-pointer flex-col gap-4 rounded-3xl border-2 border-white/20 bg-[var(--ob-surface)] p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#10B981]"
    >
      <div className="flex w-full min-w-0 items-center gap-3.5">
        <div className="flex h-[52px] w-[52px] flex-shrink-0 items-center justify-center rounded-2xl border-2 border-white/20 bg-[var(--ob-canvas)] transition-colors group-hover:border-[#10B981]/60">
          {faviconUrl && !faviconFailed ? (
            <img
              src={faviconUrl}
              alt={issuerTitle}
              onError={() => setFaviconFailed(true)}
              className="h-7 w-7 rounded-md"
            />
          ) : (
            <span className="text-xl font-black text-white [font-family:var(--font-display)]">
              {issuerInitials}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            <div className="min-w-0 flex-1 truncate text-[1.05rem] font-extrabold leading-tight text-white [font-family:var(--font-display)]">
              {issuerTitle}
            </div>
            <SyncStatusDot kind="totp" id={item.id} />
          </div>
          <div className="mt-0.5 truncate text-sm font-medium text-white">
            {accountLabel}
          </div>
        </div>
      </div>

      <div className="mt-auto flex w-full items-center justify-between gap-4 border-t-2 border-white/10 pt-4">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xl font-black tracking-wider text-white">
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
            className="rounded-xl border border-emerald-500/10 bg-emerald-500/5 p-2 text-white transition-colors hover:bg-emerald-500/10 disabled:opacity-40"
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
              remaining <= 5 ? 'text-white' : 'text-white'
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
          <button
            type="button"
            onClick={() => void tempLink()}
            disabled={shareBusy}
            aria-label="Copy 90 second link"
            title="Copy a link that works for 90 seconds"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[var(--ob-canvas)] text-white transition-colors hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Timer size={15} />
          </button>
          <ShareStatusButton
            isPublic={item.isPublic}
            accentColor="#10B981"
            busy={false}
            copied={shareCopied}
            onClick={() => onOpenShare()}
            label={item.isPublic ? 'Manage sharing' : 'Share authenticator'}
          />
        </div>
      </div>
      {shareError && (
        <p className="text-right text-[10px] text-white">{shareError}</p>
      )}
    </li>
  )
}

function TotpPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const { active, defaultWorkspaceName } = useWorkspace()
  const sidebar = useNativeSidebar()
  const { openShare } = useShareSidebar()
  const { openCollaboratorKeys, confirmDelete } = useObjectSidebar()
  const openDetail = (id: string) => {
    sidebar.open({
      key: `totp-detail-${id}`,
      width: 480,
      render: (api) => <TotpDetailSidebar api={api} id={id} />,
    })
  }
  const { mek, setMek, ensureVaultReadyForUse, requireVaultUnlocked, resolveScopeKey } = useVaultSession()
  const [signedIn, setSignedIn] = useState(loaderData.signedIn)
  const [userId, setUserId] = useState(loaderData.userId)
  const [offline, setOffline] = useState(loaderData.offline)
  const [items, setItems] = useState<TotpSecretRow[]>([])
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [now, setNow] = useState(() => Date.now())
  const [creating, setCreating] = useState(false)
  const activeScope = active ? workspaceScopeId(active) : null
  const cacheKey = userId ? vaultTotpCacheKey(userId, activeScope) : '__totp_empty__'
  const fallbackKey = userId ? vaultTotpFallbackKey(userId) : undefined
  const cachedItems = useCachedRows<TotpSecretRow>(cacheKey, fallbackKey)
  const { rows: localItems } = useLocalRows<LocalTotpItem>('totp')
  useEffect(() => {
    const shellUserId = shell.user?.id ?? null
    if (shellUserId) {
      setUserId((current) => (current === shellUserId ? current : shellUserId))
      setSignedIn(true)
      return
    }
    if (shell.user === null) {
      setSignedIn(false)
      setUserId(null)
      setItems([])
    }
  }, [shell.user?.id, shell.user])

  useEffect(() => {
    if (typeof window === 'undefined') return
    let cancelled = false
    const recover = async () => {
      if (signedIn && userId) return
      try {
        const user = await getCurrentSession()
        if (!cancelled && user?.id) {
          setUserId(user.id)
          setSignedIn(true)
          setOffline(false)
          setRevalidateTick((tick) => tick + 1)
          return
        }
      } catch {
        /* fall back to cached identity */
      }
      const cachedUserId = await resolveCachedShelfUserId()
      if (!cancelled && cachedUserId) {
        setUserId(cachedUserId)
        setSignedIn(true)
        if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
          setOffline(false)
          setRevalidateTick((tick) => tick + 1)
        }
      }
    }
    void recover()
    const onOnline = () => {
      setOffline(false)
      setRevalidateTick((tick) => tick + 1)
      void recover()
    }
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      window.removeEventListener('online', onOnline)
    }
  }, [signedIn, userId])

  useEffect(() => {
    if (!signedIn || !userId || offline) return
    let cancelled = false
    const run = async () => {
      try {
        const rows = await getTotpSecrets()
        if (cancelled) return
        if (!Array.isArray(rows)) return
        setItems(rows)
        await writeVaultTotpCache(userId, activeScope, rows)
      } catch {
        if (!cancelled && typeof navigator !== 'undefined' && navigator.onLine === false) {
          setOffline(true)
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [signedIn, userId, activeScope, offline, revalidateTick])

  useEffect(() => {
    const onChanged = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      setOffline(false)
      setRevalidateTick((tick) => tick + 1)
    }
    window.addEventListener('kylrix:totp-changed', onChanged)
    return () => window.removeEventListener('kylrix:totp-changed', onChanged)
  }, [])

  useEffect(() => {
    if (!signedIn || offline || mek) return
    void ensureVaultReadyForUse().catch(() => undefined)
  }, [signedIn, offline, mek, revalidateTick, ensureVaultReadyForUse])

  useEffect(() => {
    const openComposer = () => setCreating(true)
    window.addEventListener('kylrix:totp-add', openComposer)
    return () => window.removeEventListener('kylrix:totp-add', openComposer)
  }, [])

  const allItems = useMemo<TotpView[]>(() => {
    return mergeLocalRows<TotpSecretRow>(items, cachedItems, localItems)
  }, [cachedItems, items, localItems])
  const keychainAllowed = active?.keychainScope !== false

  const scopedItems = useMemo(
    () =>
      keychainAllowed
        ? allItems.filter((item) => vaultItemMatchesScope(item, activeScope))
        : [],
    [allItems, activeScope, keychainAllowed],
  )

  useEffect(() => {
    if (!mek || !keychainAllowed) {
      setUnsealed({})
      return
    }
    const state = { cancelled: false }
    const run = async () => {
      const entries = await Promise.all(
        scopedItems.map(async (item) => {
          try {
            const meta = parseWorkspaceObjectKeyMeta(item.pendingMetadata ?? item.metadata)
            const resolved = await resolveScopeKey(
              meta?.workspaceId ?? item.workspaceId ?? activeScope,
              meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
            )
            const aad = meta
              ? workspaceObjectAad({
                  workspaceId: meta.workspaceId,
                  objectId: item.id,
                  workspaceKeyId: meta.workspaceKeyId,
                  epoch: meta.epoch,
                })
              : undefined
            const fields = await unsealFields(
              {
                ...item,
                secretKey: item.encryptedSecret,
                dek: readWrappedDek(item) ?? item.dek,
              },
              TOTP_FIELDS,
              resolved.key,
              aad,
            )
            return [item.id, fields] as const
          } catch {
            return [item.id, undefined] as const
          }
        }),
      )
      if (!state.cancelled) setUnsealed(Object.fromEntries(entries))
    }
    void run()
    return () => {
      state.cancelled = true
    }
  }, [mek, scopedItems, keychainAllowed, activeScope, resolveScopeKey])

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
    if (!row) return
    if (row.localOnly && row.pendingKind === 'create') {
      await deleteLocalTotpItem(id)
      await cancelPending('totp', id)
    } else {
      await saveLocalTotpItem(buildPendingTotpDelete(row))
      await enqueuePending('totp', id, 'delete')
      nudgeSync()
    }
  }

  const runShareUpdate = async (
    item: TotpView,
    nextPublic: boolean,
    activeKey: Uint8Array<ArrayBuffer>,
    objectAad: string | null,
  ): Promise<string | null> => {
    const baseMeta = item.pendingMetadata ?? item.metadata
    let wrappedDek = readWrappedDek(item) ?? item.dek
    let metadata = baseMeta
    let linkUrl: string | null = null
    let sealedPatch: ReturnType<typeof sealedTotpFieldPatch> = {}

    if (nextPublic) {
      const prepared = await buildTotpShareLink(
        { id: item.id, dek: wrappedDek, metadata: baseMeta },
        activeKey,
        objectAad,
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

    if (!(item.localOnly && item.pendingKind === 'create')) {
      await setTotpSecretPublic({ data: { id: item.id, isPublic: nextPublic } })
    }

    const pending = buildPendingTotpUpdate(item, {
      ...sealedPatch,
      isPublic: nextPublic,
      isGuest: nextPublic,
      isShared: nextPublic,
      dek: wrappedDek,
      pendingMetadata: metadata,
      shareChanged: true,
    })
    await saveLocalTotpItem(pending)
    await enqueuePending('totp', item.id, 'upsert')
    nudgeSync()
    window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
    return nextPublic ? linkUrl : null
  }

  const updateShareState = async (
    item: TotpView,
    nextPublic: boolean,
    reason: string,
  ): Promise<string | null> => {
    return new Promise<string | null>((resolve, reject) => {
      requireVaultUnlocked(
        reason,
        async () => {
          try {
            const meta = parseWorkspaceObjectKeyMeta(item.pendingMetadata ?? item.metadata)
            const resolved = await resolveScopeKey(
              meta?.workspaceId ?? item.workspaceId ?? activeScope,
              meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
            )
            const aad = meta
              ? workspaceObjectAad({
                  workspaceId: meta.workspaceId,
                  objectId: item.id,
                  workspaceKeyId: meta.workspaceKeyId,
                  epoch: meta.epoch,
                })
              : null
            resolve(await runShareUpdate(item, nextPublic, resolved.key, aad))
          } catch (caught) {
            reject(caught instanceof Error ? caught : new Error('Could not update sharing'))
          }
        },
        () => reject(new Error('Vault access is needed to manage sharing')),
      )
    })
  }

  const shareItem = (item: TotpView, fields: UnsealedVaultItem | undefined) => {
    const title = totpTitle(item, fields)
    openShare({
      resourceType: 'smart code',
      resourceId: item.id,
      title,
      isPublic: item.isPublic,
      accentColor: '#10B981',
      description:
        'A live link to this authenticator. The unlock key stays in the link itself and never touches the server.',
      getShareUrl: async () =>
        updateShareState(item, true, 'Unlock your vault to open this share link'),
      enableShare: async () =>
        updateShareState(item, true, 'Unlock your vault to share this authenticator'),
      disableShare: async () => {
        await updateShareState(item, false, 'Unlock your vault to manage sharing')
      },
    })
  }

  const copyTempLink = async (
    item: TotpView,
    fields: UnsealedVaultItem | undefined,
  ): Promise<boolean> => {
    return new Promise<boolean>((resolve, reject) => {
      requireVaultUnlocked(
        'Unlock your vault to share this authenticator',
        async () => {
          try {
            let seed = fields?.secretKey
            if (!seed) {
              const meta = parseWorkspaceObjectKeyMeta(item.pendingMetadata ?? item.metadata)
              const resolved = await resolveScopeKey(
                meta?.workspaceId ?? item.workspaceId ?? activeScope,
                meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
              )
              const aad = meta
                ? workspaceObjectAad({
                    workspaceId: meta.workspaceId,
                    objectId: item.id,
                    workspaceKeyId: meta.workspaceKeyId,
                    epoch: meta.epoch,
                  })
                : undefined
              const fresh = await unsealFields(
                {
                  ...item,
                  secretKey: item.encryptedSecret,
                  dek: readWrappedDek(item) ?? item.dek,
                },
                TOTP_FIELDS,
                resolved.key,
                aad,
              )
              seed = fresh.secretKey
            }
            if (!seed) throw new Error('Could not unlock this code')
            const tempUrl = await buildTotpTempShareUrl({
              id: item.id,
              secretKey: seed,
              digits: item.digits,
              period: item.period,
              algorithm: item.algorithm,
            })
            await navigator.clipboard.writeText(tempUrl)
            resolve(true)
          } catch (caught) {
            reject(caught instanceof Error ? caught : new Error('Could not create the link'))
          }
        },
        () => resolve(false),
      )
    })
  }

  const openTotpDetail = (id: string) =>
    requireVaultUnlocked('Unlock your vault to open this code', () => openDetail(id))

  const codes = useMemo(
    () => scopedItems.map((item) => ({ item, fields: unsealed[item.id] })),
    [scopedItems, unsealed],
  )

  return (
    <>
      <PageHeader
        title="Auth codes"
        description={
          unlocked
            ? 'Codes are generated on this device. Lock when you are done.'
            : 'Codes are generated on this device, never on a server.'
        }
        action={
          unlocked ? (
            <button
              type="button"
              onClick={lock}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <Lock size={15} />
              Lock
            </button>
          ) : undefined
        }
      />

      {allItems.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title={signedIn ? 'No authenticators yet' : 'Sign in to see your authenticators'}
          description={
            signedIn
              ? 'Add an authenticator to generate codes.'
              : 'Auth codes belong to your account and are decrypted only on your devices.'
          }
          action={signedIn ? undefined : <SignInButton />}
        />
      ) : !signedIn ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="Sign in to see your authenticators"
          description="Auth codes belong to your account and are decrypted only on your devices."
          action={<SignInButton />}
        />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="mb-4 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]"
          >
            <Plus size={15} />
            Add Smart Code
          </button>
          <TotpComposer
            open={creating}
            onClose={() => setCreating(false)}
            onSaved={() => setCreating(false)}
          />
          {scopedItems.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck size={22} />}
              title={
                allItems.length > 0 ? 'No auth codes in this workspace' : 'No authenticators yet'
              }
              description={
                allItems.length > 0
                  ? `Switch back to ${defaultWorkspaceName} or another workspace to see your other auth codes.`
                  : 'Authenticator entries you add will appear here with live codes.'
              }
            />
          ) : (
            <ul className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {codes.map(({ item, fields }) => (
                <TotpCard
                  key={item.id}
                  item={item}
                  fields={fields}
                  now={now}
                  onOpen={() => openTotpDetail(item.id)}
                  onCollaboratorKeys={() =>
                    openCollaboratorKeys('totp', item.id, totpTitle(item, fields))
                  }
                  onOpenShare={() => shareItem(item, fields)}
                  onTempLink={() => copyTempLink(item, fields)}
                  onDelete={() => void confirmDelete({ kind: 'totp', id: item.id, title: totpTitle(item, fields), onConfirm: () => removeItem(item.id) })}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
}
