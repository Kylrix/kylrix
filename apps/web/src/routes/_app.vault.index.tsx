import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { FileCode2, Lock, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { useWorkspace, workspaceScopeId } from '../components/workspace/WorkspaceProvider'
import { VaultComposer } from '../components/vault/VaultComposer'
import { useVaultSession } from '../components/vault/VaultSession'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import { looksEncrypted, unsealVaultRow } from '../lib/vault-crypto'
import { parseWorkspaceObjectKeyMeta, workspaceObjectAad } from '../lib/workspace-keys'
import { customFieldPairs, vaultTypeLabel } from '../lib/vault-display'
import {
  buildCredentialShareLink,
  mergeMetadataJson,
  readWrappedDek,
  rotateVaultShareDek,
  rotateVaultShareDekWithKey,
  sealedVaultFieldPatch,
} from '../lib/vault-share'
import {
  buildPendingVaultDelete,
  buildPendingVaultUpdate,
  deleteLocalVaultItem,
  saveLocalVaultItem,
} from '../lib/offline/vault-store'
import type { LocalVaultItem } from '../lib/offline/vault-store'
import { getCurrentSession } from '../server/session'
import type { VaultSecretRow } from '../server/vault'
import { getVaultSecrets, setVaultSecretPublic } from '../server/vault'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import {
  resolveCachedShelfUserId,
  vaultItemMatchesScope,
  vaultSecretsCacheKey,
  vaultSecretsFallbackKey,
  writeVaultSecretsCache,
} from '../lib/local-first/vault-cache'

export const Route = createFileRoute('/_app/vault/')({
  head: () => staticPageHead('vault'),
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
  component: VaultPage,
})

type VaultView = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingMetadata?: string | null
}

function VaultPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const { active, defaultWorkspaceName } = useWorkspace()
  const { openDetail, openCollaboratorKeys, openEnvPrune, confirmDelete } = useObjectSidebar()
  const { open: openLogin } = useLoginDrawer()
  const { openShare } = useShareSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const { mek, setMek, ensureVaultReadyForUse, requireVaultUnlocked, resolveScopeKey } = useVaultSession()
  const [signedIn, setSignedIn] = useState(loaderData.signedIn)
  const [userId, setUserId] = useState(loaderData.userId)
  const [offline, setOffline] = useState(loaderData.offline)
  const [secrets, setSecrets] = useState<VaultSecretRow[]>([])
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const activeScope = active ? workspaceScopeId(active) : null
  const cacheKey = userId ? vaultSecretsCacheKey(userId, activeScope) : '__vault_empty__'
  const fallbackKey = userId ? vaultSecretsFallbackKey(userId) : undefined
  const cachedSecrets = useCachedRows<VaultSecretRow>(cacheKey, fallbackKey)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const { rows: localItems } = useLocalRows<LocalVaultItem>('vault')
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
      setSecrets([])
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
        const rows = await getVaultSecrets()
        if (cancelled) return
        if (!Array.isArray(rows)) return
        setSecrets(rows)
        await writeVaultSecretsCache(userId, activeScope, rows)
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
    window.addEventListener('kylrix:vault-changed', onChanged)
    return () => window.removeEventListener('kylrix:vault-changed', onChanged)
  }, [])

  useEffect(() => {
    if (!signedIn || offline || mek) return
    void ensureVaultReadyForUse().catch(() => undefined)
  }, [signedIn, offline, mek, revalidateTick, ensureVaultReadyForUse])

  useEffect(() => {
    const openComposer = () => setCreating(true)
    window.addEventListener('kylrix:vault-add', openComposer)
    return () => window.removeEventListener('kylrix:vault-add', openComposer)
  }, [])

  const allSecrets = useMemo<VaultView[]>(() => {
    return mergeLocalRows<VaultSecretRow>(secrets, cachedSecrets, localItems)
  }, [cachedSecrets, secrets, localItems])
  const keychainAllowed = active?.keychainScope !== false

  useEffect(() => {
    if (!mek || !keychainAllowed) {
      setUnsealed({})
      return
    }
    const state = { cancelled: false }
    const run = async () => {
      const entries = await Promise.all(
        allSecrets.map(async (secret) => {
          try {
            const meta = parseWorkspaceObjectKeyMeta(secret.pendingMetadata ?? secret.metadata)
            const resolved = await resolveScopeKey(
              meta?.workspaceId ?? secret.workspaceId ?? activeScope,
              meta ? { keyId: meta.workspaceKeyId, epoch: meta.epoch } : undefined,
            )
            const aad = meta
              ? workspaceObjectAad({
                  workspaceId: meta.workspaceId,
                  objectId: secret.id,
                  workspaceKeyId: meta.workspaceKeyId,
                  epoch: meta.epoch,
                })
              : undefined
            const fields = await unsealVaultRow(
              { ...secret, dek: readWrappedDek(secret) ?? secret.dek },
              resolved.key,
              aad,
            )
            return [secret.id, fields] as const
          } catch {
            return [secret.id, undefined] as const
          }
        }),
      )
      if (!state.cancelled) setUnsealed(Object.fromEntries(entries))
    }
    void run()
    return () => {
      state.cancelled = true
    }
  }, [mek, allSecrets, keychainAllowed, activeScope, resolveScopeKey])

  const scoped = useMemo(
    () =>
      keychainAllowed
        ? allSecrets.filter((item) => vaultItemMatchesScope(item, activeScope))
        : [],
    [allSecrets, activeScope, keychainAllowed],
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

  const runShareUpdate = async (
    item: VaultView,
    nextPublic: boolean,
    activeKey: Uint8Array<ArrayBuffer>,
    objectAad: string | null,
    scheme: 'mek' | 'legacy' | 'wdek_v1',
    plainFields: UnsealedVaultItem | undefined,
  ): Promise<string | null> => {
    if (shareBusyId) return null
    setShareBusyId(item.id)
    try {
      const baseMeta = item.pendingMetadata ?? item.metadata
      let wrappedDek = readWrappedDek(item) ?? item.dek
      let metadata = baseMeta
      let linkUrl: string | null = null
      let sealedPatch: ReturnType<typeof sealedVaultFieldPatch> = {}

      if (nextPublic) {
        const prepared = await buildCredentialShareLink(
          { id: item.id, dek: wrappedDek, metadata: baseMeta },
          activeKey,
          objectAad,
        )
        if (prepared.fields) sealedPatch = sealedVaultFieldPatch(prepared.fields, item.name)
        wrappedDek = prepared.wrappedDek ?? wrappedDek
        metadata =
          prepared.metadata ??
          mergeMetadataJson(baseMeta, {
            itemType: item.itemType || item.type || 'login',
            ...(wrappedDek ? { dek: wrappedDek } : {}),
          })
        metadata = mergeMetadataJson(metadata, {
          ...(wrappedDek ? { dek: wrappedDek } : {}),
          isPublic: true,
          isGuest: true,
          isShared: true,
        })
        linkUrl = prepared.url
      } else if (scheme === 'wdek_v1') {
        const rotated = await rotateVaultShareDekWithKey(plainFields, activeKey, objectAad)
        if (!rotated) throw new Error('Unlock your vault to manage sharing')
        sealedPatch = sealedVaultFieldPatch(rotated.fields, item.name)
        wrappedDek = rotated.wrappedDek
        metadata = mergeMetadataJson(baseMeta, {
          itemType: item.itemType || item.type || 'login',
          ...(wrappedDek ? { dek: wrappedDek } : {}),
          isPublic: false,
          isGuest: false,
          isShared: false,
        })
      } else {
        const rotated = await rotateVaultShareDek(
          { id: item.id, dek: wrappedDek, metadata: baseMeta },
          activeKey,
        )
        sealedPatch = sealedVaultFieldPatch(rotated.fields, item.name)
        wrappedDek = rotated.wrappedDek ?? wrappedDek
        metadata = mergeMetadataJson(rotated.metadata ?? baseMeta, {
          ...(wrappedDek ? { dek: wrappedDek } : {}),
          isPublic: false,
          isGuest: false,
          isShared: false,
        })
      }

      if (!(item.localOnly && item.pendingKind === 'create')) {
        await setVaultSecretPublic({ data: { id: item.id, isPublic: nextPublic } })
      }

      const pending = buildPendingVaultUpdate(item, {
        ...sealedPatch,
        isPublic: nextPublic,
        isGuest: nextPublic,
        isShared: nextPublic,
        dek: wrappedDek,
        pendingMetadata: metadata,
        shareChanged: true,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', item.id, 'upsert')
      nudgeSync()
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      return nextPublic ? linkUrl : null
    } catch (caught) {
      throw caught instanceof Error ? caught : new Error('Could not update sharing')
    } finally {
      setShareBusyId(null)
    }
  }

  const updateShareState = async (
    item: VaultView,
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
            resolve(
              await runShareUpdate(
                item,
                nextPublic,
                resolved.key,
                aad,
                resolved.scheme,
                unsealed[item.id],
              ),
            )
          } catch (caught) {
            reject(caught instanceof Error ? caught : new Error('Could not update sharing'))
          }
        },
        () => reject(new Error('Vault access is needed to manage sharing')),
      )
    })
  }

  const shareItem = (item: VaultView, title: string) => {
    openShare({
      resourceType: 'vault item',
      resourceId: item.id,
      title,
      isPublic: item.isPublic,
      accentColor: '#6366F1',
      description:
        'A link to this encrypted item. The unlock key stays in the link itself and is never stored on the server.',
      getShareUrl: async () => updateShareState(item, true, 'Unlock your vault to open this share link'),
      enableShare: async () => updateShareState(item, true, 'Unlock your vault to share this item'),
      disableShare: async () => {
        await updateShareState(item, false, 'Unlock your vault to manage sharing')
      },
    })
  }

  const openVaultDetail = (id: string) =>
    requireVaultUnlocked('Unlock your vault to open this item', () => openDetail('vault', id))

  const remove = async (item: VaultView) => {
    if (item.localOnly && item.pendingKind === 'create') {
      await deleteLocalVaultItem(item.id)
      await cancelPending('vault', item.id)
    } else {
      await saveLocalVaultItem(buildPendingVaultDelete(item))
      await enqueuePending('vault', item.id, 'delete')
      nudgeSync()
    }
    window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
  }

  const showVaultMenu = (item: VaultView, title: string) => {
    const isEnvItem =
      (item.itemType || item.type || '').toLowerCase() === 'env' ||
      Boolean((item as { isEnv?: boolean | null }).isEnv)
    openMenu({
      title: `Vault: ${title}`,
      items: buildObjectMenuItems({
        kind: 'vault',
        title,
        isPublic: item.isPublic,
        moveItems: getMoveItems({
          kind: 'vault',
          id: item.id,
          title,
          row: item,
          sourceWorkspaceId: item.workspaceId ?? null,
        }),
        onOpen: () => openVaultDetail(item.id),
        onCollaboratorKeys: () => openCollaboratorKeys('vault', item.id, title),
        onPruneEnv: isEnvItem ? () => openEnvPrune(item.id, title) : undefined,
        onCopyText: () => navigator.clipboard.writeText(title),
        onToggleShare: () => {
          if (!signedIn) {
            openLogin()
            return
          }
          shareItem(item, title)
        },
        onDelete: () => confirmDelete({ kind: 'vault', id: item.id, title, onConfirm: () => remove(item) }),
      }),
    })
  }

  return (
    <>
      <PageHeader
        title="Vault"
        description={
          unlocked
            ? 'Decrypted on this device. Lock when you are done.'
            : 'Secrets stay encrypted on the server and open on this device when you view them.'
        }
        action={
          unlocked ? (
            <button
              type="button"
              onClick={lock}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <Lock size={15} />
              Lock vault
            </button>
          ) : undefined
        }
      />

      {secrets.length === 0 && allSecrets.length === 0 ? (
        <EmptyState
          icon={<Lock size={22} />}
          title={signedIn ? 'No vault items yet' : 'Sign in to see your vault'}
          description={
            signedIn
              ? 'Add an item to get started.'
              : 'Vault items are tied to your account and decrypted only on your devices.'
          }
          action={signedIn ? undefined : <SignInButton />}
        />
      ) : !signedIn ? (
        <EmptyState
          icon={<Lock size={22} />}
          title="Sign in to see your vault"
          description="Vault items are tied to your account and decrypted only on your devices."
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
            Add item
          </button>
          <VaultComposer
            open={creating}
            onClose={() => setCreating(false)}
            onSaved={() => setCreating(false)}
          />

          {scoped.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<Lock size={22} />}
                title={allSecrets.length > 0 ? 'No items in this workspace' : 'No items yet'}
                description={
                  allSecrets.length > 0
                    ? `Switch back to ${defaultWorkspaceName} or another workspace to see your other vault items.`
                    : 'Vault items you save in a Kylrix app will appear here, grouped by type.'
                }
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
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                  }`}
                >
                  All
                  <span className="ml-1.5 text-white">{scoped.length}</span>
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
                          ? 'border-[var(--ob-primary)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]'
                          : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                      }`}
                    >
                      {label}
                      <span className="ml-1.5 text-white">{count}</span>
                    </button>
                  )
                })}
              </div>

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

                  return (
                    <ContextMenuTarget
                      key={item.id}
                      data-search-hit={`vault:${item.id}`}
                      role="button"
                      tabIndex={0}
                      onMenu={() => showVaultMenu(item, title)}
                      onClick={() => openVaultDetail(item.id)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          openVaultDetail(item.id)
                        }
                      }}
                      className="ob-depth-card group flex h-full cursor-pointer items-center gap-[12px] rounded-[24px] border-2 border-white/20 bg-[var(--ob-surface)] px-[18px] py-[14px] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:border-[#6366F1]"
                    >
                      <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-[16px] border-2 border-white/20 bg-[var(--ob-canvas)] transition-all duration-300 group-hover:border-[#6366F1]/60 group-hover:bg-[#6366F1]/5">
                        {faviconUrl ? (
                          <img src={faviconUrl} className="h-8 w-8 object-contain" alt="" />
                        ) : (
                          <span className="text-[1.3rem] font-black text-white [font-family:var(--font-display)]">
                            {initial}
                          </span>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col gap-[3px] pr-2">
                        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                          <span className="min-w-0 flex-1 truncate text-base font-black leading-tight text-white [font-family:var(--font-display)]">
                            {title}
                          </span>
                          <SyncStatusDot kind="vault" id={item.id} />
                          {isEnv && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[#6366F1]/50 bg-[var(--ob-canvas)] px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-white">
                              <FileCode2 className="h-2.5 w-2.5 text-white" />
                              Env
                            </span>
                          )}
                        </div>
                        <span className="truncate text-[0.85rem] font-medium leading-[1.35] text-white">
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
                          onClick={() => shareItem(item, title)}
                          label={item.isPublic ? 'Manage sharing' : 'Share vault item'}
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
