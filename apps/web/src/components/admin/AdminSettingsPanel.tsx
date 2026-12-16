import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Ban,
  BarChart3,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  Trash2,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  createAdminCoupon,
  deleteAdminCoupon,
  getAdminStats,
  getSealKeyStatus,
  listAdminCoupons,
  listAdminUsers,
  revokeAdminCoupon,
  sendAdminEmails,
} from '../../server/admin'
import { AuditLogPanel } from '../settings/AuditLogPanel'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../settings/SidebarChoiceField'
import type { ChoiceOption } from '../settings/SidebarChoiceField'
import type {
  AdminCouponRow,
  AdminStats,
  AdminUserRow,
  SealKeyStatus,
} from '../../server/admin'

type AdminSubTab = 'dashboard' | 'users' | 'email' | 'coupons' | 'audit' | 'seal'

const ADMIN_SUBTABS: Array<{ key: AdminSubTab; label: string; icon: LucideIcon }> = [
  { key: 'dashboard', label: 'System Dashboard', icon: BarChart3 },
  { key: 'users', label: 'User Directory', icon: Users },
  { key: 'email', label: 'Email Orchestrator', icon: Mail },
  { key: 'coupons', label: 'Coupons Registry', icon: Ticket },
  { key: 'audit', label: 'Audit Log', icon: Activity },
  { key: 'seal', label: 'Seal Keys', icon: KeyRound },
]

const EMAIL_TEMPLATES = [
  { id: 'welcome', label: 'Welcome' },
  { id: 'ecosystem-update', label: 'Ecosystem Update' },
  { id: 'security-alert', label: 'Security Alert' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'subscription-update', label: 'Subscription Update' },
  { id: 'gift-coupon', label: 'Gift Coupon' },
]

const COUPON_PLAN_OPTIONS: ChoiceOption[] = [
  { value: 'PRO_MONTH', label: 'Pro monthly', description: 'Monthly Pro subscription.' },
  { value: 'PRO_YEAR', label: 'Pro yearly', description: 'Yearly Pro subscription.' },
  { value: 'LIFETIME', label: 'Lifetime', description: 'Lifetime access, no renewal.' },
]

const CARD_CLASS =
  'rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-panel)] p-4 shadow-xl sm:p-5'
const INPUT_CLASS =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]'
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50'
const BTN_GHOST =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2 text-xs font-bold text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50'

