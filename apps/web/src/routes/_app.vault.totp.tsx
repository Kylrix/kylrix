import { createFileRoute, Link } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel } from '../lib/format'
import { getCurrentSession } from '../server/session'
import { listTotpSecrets } from '../server/vault'

export const Route = createFileRoute('/_app/vault/totp')({
  loader: async () => {
    const user = await getCurrentSession()
    const items = user ? await listTotpSecrets() : []
    return { signedIn: Boolean(user), items }
  },
  component: TotpPage,
})

function TotpPage() {
  const { signedIn, items } = Route.useLoaderData()
  const { active } = useWorkspace()

  return (
    <>
      <PageHeader
        title="TOTPs"
        description="One-time codes generated on this device, never on a server."
      />

      {active && (
        <p className="mb-4 text-xs text-[var(--ob-text-subtle)]">
          Authenticators are personal and not shared into workspaces.
        </p>
      )}

      {!signedIn ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="Sign in to see your authenticators"
          description="TOTP entries belong to your account and are decrypted only on your devices."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="No authenticators yet"
          description="TOTP entries you add in a Kylrix app will appear here with live codes."
        />
      ) : (
        <>
          <div className="mb-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
            <p className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
              <ShieldCheck size={13} className="text-[var(--ob-success)]" />
              Accounts and secrets are end-to-end encrypted. Codes are generated only after your
              vault is unlocked in a Kylrix app.
            </p>
          </div>
          <ul className="flex flex-col gap-2">
            {items.map((item, index) => (
              <li
                key={item.id}
                className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                  <ShieldCheck size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                    Encrypted authenticator {index + 1}
                  </p>
                  <p className="text-xs text-[var(--ob-text-muted)]">
                    Added {formatDateLabel(item.createdAt)}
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
