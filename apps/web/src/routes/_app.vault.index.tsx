import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  Check,
  CloudOff,
  Copy,
  Eye,
  EyeOff,
  Globe,
  GlobeLock,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { VaultUnlock } from '../components/vault/VaultUnlock'
import { formatRelativeTime } from '../lib/format'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import {
  VAULT_ENCRYPTED_FIELDS,
  encodeDekFragment,
  sealFields,
  unsealVaultRow,
  unwrapDekBase64,
} from '../lib/vault-crypto'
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

const TYPE_LABELS: Record<string, string> = {
  login: 'Login',
  password: 'Password',
  card: 'Card',
  note: 'Secure note',
  api_key: 'API key',
  env: 'Environment bundle',
  identity: 'Identity',
  secret: 'Secret',
}

function labelFor(item: { itemType: string; type: string }): string {
  const key = (item.itemType || item.type || '').toLowerCase()
  return TYPE_LABELS[key] ?? (key ? key.replace(/[_-]+/g, ' ') : 'Item')
}

function FieldRow({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) {
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="flex items-start gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
          {label}
        </p>
        <p className="mt-0.5 break-all font-mono text-sm text-[var(--ob-text)]">
          {secret && !revealed ? '•'.repeat(Math.min(value.length, 16)) : value}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {secret && (
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            aria-label={revealed ? `Hide ${label}` : `Show ${label}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copy ${label}`}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
        >
          {copied ? <Check size={13} className="text-[var(--ob-success)]" /> : <Copy size={13} />}
        </button>
      </div>
    </div>
  )
}

function customFieldPairs(raw: string | null): { label: string; value: string }[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map((entry) => ({
          label: String(entry.label ?? entry.key ?? entry.name ?? 'Field'),
          value: String(entry.value ?? ''),
        }))
        .filter((pair) => pair.value.length > 0)
    }
    if (parsed && typeof parsed === 'object') {
      return Object.entries(parsed)
        .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
        .map(([key, value]) => ({ label: key, value: String(value) }))
    }
  } catch {
    return [{ label: 'Custom fields', value: raw }]
  }
  return []
}