function formatDate(value: string): string {
  if (!value) return '—'
  const parsed = new Date(
    /^\d+$/.test(value) ? Number(value) * (Number(value) > 1e11 ? 1 : 1000) : value,
  )
  if (!Number.isFinite(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function errorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof Error && caught.message) {
    if (caught.message.includes('Forbidden')) return 'Admin access required.'
    if (caught.message.includes('Unauthorized')) return 'Sign in as an admin to continue.'
    return caught.message
  }
  return fallback
}

export function AdminSettingsPanel() {
  const openChoice = useSidebarChoice()
  const [subTab, setSubTab] = useState<AdminSubTab>('dashboard')
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [loadingStats, setLoadingStats] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const activeSubTab = ADMIN_SUBTABS.find((entry) => entry.key === subTab) ?? ADMIN_SUBTABS[0]
  const ActiveSubTabIcon = activeSubTab.icon

  const refreshStats = async () => {
    setLoadingStats(true)
    setError(null)
    try {
      setStats(await getAdminStats())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load system stats.'))
    } finally {
      setLoadingStats(false)
    }
  }

  useEffect(() => {
    void refreshStats()
  }, [])

  return (
    <div className="flex flex-col gap-5 pb-12">
      <div className="rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-panel)] p-4 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
              <ShieldAlert size={17} />
            </span>
            <div>
              <h2 className="m-0 text-base font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Admin Console
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[var(--ob-text-muted)]">
                Operator tools for the Kylrix deployment. Visible only to admins.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshStats()}
            disabled={loadingStats}
            className={BTN_GHOST}
          >
            {loadingStats ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RefreshCw size={13} />
            )}
            Refresh
          </button>
        </div>
        <button
          type="button"
          onClick={() =>
            openChoice({
              title: 'Admin sections',
              subtitle: 'Jump to an operator area',
              options: ADMIN_SUBTABS.map((entry) => {
                const Icon = entry.icon
                return {
                  value: entry.key,
                  label: entry.label,
                  icon: <Icon size={15} />,
                }
              }),
              value: subTab,
              accent: '#6366F1',
              onSelect: (value) => setSubTab(value as AdminSubTab),
            })
          }
          className="mt-4 flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--ob-border-strong)] lg:hidden"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <ActiveSubTabIcon size={15} className="shrink-0 text-[var(--ob-primary)]" />
            <span className="min-w-0">
              <span className="block font-mono text-[9px] font-bold tracking-widest text-[var(--ob-text-subtle)] uppercase">
                Admin section
              </span>
              <span className="block truncate text-xs font-black text-[var(--ob-text-strong)]">
                {activeSubTab.label}
              </span>
            </span>
          </span>
          <span className="text-[10px] font-bold text-[var(--ob-text-subtle)]">Change</span>
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[224px_minmax(0,1fr)]">
        <aside className="sticky top-[104px] hidden self-start lg:block">
          <div className="flex flex-col gap-1 rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-panel)] p-2.5 shadow-xl">
            <span className="px-2.5 pt-1 pb-2 font-mono text-[9px] font-bold tracking-widest text-[var(--ob-text-subtle)] uppercase">
              Admin Console
            </span>
            {ADMIN_SUBTABS.map(({ key, label, icon: Icon }) => {
              const active = subTab === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSubTab(key)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition-colors ${
                    active
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-transparent text-[var(--ob-text-muted)] hover:border-[var(--ob-border)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      size={14}
                      className={`shrink-0 ${active ? 'text-[var(--ob-primary)]' : 'text-[var(--ob-text-subtle)]'}`}
                    />
                    <span className="truncate">{label}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-5">
          {subTab === 'dashboard' && <AdminDashboard stats={stats} loading={loadingStats} />}
          {subTab === 'users' && <AdminUsers />}
          {subTab === 'email' && <AdminEmailOrchestrator />}
          {subTab === 'coupons' && <AdminCoupons />}
          {subTab === 'audit' && <AuditLogPanel mode="admin" />}
          {subTab === 'seal' && <AdminSealKeys />}
        </div>
      </div>
    </div>
  )
}

function AdminDashboard({ stats, loading }: { stats: AdminStats | null; loading: boolean }) {
  if (!stats) {
    return (
      <div className={CARD_CLASS}>
        <p className="text-sm text-[var(--ob-text-muted)]">
          {loading ? 'Loading system overview…' : 'No metrics available.'}
        </p>
      </div>
    )
  }

  const cards: Array<{ label: string; value: number | string; hint?: string }> = [
    { label: 'Total users', value: stats.totalUsers, hint: `${stats.newUsers7d} new this week` },
    { label: 'New users (30d)', value: stats.newUsers30d },
    { label: 'Active sessions', value: stats.activeSessions },
    { label: 'Paid users', value: stats.paidUsers, hint: `${stats.proUsers} Pro · ${stats.teamsUsers} Teams/Org` },
    { label: 'Workspaces', value: stats.workspaces, hint: `${stats.workspaceObjects} linked objects` },
    { label: 'Ideas', value: stats.notes },
    { label: 'Goals', value: stats.goals },
    { label: 'Events', value: stats.events },
    { label: 'Forms', value: stats.forms },
    { label: 'Vault items', value: stats.vaultItems },
    { label: 'API requests today', value: stats.apiRequestsToday },
    { label: 'Audit events (24h)', value: stats.auditEvents24h },
  ]

  const maxUsers = Math.max(1, ...stats.analytics.map((day) => day.users))

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className={CARD_CLASS}>
            <p className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              {card.label}
            </p>
            <p className="mt-1 text-2xl font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              {card.value}
            </p>
            {card.hint && (
              <p className="mt-0.5 text-[10px] font-medium text-[var(--ob-text-muted)]">
                {card.hint}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className={CARD_CLASS}>
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">
            Signups · last 7 days
          </h3>
          <div className="mt-4 flex h-36 items-end gap-2">
            {stats.analytics.map((day, index) => (
              <div key={`${day.name}-${index}`} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="flex h-28 w-full items-end justify-center">
                  <div
                    className="w-full max-w-8 rounded-t-md bg-[var(--ob-primary)]/80"
                    style={{ height: `${Math.max(4, (day.users / maxUsers) * 100)}%` }}
                    title={`${day.users} signups`}
                  />
                </div>
                <span className="text-[10px] font-semibold text-[var(--ob-text-subtle)]">
                  {day.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className={CARD_CLASS}>
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">Recent signups</h3>
          <ul className="mt-3 divide-y divide-[var(--ob-border)]">
            {stats.recentUsers.length === 0 && (
              <li className="py-2 text-xs text-[var(--ob-text-subtle)]">No recent users.</li>
            )}
            {stats.recentUsers.map((entry, index) => (
              <li key={`${entry.email}-${index}`} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[var(--ob-text-strong)]">
                    {entry.name}
                  </p>
                  <p className="truncate text-[11px] text-[var(--ob-text-muted)]">{entry.email}</p>
                </div>
                <span className="shrink-0 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                  {formatDate(entry.date)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function AdminUsers() {
  const [search, setSearch] = useState('')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [rawTotal, setRawTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const load = async (nextSearch = search, nextVerified = verifiedOnly) => {
    setLoading(true)
    setError(null)
    try {
      const result = await listAdminUsers({
        data: { search: nextSearch, verifiedOnly: nextVerified, limit: 100 },
      })
      setUsers(result.users)
      setRawTotal(result.rawTotal)
      setHasMore(result.hasMore)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load users.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load('', false)
  }, [])

  const selectedIds = useMemo(
    () => Object.keys(selected).filter((id) => selected[id]),
    [selected],
  )

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(null), 1400)
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-52 flex-1 flex-col gap-1">
          <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">Search users</span>
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ob-text-subtle)]"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void load()
              }}
              placeholder="Name, email, username, or ID"
              className={`${INPUT_CLASS} w-full pl-8`}
            />
          </div>
        </label>
        <div className="flex items-center gap-2 pb-2 text-xs font-semibold text-[var(--ob-text-muted)]">
          <SettingsSwitch
            checked={verifiedOnly}
            label="Verified only"
            onChange={(next) => {
              setVerifiedOnly(next)
              void load(search, next)
            }}
          />
          <span>Verified only</span>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className={BTN_PRIMARY}>
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
          Search
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ob-text-muted)]">
        <span>
          Showing {users.length} of {rawTotal} users
          {hasMore ? ' (refine search to narrow)' : ''}
          {selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ''}
        </span>
      </div>

      <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead className="bg-[var(--ob-surface)] text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
            <tr>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Verified</th>
              <th className="px-3 py-2">Joined</th>
              <th className="px-3 py-2">ID</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ob-border)]">
            {users.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                  {loading ? 'Loading users…' : 'No users found.'}
                </td>
              </tr>
            )}
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-[var(--ob-hover)]">
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <SettingsSwitch
                      checked={Boolean(selected[user.id])}
                      label={`Select ${user.email}`}
                      onChange={(next) =>
                        setSelected((current) => ({
                          ...current,
                          [user.id]: next,
                        }))
                      }
                    />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[var(--ob-text-strong)]">
                        {user.name}
                        {user.username ? (
                          <span className="ml-1.5 font-mono text-[10px] font-medium text-[var(--ob-text-subtle)]">
                            @{user.username}
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-[11px] text-[var(--ob-text-muted)]">
                        {user.email}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      user.role === 'admin'
                        ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]'
                        : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                    }`}
                  >
                    {user.role}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">
                  {user.emailVerification ? 'Yes' : 'No'}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-[var(--ob-text-muted)]">
                  {user.joinDate}
                </td>
                <td className="px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => void copyId(user.id)}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
                    title={user.id}
                  >
                    {copiedId === user.id ? <Check size={11} /> : <Copy size={11} />}
                    {user.id.slice(0, 8)}…
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AdminEmailOrchestrator() {
  const openChoice = useSidebarChoice()
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [recipientIds, setRecipientIds] = useState<Record<string, boolean>>({})
  const [templateId, setTemplateId] = useState('welcome')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [searching, setSearching] = useState(false)
  const [sending, setSending] = useState(false)
  const [results, setResults] = useState<Array<{ email: string; status: string }>>([])
  const [error, setError] = useState<string | null>(null)

  const searchUsers = async () => {
    setSearching(true)
    setError(null)
    try {
      const result = await listAdminUsers({
        data: { search, verifiedOnly: true, limit: 50 },
      })
      setUsers(result.users)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load recipients.'))
    } finally {
      setSearching(false)
    }
  }

  useEffect(() => {
    void searchUsers()
  }, [])

  const selectedIds = useMemo(
    () => Object.keys(recipientIds).filter((id) => recipientIds[id]),
    [recipientIds],
  )

  const send = async () => {
    if (selectedIds.length === 0 || sending) return
    setSending(true)
    setError(null)
    setResults([])
    try {
      const result = await sendAdminEmails({
        data: {
          recipientIds: selectedIds,
          templateId,
          subject: subject.trim() || undefined,
          html: body.trim() || undefined,
        },
      })
      setResults(result.results)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not send emails.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className={CARD_CLASS}>
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">Recipients</h3>
        <p className="mt-1 text-[11px] font-medium text-[var(--ob-text-muted)]">
          Only verified email addresses can receive admin mail.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void searchUsers()
            }}
            placeholder="Search verified users"
            className={`${INPUT_CLASS} min-w-52 flex-1`}
          />
          <button type="button" onClick={() => void searchUsers()} disabled={searching} className={BTN_GHOST}>
            {searching ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            Find
          </button>
        </div>
        <div className="mt-3 max-h-52 overflow-y-auto rounded-xl border border-[var(--ob-border)]">
          {users.length === 0 ? (
            <p className="px-3 py-4 text-xs text-[var(--ob-text-subtle)]">No verified users found.</p>
          ) : (
            <ul className="divide-y divide-[var(--ob-border)]">
              {users.map((user) => (
                <li key={user.id}>
                  <div className="flex items-center gap-2.5 px-3 py-2 hover:bg-[var(--ob-hover)]">
                    <SettingsSwitch
                      checked={Boolean(recipientIds[user.id])}
                      label={`Send to ${user.email}`}
                      onChange={(next) =>
                        setRecipientIds((current) => ({
                          ...current,
                          [user.id]: next,
                        }))
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-[var(--ob-text-strong)]">
                        {user.name}
                      </span>
                      <span className="block truncate text-[11px] text-[var(--ob-text-muted)]">
                        {user.email}
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={CARD_CLASS}>
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">Compose</h3>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">Template</span>
            <SidebarChoiceButton
              value={EMAIL_TEMPLATES.find((template) => template.id === templateId)?.label ?? 'Welcome'}
              onClick={() =>
                openChoice({
                  title: 'Email template',
                  subtitle: 'Choose the email content to send',
                  options: EMAIL_TEMPLATES.map((template) => ({
                    value: template.id,
                    label: template.label,
                  })),
                  value: templateId,
                  accent: '#6366F1',
                  onSelect: setTemplateId,
                })
              }
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">
              Subject override
            </span>
            <input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Optional — defaults to the template subject"
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">
              Message body override
            </span>
            <textarea
              rows={4}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Optional — defaults to the template copy"
              className={`${INPUT_CLASS} resize-y`}
            />
          </label>
          {error && (
            <p className="rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || selectedIds.length === 0}
              className={BTN_PRIMARY}
            >
              {sending ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />}
              Send to {selectedIds.length} recipient{selectedIds.length === 1 ? '' : 's'}
            </button>
            {results.length > 0 && (
              <span className="text-[11px] font-semibold text-[var(--ob-success)]">
                Processed {results.length} email{results.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {results.length > 0 && (
            <ul className="divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)]">
              {results.map((entry) => (
                <li
                  key={entry.email}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-[11px]"
                >
                  <span className="truncate text-[var(--ob-text-muted)]">{entry.email}</span>
                  <span
                    className={
                      entry.status === 'sent'
                        ? 'font-bold text-[var(--ob-success)]'
                        : 'font-bold text-[var(--ob-danger)]'
                    }
                  >
                    {entry.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

function AdminCoupons() {
  const openChoice = useSidebarChoice()
  const [coupons, setCoupons] = useState<AdminCouponRow[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [discount, setDiscount] = useState('100')
  const [planId, setPlanId] = useState('PRO_MONTH')
  const [months, setMonths] = useState('1')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [limit, setLimit] = useState('1')
  const [creating, setCreating] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const loadCoupons = async () => {
    setLoading(true)
    setError(null)
    try {
      setCoupons(await listAdminCoupons())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load coupons.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadCoupons()
  }, [])

  const create = async () => {
    if (creating) return
    setCreating(true)
    setError(null)
    try {
      await createAdminCoupon({
        data: {
          discountPercent: Number(discount) || 100,
          planId,
          months: Number(months) || 1,
          title: title.trim() || undefined,
          note: note.trim() || undefined,
          redemptionLimit: Number(limit) || 1,
        },
      })
      setTitle('')
      setNote('')
      await loadCoupons()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not create coupon.'))
    } finally {
      setCreating(false)
    }
  }

  const revoke = async (id: string) => {
    setBusyId(id)
    setError(null)
    try {
      await revokeAdminCoupon({ data: { couponId: id } })
      await loadCoupons()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not revoke coupon.'))
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id: string) => {
    setBusyId(id)
    setError(null)
    try {
      await deleteAdminCoupon({ data: { couponId: id } })
      await loadCoupons()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not delete coupon.'))
    } finally {
      setBusyId(null)
    }
  }

  const copyCode = async (coupon: AdminCouponRow) => {
    try {
      await navigator.clipboard.writeText(coupon.id)
      setCopiedId(coupon.id)
      window.setTimeout(() => setCopiedId(null), 1400)
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className={CARD_CLASS}>
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">Create coupon</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">
              Discount %
            </span>
            <input
              type="number"
              min={0}
              max={100}
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">Plan</span>
            <SidebarChoiceButton
              value={COUPON_PLAN_OPTIONS.find((option) => option.value === planId)?.label ?? 'Pro monthly'}
              onClick={() =>
                openChoice({
                  title: 'Coupon plan',
                  subtitle: 'Choose which plan this coupon applies to',
                  options: COUPON_PLAN_OPTIONS,
                  value: planId,
                  accent: '#6366F1',
                  onSelect: setPlanId,
                })
              }
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">Months</span>
            <input
              type="number"
              min={1}
              value={months}
              onChange={(event) => setMonths(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">Title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Optional label"
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">
              Redemption limit
            </span>
            <input
              type="number"
              min={1}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">Note</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Internal note"
              className={INPUT_CLASS}
            />
          </label>
        </div>
        <div className="mt-3">
          <button type="button" onClick={() => void create()} disabled={creating} className={BTN_PRIMARY}>
            {creating ? <Loader2 size={13} className="animate-spin" /> : <Ticket size={13} />}
            Create coupon
          </button>
        </div>
      </div>

      <div className={CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">
            Coupons ({coupons.length})
          </h3>
          <button type="button" onClick={() => void loadCoupons()} disabled={loading} className={BTN_GHOST}>
            {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Reload
          </button>
        </div>
        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
            {error}
          </p>
        )}
        <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead className="bg-[var(--ob-surface)] text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Discount</th>
                <th className="px-3 py-2">Usage</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Created</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ob-border)]">
              {coupons.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                    {loading ? 'Loading coupons…' : 'No coupons yet.'}
                  </td>
                </tr>
              )}
              {coupons.map((coupon) => (
                <tr key={coupon.id} className="hover:bg-[var(--ob-hover)]">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => void copyCode(coupon)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ob-text-strong)] hover:text-[var(--ob-primary)]"
                      title={coupon.id}
                    >
                      {copiedId === coupon.id ? <Check size={11} /> : <Copy size={11} />}
                      {coupon.id.slice(0, 12)}…
                    </button>
                    {(coupon.title || coupon.note) && (
                      <p className="mt-0.5 max-w-48 truncate text-[10px] text-[var(--ob-text-subtle)]">
                        {coupon.title || coupon.note}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-bold text-[var(--ob-text-strong)]">
                    {coupon.discountPercent}%
                  </td>
                  <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">
                    {coupon.redemptionCount} / {coupon.redemptionLimit}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        coupon.status === 'active'
                          ? 'border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-[var(--ob-success)]'
                          : 'border-[var(--ob-border)] text-[var(--ob-text-subtle)]'
                      }`}
                    >
                      {coupon.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[var(--ob-text-muted)]">
                    {formatDate(coupon.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {coupon.status === 'active' && (
                        <button
                          type="button"
                          disabled={busyId === coupon.id}
                          onClick={() => void revoke(coupon.id)}
                          className="rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                          title="Revoke coupon"
                        >
                          <Ban size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === coupon.id}
                        onClick={() => void remove(coupon.id)}
                        className="rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                        title="Delete coupon"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function AdminSealKeys() {
  const [status, setStatus] = useState<SealKeyStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      setStatus(await getSealKeyStatus())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load seal key status.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <div className={CARD_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)]">Seal key status</h3>
        <button type="button" onClick={() => void load()} disabled={loading} className={BTN_GHOST}>
          {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          Refresh
        </button>
      </div>
      <p className="mt-1 text-[11px] font-medium text-[var(--ob-text-muted)]">
        Status of the deployment seal root and per-user key envelopes. Rotation tooling is managed
        separately by the operator environment.
      </p>
      {error && (
        <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
          {error}
        </p>
      )}
      {status ? (
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
            <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              Active root version
            </dt>
            <dd className="mt-1 font-mono text-lg font-black text-[var(--ob-text-strong)]">
              {status.version ?? 'Not initialized'}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
            <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              Status
            </dt>
            <dd className="mt-1 text-sm font-bold text-[var(--ob-text-strong)]">
              {status.status ?? '—'}
              {status.origin ? ` · ${status.origin}` : ''}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
            <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              Last rotated
            </dt>
            <dd className="mt-1 text-sm font-bold text-[var(--ob-text-strong)]">
              {status.rotatedAt ? formatDate(status.rotatedAt) : '—'}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
            <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              Superseded roots
            </dt>
            <dd className="mt-1 font-mono text-lg font-black text-[var(--ob-text-strong)]">
              {status.supersededRoots}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
            <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              User seal keys
            </dt>
            <dd className="mt-1 font-mono text-lg font-black text-[var(--ob-text-strong)]">
              {status.sealKeyUsers}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
            <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              Managed key seals
            </dt>
            <dd className="mt-1 font-mono text-lg font-black text-[var(--ob-text-strong)]">
              {status.managedUsers}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-4 text-xs text-[var(--ob-text-subtle)]">
          {loading ? 'Checking seal key state…' : 'No seal key state available.'}
        </p>
      )}
    </div>
  )
}
