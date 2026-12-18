import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  CreditCard,
  Database,
  FileCheck2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { getAdminStats, generateAdminDocument, generateAdminExport } from '../../server/admin'
import type { AdminStats } from '../../server/admin'
import { signOutAndReset } from '../../lib/multi-account'
import { AuditLogPanel } from '../settings/AuditLogPanel'
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_GHOST,
  ADMIN_BTN_PRIMARY,
  ADMIN_CARD,
  ADMIN_CARD_TIGHT,
  ErrorNotice,
  StatusPill,
  downloadTextFile,
  errorMessage,
  formatDate,
  formatMoney,
  formatNumber,
} from './AdminUi'
import {
  AdminAiPanel,
  AdminBillingPanel,
  AdminCompliancePanel,
  AdminExportsPanel,
  AdminUsersPanel,
} from './AdminBillingPanels'
import {
  AdminCouponsPanel,
  AdminEmailPanel,
  AdminSealPanel,
} from './AdminOperationsPanels'

export type AdminSection =
  | 'dashboard'
  | 'billing'
  | 'compliance'
  | 'exports'
  | 'users'
  | 'email'
  | 'coupons'
  | 'audit'
  | 'seal'
  | 'ai'

export const ADMIN_SECTIONS: Array<{
  key: AdminSection
  label: string
  group: string
  icon: LucideIcon
  description: string
}> = [
  {
    key: 'dashboard',
    label: 'Overview',
    group: 'Overview',
    icon: LayoutDashboard,
    description: 'Live platform health, growth, revenue, and fulfillment metrics.',
  },
  {
    key: 'billing',
    label: 'Billing & Payments',
    group: 'Revenue & Data',
    icon: CreditCard,
    description: 'Transaction ledger, payment mix, and webhook reconciliation.',
  },
  {
    key: 'compliance',
    label: 'Compliance & Evidence',
    group: 'Revenue & Data',
    icon: FileCheck2,
    description: 'Generate fulfillment dossiers and readiness reports on demand.',
  },
  {
    key: 'exports',
    label: 'Data Exports',
    group: 'Revenue & Data',
    icon: Database,
    description: 'Download platform analytics and operational records as CSV or JSON.',
  },
  {
    key: 'users',
    label: 'Users',
    group: 'Audience & Operations',
    icon: Users,
    description: 'Search the user directory and select recipients for outreach.',
  },
  {
    key: 'email',
    label: 'Email',
    group: 'Audience & Operations',
    icon: Mail,
    description: 'Send template-based announcements to verified users.',
  },
  {
    key: 'coupons',
    label: 'Coupons',
    group: 'Audience & Operations',
    icon: Ticket,
    description: 'Create, inspect, revoke, and delete billing coupons.',
  },
  {
    key: 'audit',
    label: 'Audit Trail',
    group: 'Trust & Security',
    icon: Activity,
    description: 'Deployment-wide audit events with actor, source, and status filters.',
  },
  {
    key: 'seal',
    label: 'Seal Keys',
    group: 'Trust & Security',
    icon: KeyRound,
    description: 'Deployment seal root status and per-user key envelope counts.',
  },
  {
    key: 'ai',
    label: 'AI Analyst',
    group: 'Trust & Security',
    icon: Bot,
    description: 'Aggregate-only AI briefing over platform operations and compliance.',
  },
]

const NAV_GROUPS = ['Overview', 'Revenue & Data', 'Audience & Operations', 'Trust & Security']

export function isAdminSection(value: unknown): value is AdminSection {
  return (
    typeof value === 'string' && ADMIN_SECTIONS.some((entry) => entry.key === value)
  )
}