function VaultDetail({
  row,
  unsealed,
  mek,
  offline,
  onDelete,
  onSaved,
}: {
  row: VaultSecretRow
  unsealed: UnsealedVaultItem
  mek: Uint8Array<ArrayBuffer>
  offline: boolean
  onDelete: () => void
  onSaved: () => Promise<void>
}) {
  const pairs = customFieldPairs(unsealed.customFields)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const [draft, setDraft] = useState({
    name: unsealed.name ?? '',
    username: unsealed.username ?? '',
    password: unsealed.password ?? '',
    url: unsealed.url ?? '',
    notes: unsealed.notes ?? '',
  })

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]'

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const { encryptedFields } = await sealFields(
        {
          name: draft.name,
          username: draft.username,
          password: draft.password,
          url: draft.url,
          notes: draft.notes,
        },
        VAULT_ENCRYPTED_FIELDS,
        mek,
        row.dek,
      )
      const fields = {
        username: encryptedFields.username ?? null,
        password: encryptedFields.password ?? null,
        url: encryptedFields.url ?? null,
        notes: encryptedFields.notes ?? null,
      }
      try {
        if (offline) throw new Error('offline')
        await updateVaultSecret({
          data: {
            id: row.id,
            title: encryptedFields.name ?? draft.name.trim(),
            fields,
          },
        })
      } catch {
        const pending: LocalVaultItem = {
          ...row,
          name: encryptedFields.name ?? draft.name.trim(),
          username: fields.username,
          password: fields.password,
          url: fields.url,
          notes: fields.notes,
          updatedAt: new Date().toISOString(),
          localOnly: true,
          pendingKind: 'update',
        }
        await saveLocalVaultItem(pending)
      }
      setEditing(false)
      await onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save changes')
    } finally {
      setSaving(false)
    }
  }

  const toggleShare = async () => {
    if (shareBusy) return
    setShareBusy(true)
    setShareError(null)
    try {
      const next = !row.isPublic
      if (offline) throw new Error('Connect to change sharing')
      await setVaultSecretPublic({ data: { id: row.id, isPublic: next } })
      if (next) {
        const dek = await unwrapDekBase64(row, mek)
        if (!dek) throw new Error('This item has no unlock key yet')
        const url = `${window.location.origin}/vault/${row.id}#${encodeDekFragment(dek)}`
        await navigator.clipboard.writeText(url)
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 1600)
      }
      await onSaved()
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not update sharing')
    } finally {
      setShareBusy(false)
    }
  }

  if (editing) {
    return (
      <form
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-2 border-t border-[var(--ob-border)] px-4 py-3"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="Item name"
            className={inputClass}
          />
          <input
            value={draft.username}
            onChange={(event) => setDraft({ ...draft, username: event.target.value })}
            placeholder="Username or email"
            autoComplete="off"
            className={inputClass}
          />
          <input
            value={draft.password}
            onChange={(event) => setDraft({ ...draft, password: event.target.value })}
            placeholder="Password or secret"
            autoComplete="new-password"
            className={inputClass}
          />
          <input
            value={draft.url}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })}
            placeholder="Link (optional)"
            className={inputClass}
          />
        </div>
        <textarea
          value={draft.notes}
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          placeholder="Notes (optional)"
          rows={2}
          className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
        />
        {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={saving || !draft.name.trim()}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            Cancel
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] px-4 py-3">
      {unsealed.username && <FieldRow label="Username" value={unsealed.username} />}
      {unsealed.password && <FieldRow label="Password" value={unsealed.password} secret />}
      {unsealed.url && <FieldRow label="Link" value={unsealed.url} />}
      {unsealed.cardNumber && <FieldRow label="Card number" value={unsealed.cardNumber} secret />}
      {unsealed.cardholderName && <FieldRow label="Cardholder" value={unsealed.cardholderName} />}
      {unsealed.cardExpiry && <FieldRow label="Expiry" value={unsealed.cardExpiry} />}
      {unsealed.cardCVV && <FieldRow label="CVV" value={unsealed.cardCVV} secret />}
      {unsealed.cardPIN && <FieldRow label="PIN" value={unsealed.cardPIN} secret />}
      {pairs.map((pair) => (
        <FieldRow key={`${pair.label}-${pair.value}`} label={pair.label} value={pair.value} />
      ))}
      {unsealed.notes && (
        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
          <p className="text-[10px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
            Notes
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ob-text)]">
            {unsealed.notes}
          </p>
        </div>
      )}
      {!unsealed.username &&
        !unsealed.password &&
        !unsealed.url &&
        !unsealed.notes &&
        pairs.length === 0 &&
        !unsealed.cardNumber && (
          <p className="text-xs text-[var(--ob-text-muted)]">
            No readable fields were found for this item.
          </p>
        )}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={() => void toggleShare()}
          disabled={shareBusy}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
            row.isPublic
              ? 'border-[var(--ob-success)]/50 text-[var(--ob-success)] hover:bg-[var(--ob-hover)]'
              : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]'
          }`}
        >
          {row.isPublic ? <GlobeLock size={12} /> : <Globe size={12} />}
          {shareCopied ? 'Link copied' : row.isPublic ? 'Stop sharing' : 'Share'}
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft({
              name: unsealed.name ?? '',
              username: unsealed.username ?? '',
              password: unsealed.password ?? '',
              url: unsealed.url ?? '',
              notes: unsealed.notes ?? '',
            })
            setEditing(true)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]"
        >
          <Pencil size={12} />
          Edit
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
        >
          <Trash2 size={12} />
          Move to trash
        </button>
      </div>
      {shareError && <p className="text-right text-xs text-[var(--ob-danger)]">{shareError}</p>}
    </div>
  )
}

const NEW_TYPES = ['login', 'password', 'card', 'note', 'api_key'] as const

function NewVaultItem({
  mek,
  offline,
  onSaved,
}: {
  mek: Uint8Array<ArrayBuffer>
  offline: boolean
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<(typeof NEW_TYPES)[number]>('login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const { encryptedFields, wrappedDek } = await sealFields(
        { name, username, password, url, notes },
        VAULT_ENCRYPTED_FIELDS,
        mek,
      )
      const metadata = JSON.stringify({ itemType: type, dek: wrappedDek })
      const fields = {
        username: encryptedFields.username ?? null,
        password: encryptedFields.password ?? null,
        url: encryptedFields.url ?? null,
        notes: encryptedFields.notes ?? null,
      }
      try {
        if (offline) throw new Error('offline')
        await createVaultSecret({
          data: {
            type,
            title: encryptedFields.name ?? name.trim(),
            metadata,
            fields,
          },
        })
      } catch {
        const pending: LocalVaultItem = {
          id: crypto.randomUUID(),
          type,
          itemType: type,
          storageVersion: 2,
          workspaceId: null,
          updatedAt: new Date().toISOString(),
          name: encryptedFields.name ?? name.trim(),
          username: fields.username,
          password: fields.password,
          url: fields.url,
          notes: fields.notes,
          customFields: null,
          cardNumber: null,
          cardholderName: null,
          cardExpiry: null,
          cardCVV: null,
          cardPIN: null,
          dek: wrappedDek,
          localOnly: true,
          pendingKind: 'create',
          pendingType: type,
          pendingMetadata: metadata,
        }
        await saveLocalVaultItem(pending)
      }
      setName('')
      setUsername('')
      setPassword('')
      setUrl('')
      setNotes('')
      setOpen(false)
      onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the item')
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
        Add item
      </button>
    )
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="mb-4 flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4"
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Item name"
          className={inputClass}
        />
        <select
          value={type}
          onChange={(event) => setType(event.target.value as (typeof NEW_TYPES)[number])}
          className={inputClass}
        >
          {NEW_TYPES.map((value) => (
            <option key={value} value={value}>
              {TYPE_LABELS[value] ?? value}
            </option>
          ))}
        </select>
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="Username or email"
          autoComplete="off"
          className={inputClass}
        />
        <input
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Password or secret"
          autoComplete="new-password"
          className={inputClass}
        />
        <input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="Link (optional)"
          className={inputClass}
        />
      </div>
      <textarea
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Notes (optional)"
        rows={2}
        className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
      />
      <p className="text-[11px] text-[var(--ob-text-subtle)]">
        Everything is encrypted on this device before it is saved.
      </p>
      {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save item'}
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

function VaultPage() {
  const { signedIn, keychain, secrets, offline } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [mek, setMek] = useState<Uint8Array<ArrayBuffer> | null>(null)
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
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
      const label = labelFor(item)
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [scoped])

  const visible = useMemo(
    () => (typeFilter ? scoped.filter((item) => labelFor(item) === typeFilter) : scoped),
    [scoped, typeFilter],
  )

  const unlocked = Boolean(mek)

  const displayName = (item: VaultSecretRow): string => {
    const name = unsealed[item.id]?.name
    if (!name) return `Encrypted ${labelFor(item).toLowerCase()}`
    return name
  }

  const lock = () => {
    setMek(null)
    setUnsealed({})
    setExpandedId(null)
  }

  const removeItem = async (id: string) => {
    const row = allSecrets.find((item) => item.id === id)
    if (row?.pendingKind === 'create') {
      await deleteLocalVaultItem(id)
      setExpandedId(null)
      await refreshLocal()
      return
    }
    try {
      if (offline) throw new Error('offline')
      await deleteVaultSecret({ data: { id } })
      await router.invalidate()
    } catch {
      if (!row) return
      await saveLocalVaultItem({ ...row, localOnly: true, pendingKind: 'delete' })
      setExpandedId(null)
      await refreshLocal()
    }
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
          action={
            <SignInButton />
          }
        />
      ) : (
        <>
          {!unlocked && <VaultUnlock keychain={chain} onUnlock={setMek} />}
          {mek && (
            <NewVaultItem
              mek={mek}
              offline={offline}
              onSaved={() => void refreshAfterSave()}
            />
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
                  const isOpen = expandedId === item.id
                  const fields = unsealed[item.id]
                  return (
                    <li
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : item.id)}
                        aria-expanded={isOpen}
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
                            {labelFor(item)} · Updated {formatRelativeTime(item.updatedAt)}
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
                      {isOpen && fields && mek && (
                        <VaultDetail
                          row={item}
                          unsealed={fields}
                          mek={mek}
                          offline={offline}
                          onDelete={() => void removeItem(item.id)}
                          onSaved={refreshAfterSave}
                        />
                      )}
                      {isOpen && !fields && (
                        <div className="border-t border-[var(--ob-border)] px-4 py-3">
                          <p className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
                            <ShieldCheck size={13} className="text-[var(--ob-success)]" />
                            Unlock the vault to read this item.
                          </p>
                        </div>
                      )}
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
