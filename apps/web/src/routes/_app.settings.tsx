import { useEffect, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  Check,
  Download,
  KeyRound,
  Monitor,
  Moon,
  Sun,
  Upload,
  UserPlus,
  X,
} from 'lucide-react'
import { PageHeader } from '../components/shell/PageHeader'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { authClient } from '../lib/auth-client'
import { systemHealth } from '../server/health'
import { getCurrentSession } from '../server/session'
import type { SessionUser } from '../server/session'
import type { ThemeChoice } from '../lib/theme'
import { applyTheme, readThemeChoice } from '../lib/theme'
import type { ImportSummary } from '../server/data-transfer'
import { exportAccountData, importAccountData } from '../server/data-transfer'
import type { ActiveSession } from '../server/security'
import {
  changeAccountPassword,
  listActiveSessions,
  revokeActiveSession,
  revokeOtherSessions,
} from '../server/security'
import type { WorkspaceMemberView } from '../server/workspaces'
import {
  addWorkspaceMember,
  listWorkspaceMembers,
  removeWorkspaceMember,
} from '../server/workspaces'

export const Route = createFileRoute('/_app/settings')({
  loader: async () => {
    const [health, user] = await Promise.all([systemHealth(), getCurrentSession()])
    return { health, user }
  },
  component: SettingsPage,
})

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

