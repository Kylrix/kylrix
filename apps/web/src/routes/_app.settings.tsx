import { useEffect, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  AppWindow,
  BellRing,
  Check,
  CloudOff,
  CreditCard,
  Database,
  Download,
  Fingerprint,
  KeyRound,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { authClient } from '../lib/auth-client'
import { readCache } from '../lib/offline/store'
import { listLocalEvents } from '../lib/offline/event-store'
import { listLocalFlows } from '../lib/offline/flow-store'
import { listLocalForms } from '../lib/offline/form-store'
import { listLocalGoals } from '../lib/offline/goal-store'
import { listLocalIdeas } from '../lib/offline/idea-store'
import type { EventItem } from '../server/events'
import type { Flow } from '../server/flows'
import type { UpcomingJob } from '../server/scheduled-jobs'
import { cancelMyScheduledJob, listMyScheduledJobs } from '../server/scheduled-jobs'
import type { Form } from '../server/forms'
import type { Goal } from '../server/goals'
import type { Idea } from '../server/ideas'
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
import type { TokenView } from '../server/pats'
import { createToken, listTokens, revokeToken } from '../server/pats'
import type { WorkspaceMemberView } from '../server/workspaces'
import {
  addWorkspaceMember,
  deleteWorkspace,
  getWorkspaceInvite,
  leaveWorkspace,
  listWorkspaceMembers,
  removeWorkspaceMember,
  updateWorkspace,
} from '../server/workspaces'
import type { ProfileDetails } from '../server/profiles'
import { getMyProfileDetails, updateProfileDetails } from '../server/profiles'
import type { AuthorizedApp, LinkedIdentity } from '../server/identities'
import { listIdentities, revokeAuthorizedApp, unlinkIdentity } from '../server/identities'
import { getBillingStatus } from '../server/billing'
import {
  disconnectTelegram,
  getTelegramStatus,
  initializeTelegramConnection,
} from '../server/telegram'
import type { TelegramStatus } from '../server/telegram'

function downloadJson(payload: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

const SETTINGS_TABS = [
  { key: 'general', label: 'General', icon: SlidersHorizontal },
  { key: 'security', label: 'Security', icon: ShieldCheck },
  { key: 'workspace', label: 'Workspace', icon: Users },
  { key: 'billing', label: 'Billing', icon: CreditCard },
  { key: 'developers', label: 'Developers', icon: KeyRound },
  { key: 'data', label: 'Data', icon: Database },
] as const

type SettingsTab = (typeof SETTINGS_TABS)[number]['key']

function isSettingsTab(value: string): value is SettingsTab {
  return SETTINGS_TABS.some((tab) => tab.key === value)
}

export const Route = createFileRoute('/_app/settings')({
  head: () => ({ meta: [{ title: 'Settings · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => ({
    tab: typeof search.tab === 'string' && isSettingsTab(search.tab) ? search.tab : undefined,
  }),
  loader: async () => {
    try {
      const [health, user] = await Promise.all([systemHealth(), getCurrentSession()])
      const [tokens, profile, billing, identities, schedules] = user
        ? await Promise.all([
            listTokens(),
            getMyProfileDetails(),
            getBillingStatus(),
            listIdentities(),
            listMyScheduledJobs().catch((): UpcomingJob[] => []),
          ])
        : [[], null, null, { identities: [], apps: [] }, []]
      return { health, user, tokens, profile, billing, identities, schedules, offline: false }
    } catch {
      const cached = await readCache<{ user: SessionUser | null }>('shell')
      return {
        health: { processKeys: 0, hasTursoUrl: false, hasTursoToken: false, workerEnvKeys: 0 },
        user: cached[0]?.user ?? null,
        tokens: [],
        profile: null,
        billing: null,
        identities: { identities: [], apps: [] },
        schedules: [],
        offline: true,
      }
    }
  },
  component: SettingsPage,
})

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

function planSummary(tier: string): string {
  switch (tier) {
    case 'CONTRIBUTOR':
      return 'Contributor thanks: everything is unlocked.'
    case 'PRO':
      return 'Everything unlocked for one person.'
    case 'TEAMS':
      return 'Shared workspaces for a small team.'
    case 'ORG':
      return 'Organization-wide access and controls.'
    case 'LIFETIME':
      return 'Lifetime access, no renewal.'
    default:
      return 'Free plan. Your data stays yours.'
  }
}

function SettingsPage() {
  const { health, user, tokens, profile, billing, identities, schedules, offline } =
    Route.useLoaderData()
  const { tab } = Route.useSearch()
  const { workspaces, active } = useWorkspace()
  const router = useRouter()
  const [theme, setTheme] = useState<ThemeChoice>(readThemeChoice)
  const activeTab: SettingsTab = tab ?? 'general'

  const pick = (key: SettingsTab) => {
    void router.navigate({ to: '/settings', search: { tab: key }, replace: true })
  }

  return (
    <>
      <PageHeader
        title="Settings"
        description="Manage your account, workspace, and data."
      />

      {offline && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>
            You are offline. Appearance still works; account, workspace, and security changes need a
            connection.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <nav
          aria-label="Settings"
          className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:w-44 lg:shrink-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0"
        >
          {SETTINGS_TABS.map(({ key, label, icon: Icon }) => {
            const isActive = key === activeTab
            return (
              <button
                key={key}
                type="button"
                onClick={() => pick(key)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[var(--ob-chip)] text-[var(--ob-text-strong)] shadow-[inset_2px_0_0_var(--ob-primary)]'
                    : 'text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                }`}
              >
                <Icon size={16} />
                {label}
              </button>
            )
          })}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {activeTab === 'general' && (
            <>
              <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Account</h2>
                {user ? (
                  <ProfileForm user={user} profile={profile} />
                ) : (
                  <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
                    You are browsing as a guest.{" "}
                    <SignInButton className="font-medium text-[var(--ob-primary)] hover:underline" />{" "}
                    to sync ideas, goals, and vault items.
                  </p>
                )}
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
            </>
          )}

          {activeTab === 'security' && (
            <>
              {!user && (
                <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                  <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Security</h2>
                  <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
                    <SignInButton className="font-medium text-[var(--ob-primary)] hover:underline" />{" "}
                    to manage your password, passkeys, and signed-in devices.
                  </p>
                </section>
              )}

              {user && (
                <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                  <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                    Connected accounts
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
                    Link Google or GitHub to sign in with one tap, and review apps you allowed to use
                    Sign in with Kylrix.
                  </p>
                  <ConnectedAccounts identities={identities.identities} apps={identities.apps} />
                </section>
              )}

              {user && (
                <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                  <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Connections</h2>
                  <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
                    Capture ideas, track goals, and search your workspace from Telegram or Discord.
                  </p>
                  <TelegramConnectionCard />
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/connect/discord"
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                    >
                      <MessageCircle size={14} />
                      Discord
                    </Link>
                  </div>
                </section>
              )}

              {user && (
                <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
                    <BellRing size={15} className="text-[var(--ob-text-subtle)]" />
                    Scheduled reminders
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
                    Goal deadlines and event start times schedule a reminder automatically. Cancel one
                    here to stop it.
                  </p>
                  <ScheduledReminders jobs={schedules} />
                </section>
              )}

              {user && (
                <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                  <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Security</h2>
                  <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
                    Control your password and the devices signed in to your account.
                  </p>
                  <AccountSecurity />
                </section>
              )}
            </>
          )}

          {activeTab === 'workspace' && (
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
              {active && (
                <WorkspaceManagement
                  id={active.id}
                  name={active.name}
                  description={active.description}
                  role={active.role}
                />
              )}
              {active && (
                <WorkspaceMembers workspaceId={active.id} canManage={active.role === 'owner'} />
              )}
            </section>
          )}

          {activeTab === 'billing' && (
            <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
              <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Plan</h2>
              {billing ? (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full border border-[var(--ob-primary)] bg-[var(--ob-chip)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ob-text-strong)]">
                      {billing.tier}
                    </span>
                    <span className="text-[var(--ob-text-muted)]">{planSummary(billing.tier)}</span>
                  </div>
                  {billing.expiresAt && (
                    <p className="mt-1 text-xs text-[var(--ob-text-subtle)]">
                      Active until {new Date(billing.expiresAt).toLocaleDateString()}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {billing.tier === 'FREE' ? (
                      <Link
                        to="/billing/checkout"
                        search={{ planId: 'PRO_MONTH', months: '1', method: 'CRYPTO' }}
                        className="inline-flex items-center rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
                      >
                        Upgrade your plan
                      </Link>
                    ) : (
                      <Link
                        to="/pricing"
                        className="inline-flex items-center rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
                      >
                        View plans
                      </Link>
                    )}
                    <Link
                      to="/billing/checkout"
                      search={{ planId: 'PRO_MONTH', months: '12', method: 'CRYPTO' }}
                      className="inline-flex items-center rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                    >
                      Yearly option
                    </Link>
                  </div>
                  {billing.transactions.length > 0 && (
                    <ul className="mt-4 divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]">
                      {billing.transactions.slice(0, 5).map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-2 text-xs"
                        >
                          <span className="min-w-0 truncate text-[var(--ob-text-muted)]">
                            {tx.plan}
                            {tx.createdAt
                              ? ` · ${new Date(tx.createdAt).toLocaleDateString(undefined, {
                                  dateStyle: 'medium',
                                })}`
                              : ''}
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span
                              className={
                                tx.status === 'completed'
                                  ? 'text-[var(--ob-success)]'
                                  : 'text-[var(--ob-text-subtle)]'
                              }
                            >
                              {tx.status}
                            </span>
                            <span className="font-mono text-[var(--ob-text-strong)]">
                              {tx.amountUsd}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
                  Billing is unavailable offline. Reconnect to check your plan.
                </p>
              )}
            </section>
          )}

          {activeTab === 'developers' && (
            <>
              {user && (
                <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                  <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Developer</h2>
                  <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
                    Personal tokens let scripts, MCP clients, and agents talk to your workspace through
                    the API. Each token is shown once, so copy it before you close this page.{" "}
                    <Link to="/docs" className="font-medium text-[var(--ob-primary)] hover:underline">
                      Read the API guide
                    </Link>
                    .
                  </p>
                  <DeveloperTokens initialTokens={tokens} />
                </section>
              )}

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
            </>
          )}

          {activeTab === 'data' && (
            <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
              <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Data</h2>
              <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
                Export everything as JSON, or bring a previous export back in. Vault and TOTP entries
                stay encrypted; unlock them with your master password after importing.
              </p>
              <DataTransfer signedIn={Boolean(user)} />
            </section>
          )}
        </div>
      </div>
    </>
  )
}

function formatRunAt(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function ScheduledReminders({ jobs }: { jobs: UpcomingJob[] }) {
  const router = useRouter()
  const [busyId, setBusyId] = useState<string | null>(null)

  async function cancel(jobId: string) {
    setBusyId(jobId)
    try {
      await cancelMyScheduledJob({ data: { id: jobId } })
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  if (jobs.length === 0) {
    return (
      <p className="mt-3 text-xs text-[var(--ob-text-subtle)]">
        Nothing scheduled. Add a deadline or a start time and a reminder appears here.
      </p>
    )
  }

  return (
    <ul className="mt-3 divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]">
      {jobs.map((job) => (
        <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm text-[var(--ob-text-strong)]">{job.title}</p>
            <p className="text-xs text-[var(--ob-text-subtle)]">
              {formatRunAt(job.nextRunAt)}
              {job.status === 'running' ? ' · Running now' : ''}
              {job.repeats ? ' · Repeats' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => cancel(job.id)}
            disabled={busyId === job.id}
            className="shrink-0 rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
            aria-label={`Cancel ${job.title}`}
          >
            <Trash2 size={14} />
          </button>
        </li>
      ))}
    </ul>
  )
}

const TOKEN_SCOPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'notes:read', label: 'Read ideas' },
  { value: 'notes:write', label: 'Write ideas' },
  { value: 'goals:read', label: 'Read goals' },
  { value: 'goals:write', label: 'Write goals' },
  { value: 'events:read', label: 'Read events' },
  { value: 'events:write', label: 'Write events' },
  { value: 'forms:read', label: 'Read forms' },
  { value: 'workspaces:read', label: 'Read workspaces' },
  { value: 'tags:read', label: 'Read tags' },
  { value: 'objects:read', label: 'Search everything' },
  { value: 'agents:read', label: 'Read agent sessions' },
  { value: 'agents:write', label: 'Write agent sessions' },
  { value: 'profile:read', label: 'Read profile' },
]

const DEFAULT_SCOPES = [
  'profile:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'events:read',
  'events:write',
  'workspaces:read',
  'tags:read',
  'objects:read',
]

function DeveloperTokens({ initialTokens }: { initialTokens: TokenView[] }) {
  const router = useRouter()
  const [tokens, setTokens] = useState(initialTokens)
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<string[]>(DEFAULT_SCOPES)
  const [expiry, setExpiry] = useState('0')
  const [created, setCreated] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleScope = (scope: string) => {
    setScopes((current) =>
      current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope],
    )
  }

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await createToken({
        data: { name, scopes, expiresInDays: Number(expiry) },
      })
      setCreated(result.token)
      setName('')
      setScopes(DEFAULT_SCOPES)
      setExpiry('0')
      setTokens(await listTokens())
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the token')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      await revokeToken({ data: { id } })
      setTokens(await listTokens())
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke the token')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created)
      setCopied(true)
    } catch {
      // clipboard may be unavailable
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      {tokens.length > 0 && (
        <ul className="flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)]">
          {tokens.map((token) => (
            <li key={token.id} className="flex items-center gap-3 px-3.5 py-2.5">
              <KeyRound size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--ob-text-strong)]">
                  {token.name}
                  <span className="ml-2 font-mono text-[11px] text-[var(--ob-text-subtle)]">
                    {token.prefix}…
                  </span>
                </p>
                <p className="text-[11px] text-[var(--ob-text-subtle)]">
                  {token.scopes.length} permissions
                  {token.lastUsedAt ? ' · used recently' : ' · never used'}
                  {token.status === 'revoked' ? ' · revoked' : ''}
                </p>
              </div>
              {token.status === 'active' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revoke(token.id)}
                  className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {created && (
        <div className="rounded-xl border border-[var(--ob-primary)]/40 bg-[var(--ob-chip)] p-3">
          <p className="text-xs font-medium text-[var(--ob-text-strong)]">
            Copy this token now. It will not be shown again.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)]">
              {created}
            </code>
            <button
              type="button"
              onClick={() => void copy()}
              className="shrink-0 rounded-lg bg-[var(--ob-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)]"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCreated(null)}
            className="mt-2 text-[11px] font-medium text-[var(--ob-text-muted)] hover:underline"
          >
            I saved it
          </button>
        </div>
      )}

      <form onSubmit={(event) => void create(event)} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Token name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Claude Code on my laptop"
              maxLength={128}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Expires</span>
            <select
              value={expiry}
              onChange={(event) => setExpiry(event.target.value)}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            >
              <option value="0">Never</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="365">1 year</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TOKEN_SCOPE_OPTIONS.map((option) => {
            const active = scopes.includes(option.value)
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => toggleScope(option.value)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                    : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
                }`}
              >
                {option.label}
              </button>
            )
          })}
        </div>
        {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={busy || !name.trim() || scopes.length === 0}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Working…' : 'Create token'}
          </button>
        </div>
      </form>
    </div>
  )
}

function ProfileForm({ user, profile }: { user: SessionUser; profile: ProfileDetails | null }) {
  const router = useRouter()
  const [name, setName] = useState(user.name)
  const [username, setUsername] = useState(user.username ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [website, setWebsite] = useState(profile?.website ?? '')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const accountChanged = name.trim() !== user.name || username.trim() !== (user.username ?? '')
  const detailsChanged =
    bio.trim() !== (profile?.bio ?? '') || website.trim() !== (profile?.website ?? '')
  const dirty = accountChanged || detailsChanged

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      if (accountChanged) {
        const payload: { name?: string; username?: string } = {}
        if (name.trim() && name.trim() !== user.name) payload.name = name.trim()
        const nextUsername = username.trim()
        if (nextUsername && nextUsername !== (user.username ?? '')) payload.username = nextUsername
        const result = await authClient.updateUser(payload)
        if (result.error) {
          setError(result.error.message || 'Could not update your profile')
          return
        }
      }
      if (detailsChanged) {
        await updateProfileDetails({ data: { bio: bio.trim(), website: website.trim() } })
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

      <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
        Bio
        <textarea
          value={bio}
          onChange={(event) => {
            setBio(event.target.value)
            setSaved(false)
          }}
          placeholder="A short line shown on your public profile"
          maxLength={500}
          rows={3}
          className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
        Website
        <input
          value={website}
          onChange={(event) => {
            setWebsite(event.target.value)
            setSaved(false)
          }}
          placeholder="https://example.com"
          maxLength={300}
          inputMode="url"
          className={inputClass}
        />
      </label>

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
        {user.username && (
          <a
            href={`/u/${encodeURIComponent(user.username)}`}
            className="ml-auto text-xs font-medium text-[var(--ob-primary)] hover:underline"
          >
            View public profile
          </a>
        )}
      </div>
    </form>
  )
}


function WorkspaceManagement({
  id,
  name,
  description,
  role,
}: {
  id: string
  name: string
  description: string
  role: 'owner' | 'member'
}) {
  const router = useRouter()
  const { setActive } = useWorkspace()
  const [nameInput, setNameInput] = useState(name)
  const [descriptionInput, setDescriptionInput] = useState(description)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setNameInput(name)
    setDescriptionInput(description)
  }, [id, name, description])

  const dirty = nameInput.trim() !== name || descriptionInput.trim() !== description

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await updateWorkspace({ data: { id, name: nameInput, description: descriptionInput } })
      setNotice('Workspace updated.')
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the workspace')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteWorkspace({ data: { id } })
      setActive(null)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the workspace')
      setBusy(false)
    } finally {
      setConfirming(null)
    }
  }

  const leave = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await leaveWorkspace({ data: { id } })
      setActive(null)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not leave the workspace')
      setBusy(false)
    } finally {
      setConfirming(null)
    }
  }

  return (
    <div className="mt-4 border-t border-[var(--ob-border)] pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
        Workspace details
      </h3>
      {role === 'owner' ? (
        <form onSubmit={save} className="mt-2 flex flex-col gap-2">
          <input
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            placeholder="Workspace name"
            maxLength={120}
            className="h-9 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
          />
          <input
            value={descriptionInput}
            onChange={(event) => setDescriptionInput(event.target.value)}
            placeholder="What is this workspace for?"
            maxLength={500}
            className="h-9 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy || !dirty}
              className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            {confirming === 'delete' ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                  className="rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] disabled:opacity-40"
                >
                  Yes, delete permanently
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(null)}
                  className="rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming('delete')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]"
              >
                <Trash2 size={13} />
                Delete workspace
              </button>
            )}
          </div>
          {confirming === 'delete' && (
            <p className="text-xs text-[var(--ob-danger)]">
              This removes the workspace, its members, and its links to shared items. Items themselves
              are not deleted.
            </p>
          )}
        </form>
      ) : confirming === 'leave' ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void leave()}
            className="rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] disabled:opacity-40"
          >
            Yes, leave this workspace
          </button>
          <button
            type="button"
            onClick={() => setConfirming(null)}
            className="rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming('leave')}
          className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]"
        >
          <LogOut size={13} />
          Leave workspace
        </button>
      )}
      {notice && <p className="mt-2 text-xs text-[var(--ob-text-muted)]">{notice}</p>}
      {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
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
  const [inviteCode, setInviteCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!canManage) return
    let cancelled = false
    getWorkspaceInvite({ data: { workspaceId } })
      .then((invite) => {
        if (!cancelled) setInviteCode(invite.code)
      })
      .catch(() => {
        if (!cancelled) setInviteCode(null)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, canManage])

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

  const copyInvite = async () => {
    if (!inviteCode) return
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/join/${inviteCode}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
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

      {canManage && inviteCode && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
              Invite link
            </p>
            <p className="truncate text-xs text-[var(--ob-text-muted)]">/join/{inviteCode}</p>
          </div>
          <button
            type="button"
            onClick={() => void copyInvite()}
            className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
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
    if (busy) return
    setBusy('export')
    setError(null)
    try {
      if (!signedIn) {
        const [ideas, goals, events, forms, flows, cachedIdeas, cachedGoals, cachedEvents, cachedForms, cachedFlows] =
          await Promise.all([
            listLocalIdeas(),
            listLocalGoals(),
            listLocalEvents(),
            listLocalForms(),
            listLocalFlows(),
            readCache<Idea>('ideas'),
            readCache<Goal>('goals'),
            readCache<EventItem>('events'),
            readCache<Form>('forms'),
            readCache<Flow>('flows'),
          ])
        const payload = {
          format: 'kylrix-device-export',
          exportedAt: new Date().toISOString(),
          deviceOnly: true,
          pendingChanges: { ideas, goals, events, forms, flows },
          savedCopies: {
            ideas: cachedIdeas,
            goals: cachedGoals,
            events: cachedEvents,
            forms: cachedForms,
            flows: cachedFlows,
          },
        }
        downloadJson(payload, `kylrix-device-export-${payload.exportedAt.slice(0, 10)}.json`)
        return
      }
      const payload = await exportAccountData()
      downloadJson(payload, `kylrix-export-${payload.exportedAt.slice(0, 10)}.json`)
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
          disabled={busy !== null}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
        >
          <Download size={15} />
          {busy === 'export' ? 'Exporting…' : signedIn ? 'Export' : 'Export this device'}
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
          <span className="text-xs text-[var(--ob-text-subtle)]">
            Export downloads everything saved on this device. Sign in to import or sync across
            devices.
          </span>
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

const SIGN_IN_PROVIDERS: { key: 'google' | 'github'; name: string }[] = [
  { key: 'google', name: 'Google' },
  { key: 'github', name: 'GitHub' },
]

function ProviderMark({ name }: { name: string }) {
  if (name === 'Google') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden>
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
      </svg>
    )
  }
  if (name === 'GitHub') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path
          fillRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
          clipRule="evenodd"
        />
      </svg>
    )
  }
  return <AppWindow size={16} />
}

function ConnectedAccounts({
  identities,
  apps,
}: {
  identities: LinkedIdentity[]
  apps: AuthorizedApp[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const identityFor = (provider: string) =>
    identities.find((identity) => identity.provider.toLowerCase() === provider)

  const connect = async (provider: 'google' | 'github') => {
    if (busy) return
    setBusy(provider)
    setError(null)
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}/settings`,
      })
      if (result.error) throw new Error(result.error.message || 'Could not connect this account')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not connect this account')
      setBusy(null)
    }
  }

  const disconnect = async (id: string) => {
    if (busy) return
    setBusy(id)
    setError(null)
    try {
      await unlinkIdentity({ data: { id } })
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not disconnect this account')
    } finally {
      setBusy(null)
    }
  }

  const revoke = async (consentId: string) => {
    if (busy) return
    setBusy(consentId)
    setError(null)
    try {
      await revokeAuthorizedApp({ data: { consentId } })
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke this app')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-4 space-y-5">
      {error && (
        <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
          Sign-in methods
        </h3>
        <div className="mt-2 space-y-2">
          {SIGN_IN_PROVIDERS.map((provider) => {
            const linked = identityFor(provider.key)
            const isBusy = busy === provider.key || busy === linked?.id
            return (
              <div
                key={provider.key}
                className="flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                  <ProviderMark name={provider.name} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-strong)]">
                    {provider.name}
                    {linked && <span className="h-2 w-2 rounded-full bg-[var(--ob-success)]" />}
                  </p>
                  <p className="truncate text-xs text-[var(--ob-text-subtle)]">
                    {linked ? `Connected · ${linked.accountId}` : 'Not connected'}
                  </p>
                </div>
                {linked ? (
                  <button
                    type="button"
                    disabled={Boolean(isBusy)}
                    onClick={() => void disconnect(linked.id)}
                    className="rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                  >
                    {isBusy ? '…' : 'Disconnect'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(isBusy)}
                    onClick={() => void connect(provider.key)}
                    className="rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {isBusy ? '…' : 'Connect'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
          Authorized apps
        </h3>
        {apps.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--ob-text-subtle)]">
            Apps you approve with Sign in with Kylrix will appear here.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {apps.map((app) => (
              <div
                key={app.consentId}
                className="flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                  {app.icon ? (
                    <img src={app.icon} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <AppWindow size={16} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ob-text-strong)]">
                    {app.name}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[var(--ob-text-subtle)]">
                    {app.clientId}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy === app.consentId}
                  onClick={() => void revoke(app.consentId)}
                  className="rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                >
                  {busy === app.consentId ? '…' : 'Revoke'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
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

  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null)

  const addPasskey = async () => {
    setError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(true)
    try {
      const result = await authClient.passkey.addPasskey({ name: 'This device' })
      if (result.error) {
        setError(result.error.message || 'Could not add a passkey to this device')
        return
      }
      setPasskeyNotice('Passkey added. Next time, continue with a passkey.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add a passkey')
    } finally {
      setPasskeyBusy(false)
    }
  }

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
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
          <Fingerprint size={12} />
          Passkeys
        </h3>
        <p className="text-xs text-[var(--ob-text-muted)]">
          Sign in with your face, fingerprint, or device PIN. No password to remember.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void addPasskey()}
            disabled={passkeyBusy}
            className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
          >
            {passkeyBusy ? 'Waiting for your device…' : 'Add a passkey'}
          </button>
          {passkeyNotice && (
            <span className="text-xs text-[var(--ob-success)]">{passkeyNotice}</span>
          )}
        </div>
      </div>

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
                    onClick={() => void revoke(session.token)}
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

function TelegramConnectionCard() {
  const [status, setStatus] = useState<TelegramStatus | null>(null)
  const [deepLink, setDeepLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void getTelegramStatus()
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await initializeTelegramConnection()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDeepLink(result.deepLink)
      setStatus((current) =>
        current
          ? { ...current, isVerified: result.isVerified, tgUsername: result.tgUsername }
          : current,
      )
    } catch {
      setError('Could not start Telegram pairing. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await disconnectTelegram()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDeepLink(null)
      setStatus((current) =>
        current
          ? { ...current, isVerified: false, tgUsername: null, pairCode: null }
          : current,
      )
    } catch {
      setError('Could not disconnect Telegram. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0088cc]/10 text-[#0088cc]">
          <Send size={15} />
        </span>
        <div>
          <p className="text-sm font-medium text-[var(--ob-text-strong)]">Telegram</p>
          <p className="text-xs text-[var(--ob-text-muted)]">
            {status?.isVerified
              ? `Connected${status.tgUsername ? ` as @${status.tgUsername}` : ''}.`
              : status && !status.configured
                ? 'This deployment has not enabled the Telegram bot yet.'
                : 'Pair once, then chat with your workspace.'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {status?.isVerified ? (
          <button
            type="button"
            onClick={() => void disconnect()}
            disabled={busy}
            className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-60"
          >
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy || !status?.configured}
            className="rounded-lg bg-[#0088cc] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5] disabled:opacity-60"
          >
            {busy ? 'Starting…' : 'Connect'}
          </button>
        )}
      </div>
      {deepLink && !status?.isVerified && (
        <a
          href={deepLink}
          target="_blank"
          rel="noreferrer"
          className="w-full text-xs font-medium text-[#0088cc] hover:underline"
        >
          Open the bot and send the pairing command — this link expires in 3 minutes.
        </a>
      )}
      {error && <p className="w-full text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}
