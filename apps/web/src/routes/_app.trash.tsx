import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lightbulb,
  Lock,
  RotateCcw,
  ShieldCheck,
  Target,
  Trash2,
  Workflow,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { useVaultSession } from '../components/vault/VaultSession'
import { formatRelativeTime } from '../lib/format'
import {
  flushPendingTrashRestores,
  queueTrashRestore,
  settleTrashRestore,
} from '../lib/offline/trash-restore-queue'
import { deleteLocalEvent, listLocalEvents, restoreLocalEvent } from '../lib/offline/event-store'
import { deleteLocalForm, listLocalForms, restoreLocalForm } from '../lib/offline/form-store'
import { deleteLocalGoal, listLocalGoals, restoreLocalGoal } from '../lib/offline/goal-store'
import { deleteLocalIdea, listLocalIdeas, restoreLocalIdea } from '../lib/offline/idea-store'
import { deleteLocalFlow, listLocalFlows, restoreLocalFlow } from '../lib/offline/flow-store'
import {
  deleteLocalAgentSession,
  listLocalAgentSessions,
  restoreLocalAgentSession,
} from '../lib/offline/agent-store'
import {
  deleteLocalTotpItem,
  listLocalTotpItems,
  restoreLocalTotpItem,
} from '../lib/offline/totp-store'
import {
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
} from '../lib/offline/vault-store'
import { subscribeLocalChanges } from '../lib/offline/store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { removeTrashCacheItem } from '../lib/local-first/trash-cache'
import type { TrashItem, TrashKind } from '../server/trash'
import { TOTP_FIELDS, unsealFields, unsealVaultRow } from '../lib/vault-crypto'
import { parseMetadataObject, readWrappedDek } from '../lib/vault-share'
import {
  parseWorkspaceObjectKeyMeta,
  workspaceObjectAad,
} from '../lib/workspace-keys'
import { useOnlineTick } from '../lib/offline/online'
import { getCurrentSession } from '../server/session'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { listTrash, purgeTrashItem } from '../server/trash'
import { flushPendingNow } from '../lib/local-first/sync'

type TrashView = TrashItem & { local?: boolean; pendingAction?: 'create' | 'update' }
type TrashCategory = 'all' | TrashKind

const ALL_KINDS: TrashKind[] = [
  'idea',
  'goal',
  'event',
  'form',
  'flow',
  'vault',
  'totp',
  'agent',
]

const KIND_LABELS: Record<TrashKind, string> = {
  idea: 'Idea',
  goal: 'Goal',
  event: 'Event',
  form: 'Form',
  flow: 'Flow',
  vault: 'Vault item',
  totp: 'Smart code',
  agent: 'Session',
}

const CATEGORIES: { key: TrashCategory; label: string; icon: LucideIcon }[] = [
  { key: 'all', label: 'All', icon: Trash2 },
  { key: 'idea', label: 'Ideas', icon: Lightbulb },
  { key: 'goal', label: 'Goals', icon: Target },
  { key: 'event', label: 'Events', icon: CalendarDays },
  { key: 'form', label: 'Forms', icon: FileSpreadsheet },
  { key: 'flow', label: 'Flows', icon: Workflow },
  { key: 'vault', label: 'Vault', icon: Lock },
  { key: 'totp', label: 'Codes', icon: KeyRound },
  { key: 'agent', label: 'Agents', icon: Bot },
]

const VAULT_FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  username: 'Username',
  password: 'Password',
  url: 'URL',
  notes: 'Notes',
  cardNumber: 'Card number',
  cardholderName: 'Cardholder',
  cardExpiry: 'Expiry',
  cardCVV: 'CVV',
  cardPIN: 'PIN',
  customFields: 'Custom fields',
}

const SECRET_VAULT_FIELDS = new Set(['password', 'cardNumber', 'cardCVV', 'cardPIN'])

export const Route = createFileRoute('/_app/trash')({
  head: () => staticPageHead('trash'),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        items: [] as TrashItem[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, items] = await Promise.all([getCurrentSession(), listTrash()])
      return { signedIn: Boolean(user), items, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, items: [] as TrashItem[], offline: true, fromServer: false }
    }
  },
  component: TrashPage,
})

