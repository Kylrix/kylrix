import { useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Lock, ShieldCheck } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime } from '../lib/format'
import { getCurrentSession } from '../server/session'
import type { VaultItem } from '../server/vault'
import { listVaultItems } from '../server/vault'

export const Route = createFileRoute('/_app/vault/')({
  loader: async () => {
    const user = await getCurrentSession()
    const items = user ? await listVaultItems() : []
    return { signedIn: Boolean(user), items }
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

function labelFor(item: VaultItem): string {
  const key = (item.itemType || item.type || '').toLowerCase()
  return TYPE_LABELS[key] ?? (key ? key.replace(/[_-]+/g, ' ') : 'Item')
}

function VaultPage() {
  const { signedIn, items } = Route.useLoaderData()
  const { active } = useWorkspace()
  const [typeFilter, setTypeFilter] = useState<string | null>(null)

  const scoped = useMemo(
    () => items.filter((item) => (active ? item.workspaceId === active.id : !item.workspaceId)),
    [items, active],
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

  return (
    <>
      <PageHeader
        title="Vault"
        description="Secrets stay encrypted on your device. Nothing readable leaves it."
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
      ) : scoped.length === 0 ? (
        <EmptyState
          icon={<Lock size={22} />}
          title="No items yet"
          description="Vault items you save in a Kylrix app will appear here, grouped by type."
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-1.5">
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

          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
            <p className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
              <ShieldCheck size={13} className="text-[var(--ob-success)]" />
              Titles and fields are end-to-end encrypted. Names stay hidden until your vault is
              unlocked in a Kylrix app.
            </p>
          </div>

          <ul className="mt-4 flex flex-col gap-2">
            {visible.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                  <Lock size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-[var(--ob-text-strong)]">
                    Encrypted {labelFor(item).toLowerCase()}
                  </p>
                  <p className="text-xs text-[var(--ob-text-muted)]">
                    Updated {formatRelativeTime(item.updatedAt)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                  Locked
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
