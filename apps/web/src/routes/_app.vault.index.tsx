import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CloudOff, FileCode2, Lock, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { VaultUnlock } from '../components/vault/VaultUnlock'
import { VaultComposer } from '../components/vault/VaultComposer'
import { useVaultSession } from '../components/vault/VaultSession'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import {
  encodeDekFragment,
  looksEncrypted,
  unsealVaultRow,
  unwrapDekBase64,
} from '../lib/vault-crypto'
import { customFieldPairs, vaultTypeLabel } from '../lib/vault-display'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import {
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
  vaultFieldsFromRow,
} from '../lib/offline/vault-store'
import type { LocalVaultItem } from '../lib/offline/vault-store'
import { getCurrentSession } from '../server/session'
import type { VaultKeychainEntry, VaultSecretRow } from '../server/vault'
import {
  createVaultSecret,
  deleteVaultSecret,
  getVaultKeychain,
  getVaultSecrets,
  setVaultSecretPublic,
  updateVaultSecret,
} from '../server/vault'

export const Route = createFileRoute('/_app/vault/')({
  head: () => ({ meta: [{ title: 'Vault · Kylrix' }] }),
  loader: async () => {
    try {
      const [user, keychain, secrets] = await Promise.all([
        getCurrentSession(),
        getVaultKeychain(),
        getVaultSecrets(),
      ])
      return { signedIn: Boolean(user), keychain, secrets, offline: false }
    } catch {
      return { signedIn: false, keychain: [], secrets: [], offline: true }
    }
  },
  component: VaultPage,
})

type VaultView = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
}