function SettingsPage() {
  const { health, user } = Route.useLoaderData()
  const { workspaces, active } = useWorkspace()
  const [theme, setTheme] = useState<ThemeChoice>(readThemeChoice)

  return (
    <>
      <PageHeader title="Settings" description="Appearance, workspace, and runtime details." />

      <div className="flex flex-col gap-4">
        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Account</h2>
          {user ? (
            <ProfileForm user={user} />
          ) : (
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              You are browsing as a guest.{" "}
              <Link to="/sign-in" className="font-medium text-[var(--ob-primary)] hover:underline">
                Sign in
              </Link>{" "}
              to sync ideas, goals, and vault items.
            </p>
          )}
        </section>

        {user && (
          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Security</h2>
            <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
              Control your password and the devices signed in to your account.
            </p>
            <AccountSecurity />
          </section>
        )}

        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Workspace</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            {active
              ? `You are in ${active.name}. Switch workspaces from the sidebar.`
              : 'You are in your personal space. Switch workspaces from the sidebar.'}
          </p>
          {workspaces.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {workspaces.map((workspace) => (
                <li
                  key={workspace.id}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    workspace.id === active?.id
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                  }`}
                >
                  {workspace.name}
                  {workspace.role === 'member' ? ' · shared' : ''}
                </li>
              ))}
            </ul>
          )}
          {active && <WorkspaceMembers workspaceId={active.id} canManage={active.role === 'owner'} />}
        </section>

        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Appearance</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Follow your device, or pin a theme for this browser.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
              const isActive = theme === value
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setTheme(value)
                    applyTheme(value)
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition-colors ${
                    isActive
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  <Icon size={15} />
                  {label}
                  {isActive && <Check size={14} className="text-[var(--ob-primary)]" />}
                </button>
              )
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Data</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Export everything as JSON, or bring a previous export back in. Vault and TOTP
            entries stay encrypted; unlock them with your master password after importing.
          </p>
          <DataTransfer signedIn={Boolean(user)} />
        </section>

        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Runtime</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Names and counts only. Secrets are injected at runtime and never rendered.
          </p>
          <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            <dt className="text-[var(--ob-text-muted)]">Injected variables</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">{health.processKeys}</dd>
            <dt className="text-[var(--ob-text-muted)]">Worker bindings</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">{health.workerEnvKeys}</dd>
            <dt className="text-[var(--ob-text-muted)]">Database URL</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">
              {health.hasTursoUrl ? 'configured' : 'missing'}
            </dd>
            <dt className="text-[var(--ob-text-muted)]">Database token</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">
              {health.hasTursoToken ? 'configured' : 'missing'}
            </dd>
          </dl>
        </section>
      </div>
    </>
  )
}

function ProfileForm({ user }: { user: SessionUser }) {
  const router = useRouter()
  const [name, setName] = useState(user.name)
  const [username, setUsername] = useState(user.username ?? '')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = name.trim() !== user.name || username.trim() !== (user.username ?? '')

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      const payload: { name?: string; username?: string } = {}
      if (name.trim() && name.trim() !== user.name) payload.name = name.trim()
      const nextUsername = username.trim()
      if (nextUsername && nextUsername !== (user.username ?? '')) payload.username = nextUsername
      const result = await authClient.updateUser(payload)
      if (result.error) {
        setError(result.error.message || 'Could not update your profile')
        return
      }
      await router.invalidate()
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your profile')
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  return (
    <form onSubmit={(event) => void save(event)} className="mt-3 flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
          Display name
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setSaved(false)
            }}
            placeholder="Your name"
            maxLength={120}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
          Username
          <input
            value={username}
            onChange={(event) => {
              setUsername(event.target.value)
              setSaved(false)
            }}
            placeholder="lowercase, 3-32 characters"
            maxLength={32}
            autoComplete="username"
            className={inputClass}
          />
        </label>
      </div>

      <div className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
        Email
        <span className="truncate font-medium text-[var(--ob-text-strong)]">{user.email}</span>
      </div>

      {error && (
        <p className="rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy || !dirty || !name.trim()}
          className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save profile'}
        </button>
        {saved && <span className="text-xs text-[var(--ob-success)]">Saved</span>}
      </div>
    </form>
  )
}

function WorkspaceMembers({
  workspaceId,
  canManage,
}: {
  workspaceId: string
  canManage: boolean
}) {
  const [members, setMembers] = useState<WorkspaceMemberView[]>([])
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listWorkspaceMembers({ data: { workspaceId } })
        if (!cancelled) setMembers(rows)
      } catch {
        if (!cancelled) setMembers([])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [workspaceId, refresh])

  const invite = async (event: React.FormEvent) => {
    event.preventDefault()
    const value = identifier.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      await addWorkspaceMember({ data: { workspaceId, identifier: value } })
      setIdentifier('')
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that member')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (userId: string) => {
    setError(null)
    try {
      await removeWorkspaceMember({ data: { workspaceId, userId } })
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove that member')
    }
  }

  const inputClass =
    'h-9 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  return (
    <div className="mt-4 border-t border-[var(--ob-border)] pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
        Members
      </h3>
      <ul className="mt-2 flex flex-col gap-1.5">
        {members.map((member) => (
          <li
            key={member.userId}
            className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-[var(--ob-text-strong)]">
                {member.name}
                {member.isYou ? ' (you)' : ''}
              </p>
              <p className="truncate text-xs text-[var(--ob-text-muted)]">
                {member.username ? `@${member.username} · ` : ''}
                {member.email}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
              {member.role}
            </span>
            {canManage && member.role !== 'owner' && !member.isYou && (
              <button
                type="button"
                onClick={() => void remove(member.userId)}
                aria-label={`Remove ${member.name}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
              >
                <X size={14} />
              </button>
            )}
          </li>
        ))}
        {members.length === 0 && (
          <li className="text-xs text-[var(--ob-text-subtle)]">No members yet.</li>
        )}
      </ul>

      {canManage && (
        <form onSubmit={(event) => void invite(event)} className="mt-3 flex items-center gap-2">
          <input
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value)
              setError(null)
            }}
            placeholder="Email or username"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={busy || !identifier.trim()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus size={14} />
            Add
          </button>
        </form>
      )}

      {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}