async function listLocalTrash(): Promise<TrashView[]> {
  const [ideas, goals, events, forms, flows, agents, vault, totp] = await Promise.all([
    listLocalIdeas(),
    listLocalGoals(),
    listLocalEvents(),
    listLocalForms(),
    listLocalFlows(),
    listLocalAgentSessions(),
    listLocalVaultItems(),
    listLocalTotpItems(),
  ])
  const rows: TrashView[] = []
  for (const idea of ideas) {
    if (!idea.pendingDelete) continue
    rows.push({
      kind: 'idea',
      id: idea.id,
      title: idea.title || 'Untitled idea',
      deletedAt: idea.updatedAt,
      local: true,
      pendingAction: idea.pendingAction,
    })
  }
  for (const goal of goals) {
    if (!goal.pendingDelete) continue
    rows.push({
      kind: 'goal',
      id: goal.id,
      title: goal.title || 'Untitled goal',
      deletedAt: goal.updatedAt,
      local: true,
      pendingAction: goal.pendingAction,
    })
  }
  for (const event of events) {
    if (!event.pendingDelete) continue
    rows.push({
      kind: 'event',
      id: event.id,
      title: event.title || 'Untitled event',
      deletedAt: event.updatedAt,
      local: true,
      pendingAction: event.pendingAction,
    })
  }
  for (const form of forms) {
    if (!form.pendingDelete) continue
    rows.push({
      kind: 'form',
      id: form.id,
      title: form.title || 'Untitled form',
      deletedAt: form.updatedAt,
      local: true,
      pendingAction: form.pendingAction,
    })
  }
  for (const flow of flows) {
    if (!flow.pendingDelete) continue
    rows.push({
      kind: 'flow',
      id: flow.id,
      title: flow.name || 'Untitled flow',
      deletedAt: flow.updatedAt,
      local: true,
      pendingAction: flow.pendingAction,
    })
  }
  for (const session of agents) {
    if (!session.pendingDelete) continue
    rows.push({
      kind: 'agent',
      id: session.id,
      title: session.title || 'Untitled session',
      deletedAt: session.updatedAt,
      local: true,
      pendingAction: session.pendingAction,
    })
  }
  for (const item of vault) {
    if (item.pendingKind !== 'delete') continue
    rows.push({
      kind: 'vault',
      id: item.id,
      title: `Encrypted ${item.type || item.itemType || 'item'}`,
      deletedAt: item.updatedAt,
      local: true,
      payload: {
        ...item,
        name: item.name || '',
        isTrashed: true,
      },
    })
  }
  for (const item of totp) {
    if (item.pendingKind !== 'delete') continue
    rows.push({
      kind: 'totp',
      id: item.id,
      title: item.account || 'Untitled authenticator',
      deletedAt: item.updatedAt,
      local: true,
      payload: { ...item, isTrashed: true },
    })
  }
  return rows
}

async function restoreLocalTrash(kind: TrashItem['kind'], id: string): Promise<void> {
  if (kind === 'idea') await restoreLocalIdea(id)
  if (kind === 'goal') await restoreLocalGoal(id)
  if (kind === 'event') await restoreLocalEvent(id)
  if (kind === 'form') await restoreLocalForm(id)
  if (kind === 'flow') await restoreLocalFlow(id)
  if (kind === 'agent') await restoreLocalAgentSession(id)
  if (kind === 'totp') await restoreLocalTotpItem(id)
  if (kind === 'vault') {
    const rows = await listLocalVaultItems()
    const row = rows.find((entry) => entry.id === id)
    if (!row || row.pendingKind !== 'delete') return
    await saveLocalVaultItem({ ...row, pendingKind: undefined })
  }
}

async function removeLocalTrash(kind: TrashItem['kind'], id: string): Promise<void> {
  if (kind === 'idea') await deleteLocalIdea(id)
  if (kind === 'goal') await deleteLocalGoal(id)
  if (kind === 'event') await deleteLocalEvent(id)
  if (kind === 'form') await deleteLocalForm(id)
  if (kind === 'flow') await deleteLocalFlow(id)
  if (kind === 'agent') await deleteLocalAgentSession(id)
  if (kind === 'totp') await deleteLocalTotpItem(id)
  if (kind === 'vault') await deleteLocalVaultItem(id)
}