function VaultPage() {
  const { signedIn, keychain, secrets, offline } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { open: openLogin } = useLoginDrawer()
  const { openMenu } = useContextMenu()
  const { mek, setMek } = useVaultSession()
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [cachedKeychain, setCachedKeychain] = useState<VaultKeychainEntry[]>([])
  const [cachedSecrets, setCachedSecrets] = useState<VaultSecretRow[]>([])
  const [localItems, setLocalItems] = useState<LocalVaultItem[]>([])
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  const refreshLocal = async () => {
    setLocalItems(await listLocalVaultItems())
  }

  useEffect(() => {
    const state = { cancelled: false }
    void listLocalVaultItems().then((rows) => {
      if (!state.cancelled) setLocalItems(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [])

  useEffect(() => {
    const handler = () => {
      void listLocalVaultItems().then(setLocalItems)
      void router.invalidate()
    }
    window.addEventListener('kylrix:vault-changed', handler)
    return () => window.removeEventListener('kylrix:vault-changed', handler)
  }, [router])

  useEffect(() => {
    if (offline || !signedIn) return
    void writeCache('vault:keychain', keychain)
    void writeCache('vault:secrets', secrets)
  }, [offline, signedIn, keychain, secrets])

  useEffect(() => {
    if (!offline) return
    const state = { cancelled: false }
    void Promise.all([
      readCache<VaultKeychainEntry>('vault:keychain'),
      readCache<VaultSecretRow>('vault:secrets'),
    ]).then(([cachedChain, cachedRows]) => {
      if (state.cancelled) return
      setCachedKeychain(cachedChain)
      setCachedSecrets(cachedRows)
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
            await deleteVaultSecret({ data: { id: item.id } })
          } else if (item.pendingKind === 'update') {
            await updateVaultSecret({
              data: { id: item.id, title: item.name, fields: vaultFieldsFromRow(item) },
            })
          } else {
            await createVaultSecret({
              data: {
                type: item.pendingType ?? item.type,
                title: item.name,
                metadata: item.pendingMetadata ?? null,
                fields: vaultFieldsFromRow(item),
              },
            })
          }
          await deleteLocalVaultItem(item.id)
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

  const allSecrets = useMemo<VaultView[]>(() => {
    const source = offline ? cachedSecrets : secrets
    const localById = new Map(localItems.map((row) => [row.id, row]))
    const deletedIds = new Set(
      localItems.filter((row) => row.pendingKind === 'delete').map((row) => row.id),
    )
    const seen = new Set<string>()
    const merged: VaultView[] = []
    for (const secret of source) {
      if (deletedIds.has(secret.id)) continue
      seen.add(secret.id)
      merged.push(localById.get(secret.id) ?? secret)
    }
    for (const item of localItems) {
      if (seen.has(item.id) || item.pendingKind === 'delete') continue
      seen.add(item.id)
      merged.push(item)
    }
    return merged
  }, [offline, cachedSecrets, secrets, localItems])

  useEffect(() => {
    if (!mek) {
      setUnsealed({})
      return
    }
    const state = { cancelled: false }
    const run = async () => {
      const entries = await Promise.all(
        allSecrets.map(async (secret) => {
          const fields = await unsealVaultRow({ ...secret }, mek)
          return [secret.id, fields] as const
        }),
      )
      if (!state.cancelled) setUnsealed(Object.fromEntries(entries))
    }
    void run()
    return () => {
      state.cancelled = true
    }
  }, [mek, allSecrets])

  const scoped = useMemo(
    () => allSecrets.filter((item) => (active ? item.workspaceId === active.id : !item.workspaceId)),
    [allSecrets, active],
  )

  const types = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of scoped) {
      const label = vaultTypeLabel(item)
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [scoped])

  const visible = useMemo(
    () => (typeFilter ? scoped.filter((item) => vaultTypeLabel(item) === typeFilter) : scoped),
    [scoped, typeFilter],
  )

  const unlocked = Boolean(mek)

  const lock = () => {
    setMek(null)
    setUnsealed({})
  }

  const toggleShare = async (item: VaultView) => {
    if (!mek) {
      setShareError('Unlock your vault first')
      return
    }
    if (item.localOnly) {
      setShareError('Sync this item first')
      return
    }
    if (offline) {
      setShareError('Connect to change sharing')
      return
    }
    setShareBusyId(item.id)
    setShareError(null)
    try {
      const next = !item.isPublic
      await setVaultSecretPublic({ data: { id: item.id, isPublic: next } })
      if (next) {
        const dek = await unwrapDekBase64(item, mek)
        if (!dek) throw new Error('This item has no unlock key yet')
        const url = `${window.location.origin}/vault/${item.id}#${encodeDekFragment(dek)}`
        await navigator.clipboard.writeText(url)
        setCopiedId(item.id)
        window.setTimeout(() => {
          setCopiedId((current) => (current === item.id ? null : current))
        }, 1600)
      }
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      await router.invalidate()
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not update sharing')
    } finally {
      setShareBusyId(null)
    }
  }


  const copyVaultLink = async (item: VaultView) => {
    if (!mek) {
      setShareError('Unlock your vault first')
      return
    }
    try {
      const dek = await unwrapDekBase64(item, mek)
      const url = dek
        ? `${window.location.origin}/vault/${item.id}#${encodeDekFragment(dek)}`
        : `${window.location.origin}/vault/${item.id}`
      await navigator.clipboard.writeText(url)
      setCopiedId(item.id)
      window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current))
      }, 1600)
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not copy link')
    }
  }

  const remove = async (item: VaultView) => {
    if (item.localOnly) {
      await deleteLocalVaultItem(item.id)
      setLocalItems((rows) => rows.filter((row) => row.id !== item.id))
      return
    }
    try {
      await deleteVaultSecret({ data: { id: item.id } })
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      await router.invalidate()
    } catch {
      const pending: LocalVaultItem = { ...item, localOnly: true, pendingKind: 'delete' }
      await saveLocalVaultItem(pending)
      setLocalItems((rows) =>
        rows.some((row) => row.id === item.id)
          ? rows.map((row) => (row.id === item.id ? pending : row))
          : [pending, ...rows],
      )
    }
  }

  const showVaultMenu = (item: VaultView) => {
    openMenu({
      title: `Vault: ${item.name || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'vault',
        title: item.name || 'Untitled',
        isPublic: item.isPublic,
        onOpen: () => openDetail('vault', item.id),
        onCopyText: () => navigator.clipboard.writeText(item.name || 'Untitled'),
        onToggleShare: () => {
          if (!signedIn) {
            openLogin()
            return
          }
          return toggleShare(item)
        },
        onCopyLink: () => copyVaultLink(item),
        onDelete: () => remove(item),
      }),
    })
  }

  const chain = offline ? cachedKeychain : keychain
  const refreshAfterSave = async () => {
    await refreshLocal()
    if (!offline) await router.invalidate()
  }

  return (
    <>
      <PageHeader
        title="Vault"
        description={
          unlocked
            ? 'Decrypted on this device. Lock when you are done.'
            : 'Secrets stay encrypted on the server. Unlock here to read them on this device.'
        }
        action={
          unlocked ? (
            <button
              type="button"
              onClick={lock}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Lock size={15} />
              Lock vault
            </button>
          ) : undefined
        }
      />

      {offline && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing vault items saved on this device.</span>
        </div>
      )}

      {offline && chain.length === 0 && allSecrets.length === 0 ? (
        <EmptyState
          icon={<Lock size={22} />}
          title="Vault not saved on this device"
          description="Open your vault once while online so it can unlock here next time."
        />
      ) : !signedIn && !offline ? (
        <EmptyState
          icon={<Lock size={22} />}
          title="Sign in to see your vault"
          description="Vault items are tied to your account and decrypted only on your devices."
          action={<SignInButton />}
        />
      ) : (
        <>
          {!unlocked && <VaultUnlock keychain={chain} onUnlock={setMek} />}
          {mek && (
            <>
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="mb-4 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
              >
                <Plus size={15} />
                Add item
              </button>
              <VaultComposer
                open={creating}
                onClose={() => setCreating(false)}
                offline={offline}
                onSaved={() => void refreshAfterSave()}
              />
            </>
          )}

          {scoped.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<Lock size={22} />}
                title="No items yet"
                description="Vault items you save in a Kylrix app will appear here, grouped by type."
              />
            </div>
          ) : (
            <>
              <div className="mt-4 mb-4 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={!typeFilter}
                  onClick={() => setTypeFilter(null)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    !typeFilter
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  All
                  <span className="ml-1.5 text-[var(--ob-text-subtle)]">{scoped.length}</span>
                </button>
                {types.map(([label, count]) => {
                  const isActive = typeFilter === label
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setTypeFilter(isActive ? null : label)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                        isActive
                          ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                          : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                      }`}
                    >
                      {label}
                      <span className="ml-1.5 text-[var(--ob-text-subtle)]">{count}</span>
                    </button>
                  )
                })}
              </div>

              {shareError && (
                <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-300">
                  {shareError}
                </p>
              )}

              <div className="grid items-stretch gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
                {visible.map((item) => {
                  const fields = unsealed[item.id]
                  const isEnv = (item.itemType || item.type).toLowerCase() === 'env'
                  const rawName = fields?.name || item.name
                  const nameEncrypted = looksEncrypted(rawName)
                  const title =
                    nameEncrypted || !rawName
                      ? isEnv
                        ? 'Encrypted Env'
                        : 'Encrypted Secret'
                      : rawName
                  const rawUrl = fields?.url || item.url
                  let faviconUrl: string | null = null
                  if (rawUrl && !looksEncrypted(rawUrl)) {
                    try {
                      const host = new URL(rawUrl).hostname
                      faviconUrl = `https://www.google.com/s2/favicons?domain=${host}&sz=64`
                    } catch {
                      faviconUrl = null
                    }
                  }
                  const rawCustom = fields?.customFields ?? item.customFields
                  const customCount =
                    rawCustom && !looksEncrypted(rawCustom)
                      ? customFieldPairs(rawCustom).length
                      : 0
                  const rawUsername = fields?.username ?? item.username
                  const usernameText =
                    isEnv
                      ? customCount > 0
                        ? `${customCount} variable${customCount === 1 ? '' : 's'}`
                        : 'Environment bundle'
                      : rawUsername && looksEncrypted(rawUsername)
                        ? '••••••••'
                        : rawUsername || vaultTypeLabel(item)
                  const initial = (title === 'Encrypted Secret' || title === 'Encrypted Env'
                    ? 'E'
                    : title.charAt(0) || 'E'
                  ).toUpperCase()
                  const isShareBusy = shareBusyId === item.id
                  const isCopied = copiedId === item.id

                  return (
                    <ContextMenuTarget
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onMenu={() => showVaultMenu(item)}
                      onClick={() => openDetail('vault', item.id)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          openDetail('vault', item.id)
                        }
                      }}
                      className="ob-depth-card group flex h-full cursor-pointer items-center gap-[12px] rounded-[24px] border-2 border-white/20 bg-[#000000] px-[18px] py-[14px] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:border-[#6366F1]"
                    >
                      <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-[16px] border-2 border-white/20 bg-[#161412] transition-all duration-300 group-hover:border-[#6366F1]/60 group-hover:bg-[#6366F1]/5">
                        {faviconUrl ? (
                          <img src={faviconUrl} className="h-8 w-8 object-contain" alt="" />
                        ) : (
                          <span className="text-[1.3rem] font-black text-[#6366F1] [font-family:var(--font-display)]">
                            {initial}
                          </span>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col gap-[3px] pr-2">
                        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                          <span className="min-w-0 flex-1 truncate text-base font-black leading-tight text-white [font-family:var(--font-display)]">
                            {title}
                          </span>
                          {isEnv && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[#6366F1]/50 bg-black px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-white">
                              <FileCode2 className="h-2.5 w-2.5 text-[#6366F1]" />
                              Env
                            </span>
                          )}
                          {item.localOnly && (
                            <span className="shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                              {item.pendingKind === 'create' ? 'On this device' : 'Waiting to sync'}
                            </span>
                          )}
                          {item.cachedOnly && (
                            <span className="shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                              Saved copy
                            </span>
                          )}
                        </div>
                        <span className="truncate text-[0.85rem] font-medium leading-[1.35] text-white/70">
                          {usernameText}
                        </span>
                      </div>

                      <div
                        className="relative flex shrink-0 items-center gap-0.5"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <ShareStatusButton
                          isPublic={item.isPublic}
                          accentColor="#6366F1"
                          busy={isShareBusy}
                          copied={isCopied}
                          onClick={() => toggleShare(item)}
                          label={item.isPublic ? 'Stop sharing vault item' : 'Share vault item'}
                        />
                      </div>
                    </ContextMenuTarget>
                  )
                })}
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}
