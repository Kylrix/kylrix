import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CloudOff, KeyRound, Lock, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { VaultUnlock } from '../components/vault/VaultUnlock'
import { VaultComposer } from '../components/vault/VaultComposer'
import { useVaultSession } from '../components/vault/VaultSession'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { formatRelativeTime } from '../lib/format'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import { unsealVaultRow } from '../lib/vault-crypto'
import { vaultTypeLabel } from '../lib/vault-display'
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
  updateVaultSecret,
} from '../server/vault'

export const Route = createFileRoute('/_app/vault/')({
  head: () => ({ meta: [{ title: 'Vault · Kylrix' }] }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const [keychain, secrets] = user
        ? await Promise.all([getVaultKeychain(), getVaultSecrets()])
        : [[], []]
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
  const { mek, setMek } = useVaultSession()
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [cachedKeychain, setCachedKeychain] = useState<VaultKeychainEntry[]>([])
  const [cachedSecrets, setCachedSecrets] = useState<VaultSecretRow[]>([])
  const [localItems, setLocalItems] = useState<LocalVaultItem[]>([])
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

  const displayName = (item: VaultSecretRow): string => {
    const name = unsealed[item.id]?.name
    if (!name) return `Encrypted ${vaultTypeLabel(item).toLowerCase()}`
    return name
  }

  const lock = () => {
    setMek(null)
    setUnsealed({})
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

              <ul className="flex flex-col gap-2">
                {visible.map((item) => {
                  const fields = unsealed[item.id]
                  return (
                    <li
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]"
                    >
                      <button
                        type="button"
                        onClick={() => openDetail('vault', item.id)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--ob-hover)]"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                          {unlocked && fields?.name ? (
                            <KeyRound size={14} className="text-[var(--ob-primary)]" />
                          ) : (
                            <Lock size={14} />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold capitalize text-[var(--ob-text-strong)]">
                            {displayName(item)}
                          </p>
                          <p className="text-xs text-[var(--ob-text-muted)]">
                            {vaultTypeLabel(item)} · Updated{' '}
                            {formatRelativeTime(item.updatedAt)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                          {unlocked && fields?.name ? 'Open' : 'Locked'}
                        </span>
                        {item.localOnly && (
                          <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                            {item.pendingKind === 'create' ? 'On this device' : 'Waiting to sync'}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </>
      )}
    </>
  )
}