function DataTransfer({ signedIn }: { signedIn: boolean }) {
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [imported, setImported] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const doExport = async () => {
    if (busy || !signedIn) return
    setBusy('export')
    setError(null)
    try {
      const payload = await exportAccountData()
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `kylrix-export-${payload.exportedAt.slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not export your data')
    } finally {
      setBusy(null)
    }
  }

  const doImport = async (file: File) => {
    if (busy || !signedIn) return
    setBusy('import')
    setError(null)
    setSummary(null)
    setImported(false)
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      const result = await importAccountData({ data: { payload: parsed } })
      setSummary(result)
      setImported(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import that file')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void doExport()}
          disabled={busy !== null || !signedIn}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
        >
          <Download size={15} />
          {busy === 'export' ? 'Exporting…' : 'Export'}
        </button>
        <label
          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] ${
            busy !== null || !signedIn ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          <Upload size={15} />
          {busy === 'import' ? 'Importing…' : 'Import'}
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void doImport(file)
            }}
          />
        </label>
        {!signedIn && (
          <span className="text-xs text-[var(--ob-text-subtle)]">Sign in to transfer data.</span>
        )}
      </div>

      {imported && summary && (
        <p className="text-xs text-[var(--ob-success)]">
          Imported{' '}
          {Object.entries(summary)
            .filter(([, value]) => value.imported > 0)
            .map(([key, value]) => `${value.imported} ${key}`)
            .join(', ') || 'nothing new'}
          .
        </p>
      )}

      {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}

function AccountSecurity() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [sessions, setSessions] = useState<ActiveSession[] | null>(null)
  const [sessionsRefresh, setSessionsRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listActiveSessions()
        if (!cancelled) setSessions(rows)
      } catch {
        if (!cancelled) setSessions([])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [sessionsRefresh])

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)
    if (next.length < 8) {
      setError('New password must be at least 8 characters')
      return
    }
    if (next !== confirm) {
      setError('New passwords do not match')
      return
    }
    setBusy(true)
    try {
      await changeAccountPassword({ data: { currentPassword: current, newPassword: next } })
      setCurrent('')
      setNext('')
      setConfirm('')
      setNotice('Password updated. Other devices were signed out.')
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not change your password')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (sessionId: string) => {
    setError(null)
    try {
      await revokeActiveSession({ data: { sessionId } })
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out that device')
    }
  }

  const revokeAll = async () => {
    setError(null)
    try {
      await revokeOtherSessions()
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out other devices')
    }
  }

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  const otherCount = sessions?.filter((session) => !session.isCurrent).length ?? 0

  return (
    <div className="mt-4 flex flex-col gap-4">
      <form onSubmit={(event) => void changePassword(event)} className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
          <KeyRound size={12} />
          Password
        </h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            type="password"
            value={current}
            onChange={(event) => {
              setCurrent(event.target.value)
              setNotice(null)
            }}
            placeholder="Current password"
            autoComplete="current-password"
            className={inputClass}
          />
          <input
            type="password"
            value={next}
            onChange={(event) => {
              setNext(event.target.value)
              setNotice(null)
            }}
            placeholder="New password"
            autoComplete="new-password"
            className={inputClass}
          />
          <input
            type="password"
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value)
              setNotice(null)
            }}
            placeholder="Confirm new password"
            autoComplete="new-password"
            className={inputClass}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={busy || !current || !next || !confirm}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Updating…' : 'Update password'}
          </button>
          {notice && <span className="text-xs text-[var(--ob-success)]">{notice}</span>}
        </div>
      </form>

      <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
            Signed-in devices
          </h3>
          {otherCount > 0 && (
            <button
              type="button"
              onClick={() => void revokeAll()}
              className="text-xs font-medium text-[var(--ob-danger)] transition-opacity hover:opacity-80"
            >
              Sign out other devices
            </button>
          )}
        </div>
        {sessions === null ? (
          <p className="text-xs text-[var(--ob-text-subtle)]">Loading…</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-[var(--ob-text-strong)]">
                    {session.userAgent?.split(' ').slice(0, 3).join(' ') || 'Unknown device'}
                    {session.isCurrent ? ' · this device' : ''}
                  </p>
                  <p className="truncate text-xs text-[var(--ob-text-muted)]">
                    Started {session.createdAt.slice(0, 10)}
                    {session.ipAddress ? ` · ${session.ipAddress}` : ''}
                  </p>
                </div>
                {!session.isCurrent && (
                  <button
                    type="button"
                    onClick={() => void revoke(session.id)}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
                  >
                    Sign out
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
      </div>
    </div>
  )
}