function TrashSecretPreview({
  item,
  mek,
}: {
  item: TrashView
  mek: Uint8Array<ArrayBuffer> | null
}) {
  const { resolveScopeKey } = useVaultSession()
  const [loading, setLoading] = useState(Boolean(mek))
  const [error, setError] = useState<string | null>(null)
  const [vaultFields, setVaultFields] = useState<Record<string, string | null> | null>(null)
  const [totpFields, setTotpFields] = useState<Record<string, string | null> | null>(null)
  const [metaDigits, setMetaDigits] = useState<number | null>(null)
  const [metaPeriod, setMetaPeriod] = useState<number | null>(null)
  const [metaAlgorithm, setMetaAlgorithm] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    if (!mek) {
      setLoading(false)
      setVaultFields(null)
      setTotpFields(null)
      return
    }
    const state = { cancelled: false }
    setLoading(true)
    setError(null)
    const payload = item.payload ?? {}
    void (async () => {
      try {
        if (item.kind === 'vault') {
          const row = {
            ...payload,
            name:
              typeof payload.name === 'string'
                ? payload.name
                : typeof payload.title === 'string'
                  ? payload.title
                  : '',
            dek: readWrappedDek(payload),
            metadata: typeof payload.metadata === 'string' ? payload.metadata : null,
            pendingMetadata:
              typeof payload.pendingMetadata === 'string' ? payload.pendingMetadata : null,
          }
          const workspaceMeta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
          const rowWorkspaceId =
            typeof payload.workspaceId === 'string' ? payload.workspaceId : null
          const resolved = await resolveScopeKey(
            workspaceMeta?.workspaceId ?? rowWorkspaceId,
            workspaceMeta
              ? { keyId: workspaceMeta.workspaceKeyId, epoch: workspaceMeta.epoch }
              : undefined,
          )
          const aad = workspaceMeta
            ? workspaceObjectAad({
                workspaceId: workspaceMeta.workspaceId,
                objectId: item.id,
                workspaceKeyId: workspaceMeta.workspaceKeyId,
                epoch: workspaceMeta.epoch,
              })
            : undefined
          const unsealed = await unsealVaultRow(row, resolved.key, aad)
          if (!state.cancelled) setVaultFields(unsealed)
        } else if (item.kind === 'totp') {
          const meta = parseMetadataObject(
            typeof payload.metadata === 'string' ? payload.metadata : null,
          )
          const pick = (key: string): string | null => {
            const direct = payload[key]
            if (typeof direct === 'string') return direct
            const metaValue = meta[key]
            return typeof metaValue === 'string' ? metaValue : null
          }
          const row = {
            id: item.id,
            issuer: pick('issuer'),
            accountName: pick('accountName'),
            url: pick('url'),
            secretKey:
              typeof payload.encryptedSecret === 'string' ? payload.encryptedSecret : '',
            encryptedSecret:
              typeof payload.encryptedSecret === 'string' ? payload.encryptedSecret : '',
            dek: readWrappedDek(payload),
            metadata: typeof payload.metadata === 'string' ? payload.metadata : null,
            pendingMetadata:
              typeof payload.pendingMetadata === 'string' ? payload.pendingMetadata : null,
          }
          const workspaceMeta = parseWorkspaceObjectKeyMeta(row.pendingMetadata ?? row.metadata)
          const resolved = await resolveScopeKey(
            workspaceMeta?.workspaceId ?? null,
            workspaceMeta
              ? { keyId: workspaceMeta.workspaceKeyId, epoch: workspaceMeta.epoch }
              : undefined,
          )
          const aad = workspaceMeta
            ? workspaceObjectAad({
                workspaceId: workspaceMeta.workspaceId,
                objectId: item.id,
                workspaceKeyId: workspaceMeta.workspaceKeyId,
                epoch: workspaceMeta.epoch,
              })
            : undefined
          const unsealed = await unsealFields(row, TOTP_FIELDS, resolved.key, aad)
          if (!state.cancelled) {
            setTotpFields(unsealed)
            const digits = Number(meta.digits)
            const period = Number(meta.period)
            setMetaDigits(Number.isFinite(digits) && digits > 0 ? digits : 6)
            setMetaPeriod(Number.isFinite(period) && period > 0 ? period : 30)
            setMetaAlgorithm(typeof meta.algorithm === 'string' ? meta.algorithm : 'SHA1')
          }
        }
      } catch (caught) {
        if (!state.cancelled) {
          setError(caught instanceof Error ? caught.message : 'Could not decrypt this item')
        }
      } finally {
        if (!state.cancelled) setLoading(false)
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [item, mek, resolveScopeKey])

  if (!mek) {
    return <p className="text-xs text-white">Decrypting on this device…</p>
  }
  if (loading) {
    return <p className="text-xs text-white">Decrypting on this device…</p>
  }
  if (error) {
    return (
      <p className="rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs text-white">
        {error}
      </p>
    )
  }

  if (item.kind === 'vault' && vaultFields) {
    const entries = Object.entries(VAULT_FIELD_LABELS).filter(([key]) => {
      const value = vaultFields[key]
      return typeof value === 'string' && value.trim().length > 0
    })
    if (entries.length === 0) {
      return <p className="text-xs text-white">No fields stored on this item.</p>
    }
    return (
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
            <ShieldCheck size={13} /> Decrypted on this device
          </span>
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[11px] font-medium text-white hover:border-[var(--ob-border-strong)]"
          >
            {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
            {revealed ? 'Hide secrets' : 'Reveal secrets'}
          </button>
        </div>
        <dl className="grid gap-1.5 sm:grid-cols-2">
          {entries.map(([key, label]) => {
            const value = vaultFields[key] ?? ''
            const masked = !revealed && SECRET_VAULT_FIELDS.has(key)
            return (
              <div key={key} className={key === 'notes' || key === 'customFields' ? 'sm:col-span-2' : ''}>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-white">
                  {label}
                </dt>
                <dd className="break-words rounded-lg bg-[var(--ob-surface)] px-2 py-1 font-mono text-xs text-[var(--ob-text-strong)]">
                  {masked ? '••••••••' : value}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    )
  }

  if (item.kind === 'totp' && totpFields) {
    const issuer = totpFields.issuer ? String(totpFields.issuer) : ''
    const accountName = totpFields.accountName ? String(totpFields.accountName) : ''
    const secret = totpFields.secretKey ? String(totpFields.secretKey) : ''
    const url = totpFields.url ? String(totpFields.url) : ''
    return (
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
            <ShieldCheck size={13} /> Decrypted on this device
          </span>
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[11px] font-medium text-white hover:border-[var(--ob-border-strong)]"
          >
            {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
            {revealed ? 'Hide secret' : 'Reveal secret'}
          </button>
        </div>
        <dl className="grid gap-1.5 sm:grid-cols-2">
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-white">
              Issuer
            </dt>
            <dd className="break-words rounded-lg bg-[var(--ob-surface)] px-2 py-1 font-mono text-xs text-[var(--ob-text-strong)]">
              {issuer || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-white">
              Account
            </dt>
            <dd className="break-words rounded-lg bg-[var(--ob-surface)] px-2 py-1 font-mono text-xs text-[var(--ob-text-strong)]">
              {accountName || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-white">
              Secret
            </dt>
            <dd className="break-all rounded-lg bg-[var(--ob-surface)] px-2 py-1 font-mono text-xs text-[var(--ob-text-strong)]">
              {revealed ? secret || '—' : secret ? '••••••••••••' : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-white">
              Settings
            </dt>
            <dd className="rounded-lg bg-[var(--ob-surface)] px-2 py-1 font-mono text-xs text-[var(--ob-text-strong)]">
              {metaAlgorithm ?? 'SHA1'} · {metaDigits ?? 6} digits · {metaPeriod ?? 30}s
            </dd>
          </div>
          {url && (
            <div className="sm:col-span-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-white">
                URL
              </dt>
              <dd className="break-words rounded-lg bg-[var(--ob-surface)] px-2 py-1 font-mono text-xs text-[var(--ob-text-strong)]">
                {url}
              </dd>
            </div>
          )}
        </dl>
      </div>
    )
  }

  return null
}

function TrashPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const { mek, ensureVaultReadyForUse, requireVaultUnlocked } = useVaultSession()
  const { rows: remoteRows, setRows, offline, refresh } = useLocalFirstCollection<TrashItem>({
    cacheName: 'trash',
    initialRows: loaderData.items,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listTrash(),
  })
  const router = useRouter()
  const onlineTick = useOnlineTick()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [localItems, setLocalItems] = useState<TrashView[]>([])
  const [category, setCategory] = useState<TrashCategory>('all')
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [confirmPurgeKey, setConfirmPurgeKey] = useState<string | null>(null)

  useEffect(() => {
    void ensureVaultReadyForUse().catch(() => undefined)
  }, [ensureVaultReadyForUse])

  useEffect(() => {
    let cancelled = false
    let timer: number | null = null
    const scheduledReload = () => {
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        void listLocalTrash().then((rows) => {
          if (!cancelled) setLocalItems(rows)
        })
      }, 40)
    }
    scheduledReload()
    const stores = new Set([
      'ideas',
      'goals',
      'events',
      'forms',
      'vault',
      'flows',
      'totp',
      'agentSessions',
    ])
    const unsubscribe = subscribeLocalChanges((change) => {
      if (!stores.has(change.store)) return
      scheduledReload()
    })
    return () => {
      cancelled = true
      if (timer !== null) window.clearTimeout(timer)
      unsubscribe()
    }
  }, [onlineTick])

  useEffect(() => {
    if (!signedIn || offline) return
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const restored = await flushPendingTrashRestores()
      if (isCancelled() || restored === 0) return
      await flushPendingNow()
      if (!isCancelled()) refresh(true)
    })()
    return () => {
      state.cancelled = true
    }
  }, [signedIn, offline, refresh, onlineTick])

  const source = useMemo<TrashView[]>(() => {
    const merged = new Map<string, TrashView>()
    for (const item of remoteRows) merged.set(`${item.kind}-${item.id}`, item)
    for (const item of localItems) merged.set(`${item.kind}-${item.id}`, item)
    return Array.from(merged.values()).sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1))
  }, [remoteRows, localItems])

  const counts = useMemo<Record<TrashCategory, number>>(() => {
    const result = {
      all: source.length,
      idea: 0,
      goal: 0,
      event: 0,
      form: 0,
      flow: 0,
      vault: 0,
      totp: 0,
      agent: 0,
    } as Record<TrashCategory, number>
    for (const item of source) result[item.kind] += 1
    return result
  }, [source])

  const visible = useMemo(
    () => (category === 'all' ? source : source.filter((item) => item.kind === category)),
    [source, category],
  )

  const refreshLocal = async () => {
    setLocalItems(await listLocalTrash())
  }

  const removeFromView = (item: TrashView) => {
    setRows(remoteRows.filter((row) => !(row.kind === item.kind && row.id === item.id)))
    setLocalItems((rows) => rows.filter((row) => !(row.kind === item.kind && row.id === item.id)))
  }

  const notifyKind = (kind: TrashKind) => {
    if (kind === 'vault' || kind === 'totp') {
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    }
    if (kind === 'totp') {
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
    }
    window.dispatchEvent(new CustomEvent('kylrix:trash-changed'))
  }

  const restore = async (item: TrashView) => {
    const key = `${item.kind}:${item.id}`
    if (busyKey) return
    setActionError(null)
    setConfirmPurgeKey(null)
    setBusyKey(key)
    try {
      const onlineReady = signedIn && !offline
      const unsyncedCreate = item.pendingAction === 'create'
      if (unsyncedCreate) {
        await cancelPending(item.kind, item.id)
        await restoreLocalTrash(item.kind, item.id)
        await enqueuePending(item.kind, item.id, 'upsert')
      } else {
        const payloadUpdatedAt =
          typeof item.payload?.updatedAt === 'string' ? item.payload.updatedAt : ''
        const expectedUpdatedAt = item.local
          ? null
          : payloadUpdatedAt || item.deletedAt
        await queueTrashRestore(item.kind, item.id, expectedUpdatedAt)
        await restoreLocalTrash(item.kind, item.id)
      }
      await removeTrashCacheItem(item.kind, item.id)
      removeFromView(item)
      if (expandedKey === key) setExpandedKey(null)
      if (onlineReady) await flushPendingNow()
      await refreshLocal()
      refresh(true)
      notifyKind(item.kind)
      await router.invalidate()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not restore this item')
    } finally {
      setBusyKey(null)
    }
  }

  const purge = async (item: TrashView) => {
    const key = `${item.kind}:${item.id}`
    const serverBacked = item.pendingAction !== 'create'
    const onlineReady = signedIn && !offline
    if (busyKey || (serverBacked && !onlineReady)) return
    setActionError(null)
    setBusyKey(key)
    try {
      await cancelPending(item.kind, item.id)
      await settleTrashRestore(item.kind, item.id)
      if (serverBacked) {
        try {
          await purgeTrashItem({ data: { kind: item.kind, id: item.id } })
        } catch (caught) {
          if (item.local) {
            await enqueuePending(item.kind, item.id, 'delete').catch(() => undefined)
          }
          throw caught
        }
      }
      await removeLocalTrash(item.kind, item.id)
      await removeTrashCacheItem(item.kind, item.id)
      removeFromView(item)
      if (expandedKey === key) setExpandedKey(null)
      setConfirmPurgeKey(null)
      await refreshLocal()
      refresh(true)
      notifyKind(item.kind)
      await router.invalidate()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not delete this item')
    } finally {
      setBusyKey(null)
    }
  }

  const canPurge = (item: TrashView) =>
    item.pendingAction === 'create' || (signedIn && !offline)
  const canRestore = (item: TrashView) =>
    item.pendingAction === 'create' || Boolean(item.local) || signedIn

  const togglePreview = (item: TrashView) => {
    const key = `${item.kind}:${item.id}`
    if (expandedKey === key) {
      setExpandedKey(null)
      return
    }
    requireVaultUnlocked(
      'Unlock your vault to view trashed vault items and smart codes',
      () => setExpandedKey(key),
    )
  }

  const activeCategory = CATEGORIES.find((entry) => entry.key === category) ?? CATEGORIES[0]
  const ActiveCategoryIcon = activeCategory.icon

  return (
    <>
      <PageHeader
        title="Trash"
        description="Items you remove stay here for 30 days. Restore them anytime, or delete them forever."
      />

      <div
        className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label="Trash categories"
      >
        {CATEGORIES.map((entry) => {
          const Icon = entry.icon
          const isActive = category === entry.key
          const count = counts[entry.key]
          return (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setCategory(entry.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                isActive
                  ? 'border-[var(--ob-primary)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <Icon size={13} />
              {entry.label}
              <span
                className={`min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold ${
                  isActive
                    ? 'bg-[var(--ob-primary)] text-[var(--ob-on-primary)]'
                    : 'bg-[var(--ob-canvas)] text-white'
                }`}
              >
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {actionError ? (
        <p className="mb-4 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-white">
          {actionError}
        </p>
      ) : null}

      {source.length === 0 ? (
        <EmptyState
          icon={<Trash2 size={22} />}
          title={signedIn ? 'Trash is empty' : 'Nothing waiting in trash'}
          description={
            signedIn
              ? 'Nothing to restore. Items you delete will wait here for 30 days.'
              : 'Items you delete will appear here.'
          }
          action={!signedIn ? <SignInButton /> : undefined}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<ActiveCategoryIcon size={22} />}
          title={`No ${activeCategory.label.toLowerCase()} in trash`}
          description="Items of this type you delete will appear here."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((item) => {
            const key = `${item.kind}:${item.id}`
            const busy = busyKey === key
            const categoryEntry = CATEGORIES.find((entry) => entry.key === item.kind)
            const Icon = categoryEntry?.icon ?? Trash2
            const decryptable = item.kind === 'vault' || item.kind === 'totp'
            const expanded = expandedKey === key
            const confirmingPurge = confirmPurgeKey === key
            return (
              <li
                key={key}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-canvas)] text-white">
                      <Icon size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-white">
                        {KIND_LABELS[item.kind]} · deleted {formatRelativeTime(item.deletedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-end sm:self-auto">
                    {decryptable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => togglePreview(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-primary)] disabled:opacity-50"
                      >
                        {expanded ? <EyeOff size={12} /> : <Eye size={12} />}
                        {expanded ? 'Hide' : 'View'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || !canRestore(item)}
                      title={canRestore(item) ? undefined : 'Sign in to restore this item'}
                      onClick={() => void restore(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-primary)] disabled:opacity-50"
                    >
                      <RotateCcw size={12} />
                      Restore
                    </button>
                    {!confirmingPurge && (
                      <button
                        type="button"
                        disabled={busy || !canPurge(item)}
                        title={
                          canPurge(item)
                            ? undefined
                            : 'Sign in and reconnect to delete this for good'
                        }
                        onClick={() => setConfirmPurgeKey(key)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-danger)]/40 hover:text-white disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        Delete forever
                      </button>
                    )}
                  </div>
                </div>

                {confirmingPurge && (
                  <div className="flex flex-col gap-2 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs font-semibold text-white">
                      Delete “{item.title}” forever? This cannot be undone.
                    </p>
                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmPurgeKey(null)}
                        className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-medium text-white hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy || !canPurge(item)}
                        onClick={() => void purge(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs font-extrabold text-white transition-colors hover:bg-red-500/25 disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        {busy ? 'Deleting…' : 'Delete forever'}
                      </button>
                    </div>
                  </div>
                )}

                {expanded && decryptable && (
                  <TrashSecretPreview item={item} mek={mek} />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
