import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LockOpen,
  ShieldCheck,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime } from '../lib/format'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import { deriveMekFromMasterPassword, unsealVaultRow } from '../lib/vault-crypto'
import { getCurrentSession } from '../server/session'
import type { VaultKeychainEntry, VaultSecretRow } from '../server/vault'
import { getVaultKeychain, getVaultSecrets } from '../server/vault'

export const Route = createFileRoute('/_app/vault/')({
  loader: async () => {
    const user = await getCurrentSession()
    const [keychain, secrets] = user
      ? await Promise.all([getVaultKeychain(), getVaultSecrets()])
      : [[], []]
    return { signedIn: Boolean(user), keychain, secrets }
  },
  component: VaultPage,
})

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

function UnlockPanel({
  keychain,
  onUnlock,
}: {
  keychain: VaultKeychainEntry[]
  onUnlock: (mek: Uint8Array<ArrayBuffer>) => void
}) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState(false)

  const entry =
    keychain.find((item) => item.type === 'password' && !item.isPending) ??
    keychain.find((item) => item.type === 'password')

  if (!entry) {
    return (
      <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
        <KeyRound size={20} className="text-[var(--ob-text-subtle)]" />
        <h2 className="mt-3 text-sm font-semibold text-[var(--ob-text-strong)]">
          No master password on this account yet
        </h2>
        <p className="mt-1 max-w-md text-sm text-[var(--ob-text-muted)]">
          Set up your vault in a Kylrix app once. After that you can unlock and read your secrets
          here, decrypted on this device.
        </p>
      </div>
    )
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !password) return
    setBusy(true)
    setError(null)
    try {
      const mek = await deriveMekFromMasterPassword({
        password,
        salt: entry.salt,
        wrappedKey: entry.wrappedKey,
        params: entry.params,
        isArgon: entry.isArgon,
      })
      if (!mek) {
        setError('That master password did not unlock the vault.')
        return
      }
      setPassword('')
      onUnlock(mek)
    } catch {
      setError('Could not unlock the vault on this device.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6"
    >
      <div className="flex items-center gap-2">
        <Lock size={18} className="text-[var(--ob-primary)]" />
        <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Unlock your vault</h2>
      </div>
      <p className="mt-1 max-w-md text-sm text-[var(--ob-text-muted)]">
        Enter your master password. It is used on this device only to decrypt names and fields —
        it is never sent to the server.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <input
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Master password"
            autoComplete="current-password"
            className="h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] pl-3 pr-10 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <button
            type="button"
            onClick={() => setShow((value) => !value)}
            aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        <button
          type="submit"
          disabled={busy || !password}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <LockOpen size={15} />
          {busy ? 'Unlocking…' : 'Unlock'}
        </button>
      </div>
      {error && (
        <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}
    </form>
  )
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

function VaultDetail({ unsealed }: { unsealed: UnsealedVaultItem }) {
  const pairs = customFieldPairs(unsealed.customFields)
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
    </div>
  )
}

function VaultPage() {
  const { signedIn, keychain, secrets } = Route.useLoaderData()
  const { active } = useWorkspace()
  const [mek, setMek] = useState<Uint8Array<ArrayBuffer> | null>(null)
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    if (!mek) {
      setUnsealed({})
      return
    }
    let cancelled = false
    const run = async () => {
      const entries = await Promise.all(
        secrets.map(async (secret) => {
          const fields = await unsealVaultRow({ ...secret }, mek)
          return [secret.id, fields] as const
        }),
      )
      if (!cancelled) setUnsealed(Object.fromEntries(entries))
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [mek, secrets])

  const scoped = useMemo(
    () => secrets.filter((item) => (active ? item.workspaceId === active.id : !item.workspaceId)),
    [secrets, active],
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

      {!signedIn ? (
        <EmptyState
          icon={<Lock size={22} />}
          title="Sign in to see your vault"
          description="Vault items are tied to your account and decrypted only on your devices."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : (
        <>
          {!unlocked && <UnlockPanel keychain={keychain} onUnlock={setMek} />}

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
                      </button>
                      {isOpen && fields && <VaultDetail unsealed={fields} />}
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