export function AdminConsole({
  admin,
  section,
  onSectionChange,
}: {
  admin: { id: string; name: string; email: string }
  section: AdminSection
  onSectionChange: (next: AdminSection) => void
}) {
  const activeSection = ADMIN_SECTIONS.find((entry) => entry.key === section) ?? ADMIN_SECTIONS[0]

  const signOut = async () => {
    try {
      await signOutAndReset()
    } finally {
      window.location.assign('/login')
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <div className="mx-auto flex w-full max-w-[1680px]">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-[var(--ob-border)] bg-[var(--ob-panel)] lg:flex">
          <div className="flex items-center gap-3 border-b border-[var(--ob-border)] px-4 py-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)]">
              <ShieldCheck size={18} />
            </span>
            <div className="min-w-0">
              <p className="m-0 truncate text-sm font-black [font-family:var(--font-display)]">
                Kylrix Admin
              </p>
              <p className="m-0 truncate text-[10px] font-semibold text-[var(--ob-text-subtle)]">
                Operator console
              </p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4">
            {NAV_GROUPS.map((group) => {
              const items = ADMIN_SECTIONS.filter((entry) => entry.group === group)
              if (items.length === 0) return null
              return (
                <div key={group} className="mb-5">
                  <p className="mb-1.5 px-2 text-[9px] font-bold tracking-[0.14em] text-[var(--ob-text-subtle)] uppercase">
                    {group}
                  </p>
                  <div className="flex flex-col gap-1">
                    {items.map(({ key, label, icon: Icon }) => {
                      const active = section === key
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => onSectionChange(key)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                            active
                              ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                              : 'border-transparent text-[var(--ob-text-muted)] hover:border-[var(--ob-border)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                          }`}
                        >
                          <Icon
                            size={14}
                            className={
                              active
                                ? 'shrink-0 text-[var(--ob-primary)]'
                                : 'shrink-0 text-[var(--ob-text-subtle)]'
                            }
                          />
                          <span className="truncate">{label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </nav>

          <div className="border-t border-[var(--ob-border)] p-3">
            <div className="mb-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3">
              <p className="m-0 truncate text-xs font-black text-[var(--ob-text-strong)]">
                {admin.name}
              </p>
              <p className="m-0 mt-0.5 truncate text-[10px] text-[var(--ob-text-muted)]">
                {admin.email}
              </p>
              <div className="mt-2">
                <StatusPill tone="success">Env allowlisted</StatusPill>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Link
                to="/app"
                className={`${ADMIN_BTN_GHOST} w-full no-underline`}
              >
                <ArrowLeft size={13} />
                Back to app
              </Link>
              <button type="button" onClick={() => void signOut()} className={`${ADMIN_BTN_DANGER} w-full`}>
                <LogOut size={13} />
                Sign out
              </button>
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 border-b border-[var(--ob-border)] bg-[var(--ob-canvas)]">
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-primary)] text-[var(--ob-on-primary)] lg:hidden">
                  <ShieldCheck size={15} />
                </span>
                <div className="min-w-0">
                  <h1 className="m-0 truncate text-sm font-black [font-family:var(--font-display)] sm:text-base">
                    {activeSection.label}
                  </h1>
                  <p className="m-0 hidden truncate text-[11px] text-[var(--ob-text-muted)] sm:block">
                    {activeSection.description}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-2.5 py-1 text-[10px] font-bold text-[var(--ob-text-muted)] md:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--ob-success)]" />
                  Session-gated
                </span>
                <Link
                  to="/app"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--ob-text)] no-underline hover:bg-[var(--ob-hover)] lg:hidden"
                >
                  <ArrowLeft size={12} />
                  App
                </Link>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--ob-danger)] hover:bg-[var(--ob-hover)] lg:hidden"
                >
                  <LogOut size={12} />
                  Sign out
                </button>
              </div>
            </div>
            <div className="overflow-x-auto border-t border-[var(--ob-border)] px-3 py-2 lg:hidden">
              <div className="flex min-w-max items-center gap-1.5">
                {ADMIN_SECTIONS.map(({ key, label, icon: Icon }) => {
                  const active = section === key
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onSectionChange(key)}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                        active
                          ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                          : 'border-[var(--ob-border)] bg-[var(--ob-surface-raised)] text-[var(--ob-text-muted)]'
                      }`}
                    >
                      <Icon size={12} />
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
          </header>

          <main className="px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
            {section === 'dashboard' && <AdminDashboard />}
            {section === 'billing' && <AdminBillingPanel />}
            {section === 'compliance' && <AdminCompliancePanel />}
            {section === 'exports' && <AdminExportsPanel />}
            {section === 'users' && <AdminUsersPanel />}
            {section === 'email' && <AdminEmailPanel />}
            {section === 'coupons' && <AdminCouponsPanel />}
            {section === 'audit' && (
              <div className="[&>div]:border-[var(--ob-border)] [&>div]:shadow-sm">
                <AuditLogPanel mode="admin" />
              </div>
            )}
            {section === 'seal' && <AdminSealPanel />}
            {section === 'ai' && <AdminAiPanel />}
          </main>
        </div>
      </div>
    </div>
  )
}

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = 'text-[var(--ob-tone-indigo-soft)]',
}: {
  label: string
  value: string
  hint?: string
  icon: LucideIcon
  accent?: string
}) {
  return (
    <div className={ADMIN_CARD_TIGHT}>
      <div className="flex items-start justify-between gap-2">
        <p className="m-0 text-[10px] font-bold tracking-[0.1em] text-[var(--ob-text-subtle)] uppercase">
          {label}
        </p>
        <Icon size={14} className={`shrink-0 ${accent}`} />
      </div>
      <p className="m-0 mt-2 text-2xl font-black leading-none text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
        {value}
      </p>
      {hint && (
        <p className="m-0 mt-1.5 text-[10px] font-medium text-[var(--ob-text-muted)]">{hint}</p>
      )}
    </div>
  )
}

function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)
    setError(null)
    try {
      setStats(await getAdminStats())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load platform metrics.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const exportPlatform = async () => {
    setBusyAction('export')
    setError(null)
    try {
      const result = await generateAdminExport({ data: { kind: 'platform', format: 'json' } })
      downloadTextFile(result.filename, result.content, result.mimeType)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not generate platform export.'))
    } finally {
      setBusyAction(null)
    }
  }

  const generateReport = async () => {
    setBusyAction('report')
    setError(null)
    try {
      const result = await generateAdminDocument({ data: { kind: 'platform' } })
      downloadTextFile(result.filename, result.content, result.mimeType)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not generate compliance report.'))
    } finally {
      setBusyAction(null)
    }
  }

  if (!stats) {
    return (
      <div className={ADMIN_CARD}>
        <div className="flex items-center gap-2 text-sm text-[var(--ob-text-muted)]">
          {loading ? <RefreshCw size={14} className="animate-spin" /> : null}
          {loading ? 'Loading platform overview…' : 'No metrics available.'}
        </div>
        {error && <div className="mt-3"><ErrorNotice message={error} /></div>}
      </div>
    )
  }

  const maxSignups = Math.max(1, ...stats.analytics.map((day) => day.users))
  const maxRevenue = Math.max(1, ...stats.analytics.map((day) => day.revenueUsd))
  const completedBase = Math.max(1, stats.transactionsTotal)
  const contentFootprint = [
    { label: 'Ideas', value: stats.ideas },
    { label: 'Goals', value: stats.goals },
    { label: 'Events', value: stats.events },
    { label: 'Forms', value: stats.forms },
    { label: 'Vault items', value: stats.vaultItems },
    { label: 'TOTP secrets', value: stats.totpSecrets },
    { label: 'Flows', value: stats.workflows },
    { label: 'Threads', value: stats.threads },
    { label: 'Messages', value: stats.threadMessages },
    { label: 'Comments', value: stats.comments },
    { label: 'Tags', value: stats.tags },
    { label: 'Linked objects', value: stats.workspaceObjects },
  ]

  const statusTone = (status: string) => {
    const normalized = status.toLowerCase()
    if (['completed', 'paid', 'succeeded', 'success', 'active'].includes(normalized)) {
      return 'success' as const
    }
    if (['failed', 'refunded', 'disputed', 'chargeback', 'error'].includes(normalized)) {
      return 'danger' as const
    }
    return 'warning' as const
  }

  const revenue14d = stats.analytics.reduce((sum, day) => sum + day.revenueUsd, 0)
  const transactions14d = stats.analytics.reduce((sum, day) => sum + day.transactions, 0)
  const healthIssues = stats.webhookFailures24h + stats.transactionsPending

  return (
    <div className="flex flex-col gap-5 pb-10">
      <section className={`${ADMIN_CARD} border-l-4 border-l-[var(--ob-primary)]`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={healthIssues === 0 ? 'success' : 'warning'}>
                {healthIssues === 0 ? 'All systems reconciled' : `${healthIssues} item(s) need attention`}
              </StatusPill>
              <span className="text-[10px] font-semibold text-[var(--ob-text-subtle)]">
                Updated {formatDate(stats.generatedAt)}
              </span>
            </div>
            <h2 className="m-0 mt-3 text-xl font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)] sm:text-2xl">
              Platform command center
            </h2>
            <p className="m-0 mt-1 max-w-2xl text-xs leading-relaxed text-[var(--ob-text-muted)]">
              Revenue, fulfillment, growth, and security posture across the deployment. Every
              action and export is recorded in the admin audit trail.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className={ADMIN_BTN_GHOST}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void exportPlatform()}
              disabled={busyAction !== null}
              className={ADMIN_BTN_GHOST}
            >
              <Database size={13} />
              {busyAction === 'export' ? 'Exporting…' : 'Export snapshot'}
            </button>
            <button
              type="button"
              onClick={() => void generateReport()}
              disabled={busyAction !== null}
              className={ADMIN_BTN_PRIMARY}
            >
              <FileCheck2 size={13} />
              {busyAction === 'report' ? 'Generating…' : 'Generate report'}
            </button>
          </div>
        </div>
        {error && <div className="mt-3"><ErrorNotice message={error} /></div>}
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <CreditCard size={14} className="text-[var(--ob-tone-indigo-soft)]" />
          <h2 className="m-0 text-xs font-black tracking-[0.1em] text-[var(--ob-text-subtle)] uppercase">
            Revenue & fulfillment
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Revenue recognized"
            value={formatMoney(stats.revenueUsd)}
            hint={`${formatMoney(stats.revenue30dUsd)} in last 30d · ${formatMoney(stats.revenue7dUsd)} in 7d`}
            icon={BarChart3}
            accent="text-[var(--ob-success)]"
          />
          <MetricCard
            label="Completed transactions"
            value={formatNumber(stats.transactionsCompleted)}
            hint={`${stats.transactionsTotal} total · ${stats.transactionsFailed} failed · ${stats.transactionsRefunded} refunded`}
            icon={CreditCard}
          />
          <MetricCard
            label="Active subscriptions"
            value={formatNumber(stats.activeSubscriptions)}
            hint={`${stats.cardTransactions} card · ${stats.cryptoTransactions} crypto · ${stats.otherProviderTransactions} other`}
            icon={Activity}
            accent="text-[var(--ob-tone-emerald)]"
          />
          <MetricCard
            label="Fulfillment attention"
            value={`${stats.transactionsPending + stats.webhookFailures24h}`}
            hint={`${stats.transactionsPending} pending txn · ${stats.webhookFailures24h} webhook failure(s) / 24h`}
            icon={ShieldCheck}
            accent={
              healthIssues === 0 ? 'text-[var(--ob-success)]' : 'text-[var(--ob-warning)]'
            }
          />
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <Users size={14} className="text-[var(--ob-tone-indigo-soft)]" />
          <h2 className="m-0 text-xs font-black tracking-[0.1em] text-[var(--ob-text-subtle)] uppercase">
            Growth & usage
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Total users"
            value={formatNumber(stats.totalUsers)}
            hint={`+${stats.newUsers7d} in 7d · +${stats.newUsers30d} in 30d`}
            icon={Users}
          />
          <MetricCard
            label="Paid users"
            value={formatNumber(stats.paidUsers)}
            hint={`${stats.proUsers} Pro · ${stats.teamsUsers} Teams/Org · ${stats.contributorUsers} contributors`}
            icon={CreditCard}
            accent="text-[var(--ob-success)]"
          />
          <MetricCard
            label="Active sessions"
            value={formatNumber(stats.activeSessions)}
            hint={`${stats.lockedAccounts} locked account(s)`}
            icon={Activity}
            accent="text-[var(--ob-tone-sky)]"
          />
          <MetricCard
            label="API requests today"
            value={formatNumber(stats.apiRequestsToday)}
            hint={`${stats.apiKeysActive} active API key(s)`}
            icon={Database}
            accent="text-[var(--ob-tone-sky)]"
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className={ADMIN_CARD}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Signups · last 14 days
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                {stats.newUsers30d} users joined in the last 30 days.
              </p>
            </div>
            <span className="font-mono text-[10px] font-bold text-[var(--ob-text-subtle)] uppercase">
              daily
            </span>
          </div>
          <div className="mt-4 flex h-40 items-end gap-1.5">
            {stats.analytics.map((day) => (
              <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div className="flex h-28 w-full items-end justify-center">
                  <div
                    className="w-full rounded-t bg-[var(--ob-primary)]"
                    style={{ height: `${Math.max(3, (day.users / maxSignups) * 100)}%` }}
                    title={`${day.date}: ${day.users} signups`}
                  />
                </div>
                <span className="text-[8px] font-semibold text-[var(--ob-text-subtle)]">
                  {day.date.slice(8)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className={ADMIN_CARD}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Revenue · last 14 days
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                {formatMoney(revenue14d)} across {transactions14d} completed transaction
                {transactions14d === 1 ? '' : 's'}.
              </p>
            </div>
            <span className="font-mono text-[10px] font-bold text-[var(--ob-text-subtle)] uppercase">
              recognized
            </span>
          </div>
          <div className="mt-4 flex h-40 items-end gap-1.5">
            {stats.analytics.map((day) => (
              <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div className="flex h-28 w-full items-end justify-center">
                  <div
                    className="w-full rounded-t bg-[var(--ob-success)]"
                    style={{ height: `${Math.max(3, (day.revenueUsd / maxRevenue) * 100)}%` }}
                    title={`${day.date}: ${formatMoney(day.revenueUsd)} · ${day.transactions} transaction(s)`}
                  />
                </div>
                <span className="text-[8px] font-semibold text-[var(--ob-text-subtle)]">
                  {day.date.slice(8)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className={ADMIN_CARD}>
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            Fulfillment & payment health
          </h3>
          <div className="mt-4 flex flex-col gap-3">
            {[
              { label: 'Completed', value: stats.transactionsCompleted, color: 'bg-[var(--ob-success)]' },
              { label: 'Pending / processing', value: stats.transactionsPending, color: 'bg-[var(--ob-warning)]' },
              { label: 'Failed', value: stats.transactionsFailed, color: 'bg-[var(--ob-danger)]' },
              { label: 'Refunded / disputed', value: stats.transactionsRefunded, color: 'bg-[var(--ob-tone-purple)]' },
            ].map((row) => (
              <div key={row.label}>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--ob-text-muted)]">{row.label}</span>
                  <span className="font-mono font-bold text-[var(--ob-text-strong)]">
                    {row.value}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--ob-surface-alt)]">
                  <div
                    className={`h-full rounded-full ${row.color}`}
                    style={{ width: `${Math.max(2, (row.value / completedBase) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3">
              <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                Webhooks (24h)
              </p>
              <p className="m-0 mt-1 text-lg font-black text-[var(--ob-text-strong)]">
                {stats.webhooks24h}
              </p>
              <p className="m-0 mt-0.5 text-[10px] text-[var(--ob-text-muted)]">
                {stats.webhookFailures24h} failed · {stats.webhookFailures7d} in 7d
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3">
              <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                Last webhook
              </p>
              <p className="m-0 mt-1 text-xs font-bold text-[var(--ob-text-strong)]">
                {stats.lastWebhookAt ? formatDate(stats.lastWebhookAt) : 'None yet'}
              </p>
              <p className="m-0 mt-0.5 text-[10px] text-[var(--ob-text-muted)]">
                {stats.webhooksTotal} total logged
              </p>
            </div>
          </div>
        </div>

        <div className={ADMIN_CARD}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Recent transactions
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                Latest ledger activity across card and crypto providers.
              </p>
            </div>
            <span className="font-mono text-[10px] font-bold text-[var(--ob-text-subtle)] uppercase">
              {stats.transactionsTotal} total
            </span>
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
              <thead className="bg-[var(--ob-surface)] text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                <tr>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Provider</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]">
                {stats.recentTransactions.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                      No transactions recorded yet.
                    </td>
                  </tr>
                )}
                {stats.recentTransactions.map((tx) => (
                  <tr key={`${tx.id}-${tx.paymentId}`} className="hover:bg-[var(--ob-hover)]">
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-[var(--ob-text-muted)]">
                      {tx.userEmail || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[var(--ob-text-strong)]">
                      {tx.plan || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold text-[var(--ob-text-strong)]">
                      {formatMoney(tx.amountUsd)}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">
                      {tx.provider || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill tone={statusTone(tx.status)}>{tx.status}</StatusPill>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[10px] text-[var(--ob-text-subtle)]">
                      {formatDate(tx.date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className={ADMIN_CARD}>
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            Workspace footprint
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {contentFootprint.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2.5"
              >
                <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                  {item.label}
                </p>
                <p className="m-0 mt-1 font-mono text-base font-black text-[var(--ob-text-strong)]">
                  {formatNumber(item.value)}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2.5">
              <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                Workspaces
              </p>
              <p className="m-0 mt-1 font-mono text-base font-black text-[var(--ob-text-strong)]">
                {formatNumber(stats.workspaces)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2.5">
              <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                Members
              </p>
              <p className="m-0 mt-1 font-mono text-base font-black text-[var(--ob-text-strong)]">
                {formatNumber(stats.workspaceMembers)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2.5">
              <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                Audit (24h)
              </p>
              <p className="m-0 mt-1 font-mono text-base font-black text-[var(--ob-text-strong)]">
                {formatNumber(stats.auditEvents24h)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2.5">
              <p className="m-0 text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                Security (24h)
              </p>
              <p className="m-0 mt-1 font-mono text-base font-black text-[var(--ob-text-strong)]">
                {formatNumber(stats.securityEvents24h + stats.tokenSecurityEvents24h)}
              </p>
            </div>
          </div>
        </div>

        <div className={ADMIN_CARD}>
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            Recent signups
          </h3>
          <ul className="mt-3 divide-y divide-[var(--ob-border)]">
            {stats.recentUsers.length === 0 && (
              <li className="py-2 text-xs text-[var(--ob-text-subtle)]">No recent users.</li>
            )}
            {stats.recentUsers.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="m-0 truncate text-xs font-bold text-[var(--ob-text-strong)]">
                    {entry.name}
                  </p>
                  <p className="m-0 truncate text-[11px] text-[var(--ob-text-muted)]">
                    {entry.email}
                  </p>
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
