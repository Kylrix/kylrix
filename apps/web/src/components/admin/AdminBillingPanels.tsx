import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Webhook,
} from 'lucide-react'
import {
  generateAdminDocument,
  generateAdminExport,
  getAdminBillingOverview,
  listAdminUsers,
  runAdminAiAnalysis,
} from '../../server/admin'
import type {
  AdminBillingOverview,
  AdminExportFormat,
  AdminExportKind,
  AdminUserRow,
} from '../../server/admin'
import { SettingsSwitch } from '../settings/SidebarChoiceField'
import {
  ADMIN_BTN_GHOST,
  ADMIN_BTN_PRIMARY,
  ADMIN_CARD,
  ADMIN_CARD_TIGHT,
  ADMIN_INPUT,
  ADMIN_LABEL,
  CopyButton,
  ErrorNotice,
  StatusPill,
  downloadTextFile,
  errorMessage,
  formatDate,
  formatMoney,
  formatNumber,
} from './AdminUi'

function billingStatusTone(status: string): 'success' | 'danger' | 'warning' | 'neutral' {
  const normalized = status.toLowerCase()
  if (['completed', 'paid', 'succeeded', 'success', 'active'].includes(normalized)) {
    return 'success'
  }
  if (['failed', 'error', 'refunded', 'disputed', 'chargeback', 'cancelled', 'canceled'].includes(normalized)) {
    return 'danger'
  }
  if (['pending', 'processing'].includes(normalized)) return 'warning'
  return 'neutral'
}

function webhookTone(status: string): 'success' | 'danger' | 'warning' | 'neutral' {
  const normalized = status.toLowerCase()
  if (['success', 'processed', 'ok'].includes(normalized)) return 'success'
  if (['failed', 'signature_failed', 'error'].includes(normalized)) return 'danger'
  return 'warning'
}

export function AdminUsersPanel() {
  const [search, setSearch] = useState('')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [rawTotal, setRawTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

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

  const exportUsers = async () => {
    setExporting(true)
    setError(null)
    try {
      const result = await generateAdminExport({ data: { kind: 'users', format: 'csv' } })
      downloadTextFile(result.filename, result.content, result.mimeType)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not export users.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className={ADMIN_CARD}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-52 flex-1 flex-col gap-1">
            <span className={ADMIN_LABEL}>Search users</span>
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
                className={`${ADMIN_INPUT} pl-8`}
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
          <button type="button" onClick={() => void load()} disabled={loading} className={ADMIN_BTN_PRIMARY}>
            {loading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            Search
          </button>
          <button
            type="button"
            onClick={() => void exportUsers()}
            disabled={exporting}
            className={ADMIN_BTN_GHOST}
          >
            <Download size={13} />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
        <ErrorNotice message={error} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ob-text-muted)]">
          <span>
            Showing {users.length} of {rawTotal} users
            {hasMore ? ' (refine search to narrow)' : ''}
            {selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ''}
          </span>
          {selectedIds.length > 0 && (
            <CopyButton value={selectedIds.join(',')} label="Copy selected IDs" />
          )}
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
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
                        <p className="m-0 truncate font-bold text-[var(--ob-text-strong)]">
                          {user.name}
                          {user.username ? (
                            <span className="ml-1.5 font-mono text-[10px] font-medium text-[var(--ob-text-subtle)]">
                              @{user.username}
                            </span>
                          ) : null}
                        </p>
                        <p className="m-0 truncate text-[11px] text-[var(--ob-text-muted)]">
                          {user.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone={user.role === 'admin' ? 'info' : 'neutral'}>
                      {user.role}
                    </StatusPill>
                  </td>
                  <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">
                    {user.emailVerification ? 'Yes' : 'No'}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[var(--ob-text-muted)]">
                    {user.joinDate}
                  </td>
                  <td className="px-3 py-2.5">
                    <CopyButton value={user.id} label={`${user.id.slice(0, 8)}…`} />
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

export function AdminBillingPanel() {
  const [overview, setOverview] = useState<AdminBillingOverview | null>(null)
  const [search, setSearch] = useState('')
  const [provider, setProvider] = useState('all')
  const [status, setStatus] = useState('all')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dossierQuery, setDossierQuery] = useState('')
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const load = async (
    filters: { search?: string; provider?: string; status?: string } = {},
  ) => {
    setLoading(true)
    setError(null)
    try {
      const result = await getAdminBillingOverview({
        data: {
          search: filters.search ?? search,
          provider: filters.provider ?? provider,
          status: filters.status ?? status,
          limit: 100,
        },
      })
      setOverview(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load billing data.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load({ search: '', provider: 'all', status: 'all' })
  }, [])

  const download = async (
    key: string,
    task: () => Promise<{ filename: string; content: string; mimeType: string }>,
  ) => {
    setBusyKey(key)
    setError(null)
    try {
      const result = await task()
      downloadTextFile(result.filename, result.content, result.mimeType)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not generate the requested output.'))
    } finally {
      setBusyKey(null)
    }
  }

  const generateDossier = (transactionId: string) => {
    const trimmed = transactionId.trim()
    if (!trimmed) return
    void download(`dossier:${trimmed}`, () =>
      generateAdminDocument({ data: { kind: 'transaction', transactionId: trimmed } }),
    )
  }

  const summary = overview?.summary

  return (
    <div className="flex flex-col gap-5 pb-10">
      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              label: 'Revenue recognized',
              value: formatMoney(summary.revenueUsd),
              hint: `${formatMoney(summary.revenue30dUsd)} in 30d · ${formatMoney(summary.revenue7dUsd)} in 7d`,
            },
            {
              label: 'Transactions',
              value: formatNumber(summary.totalTransactions),
              hint: `${summary.completedTransactions} completed · ${summary.pendingTransactions} pending · ${summary.failedTransactions} failed`,
            },
            {
              label: 'Payment mix',
              value: `${summary.cardTransactions} card`,
              hint: `${summary.cryptoTransactions} crypto · ${summary.activeSubscriptions} active subscriptions`,
            },
            {
              label: 'Webhook health',
              value: `${summary.webhookFailures24h} failing`,
              hint: `${summary.webhooks24h} in 24h · ${summary.webhookFailures7d} in 7d · ${summary.webhooksTotal} total`,
            },
          ].map((card) => (
            <div key={card.label} className={ADMIN_CARD_TIGHT}>
              <p className="m-0 text-[10px] font-bold tracking-[0.1em] text-[var(--ob-text-subtle)] uppercase">
                {card.label}
              </p>
              <p className="m-0 mt-1.5 text-xl font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                {card.value}
              </p>
              <p className="m-0 mt-1 text-[10px] font-medium text-[var(--ob-text-muted)]">
                {card.hint}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className={ADMIN_CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Payment ledger
            </h3>
            <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
              Filter by user, payment ID, provider, or fulfillment status.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className={ADMIN_BTN_GHOST}
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              Refresh
            </button>
            <button
              type="button"
              onClick={() =>
                void download('tx-csv', () =>
                  generateAdminExport({ data: { kind: 'transactions', format: 'csv' } }),
                )
              }
              disabled={busyKey !== null}
              className={ADMIN_BTN_GHOST}
            >
              <Download size={13} />
              CSV
            </button>
            <button
              type="button"
              onClick={() =>
                void download('tx-json', () =>
                  generateAdminExport({ data: { kind: 'transactions', format: 'json' } }),
                )
              }
              disabled={busyKey !== null}
              className={ADMIN_BTN_GHOST}
            >
              <Download size={13} />
              JSON
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Search</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void load()
              }}
              placeholder="Payment ID, user email, plan, transaction ID"
              className={ADMIN_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Provider</span>
            <select
              value={provider}
              onChange={(event) => {
                const next = event.target.value
                setProvider(next)
                void load({ provider: next })
              }}
              className={ADMIN_INPUT}
            >
              <option value="all">All providers</option>
              <option value="bachs">Bachs (card)</option>
              <option value="blockbee">BlockBee (crypto)</option>
              <option value="kelviq">Kelviq (crypto)</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Status</span>
            <select
              value={status}
              onChange={(event) => {
                const next = event.target.value
                setStatus(next)
                void load({ status: next })
              }}
              className={ADMIN_INPUT}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending / processing</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded / disputed</option>
            </select>
          </label>
          <div className="flex items-end">
            <button type="button" onClick={() => void load()} disabled={loading} className={ADMIN_BTN_PRIMARY}>
              <Search size={13} />
              Apply
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-2.5">
          <FileCheck2 size={14} className="text-[var(--ob-tone-indigo-soft)]" />
          <span className="text-[11px] font-bold text-[var(--ob-text-muted)]">
            Generate dossier for transaction/payment ID:
          </span>
          <input
            value={dossierQuery}
            onChange={(event) => setDossierQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') generateDossier(dossierQuery)
            }}
            placeholder="tx_… or pay_…"
            className={`${ADMIN_INPUT} max-w-xs`}
          />
          <button
            type="button"
            onClick={() => generateDossier(dossierQuery)}
            disabled={!dossierQuery.trim() || busyKey !== null}
            className={ADMIN_BTN_GHOST}
          >
            <FileCheck2 size={13} />
            Dossier
          </button>
        </div>

        <ErrorNotice message={error} />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ob-text-muted)]">
          <span>
            Showing {overview?.transactions.length ?? 0} of {overview?.filteredTotal ?? 0} matching
            transaction{overview?.filteredTotal === 1 ? '' : 's'}
            {overview?.hasMore ? ' · refine filters to see older rows' : ''}
          </span>
          {overview && (
            <span className="text-[10px] font-medium text-[var(--ob-text-subtle)]">
              Loaded {formatDate(overview.generatedAt)}
            </span>
          )}
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
          <table className="w-full min-w-[900px] border-collapse text-left text-xs">
            <thead className="bg-[var(--ob-surface)] text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              <tr>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Payment / ID</th>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Plan</th>
                <th className="px-3 py-2">Amount</th>
                <th className="px-3 py-2">Provider</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ob-border)]">
              {!overview && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                    {loading ? 'Loading payment ledger…' : 'No billing data loaded.'}
                  </td>
                </tr>
              )}
              {overview?.transactions.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                    No transactions match these filters.
                  </td>
                </tr>
              )}
              {overview?.transactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-[var(--ob-hover)]">
                  <td className="px-3 py-2.5 whitespace-nowrap text-[10px] text-[var(--ob-text-muted)]">
                    {formatDate(tx.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    <CopyButton value={tx.paymentId || tx.id} label={tx.paymentId || tx.id} />
                    {tx.subscriptionId && (
                      <p className="m-0 mt-0.5 text-[10px] text-[var(--ob-text-subtle)]">
                        sub {tx.subscriptionId.slice(0, 10)}…
                      </p>
                    )}
                  </td>
                  <td className="max-w-[190px] px-3 py-2.5">
                    <p className="m-0 truncate font-semibold text-[var(--ob-text-strong)]">
                      {tx.userEmail || tx.userId}
                    </p>
                    <p className="m-0 truncate text-[10px] text-[var(--ob-text-muted)]">
                      {tx.userName || tx.userId}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-[var(--ob-text-strong)]">
                    {tx.plan || '—'}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold text-[var(--ob-text-strong)]">
                    {formatMoney(tx.amountUsd, tx.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">
                    {tx.provider || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone={billingStatusTone(tx.status)}>{tx.status}</StatusPill>
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => generateDossier(tx.paymentId || tx.id)}
                      disabled={busyKey !== null}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-2 py-1 text-[10px] font-bold text-[var(--ob-text-muted)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
                      title="Generate fulfillment & chargeback dossier"
                    >
                      {busyKey === `dossier:${tx.paymentId || tx.id}` ? (
                        <Loader2 size={11} className="animate-spin" />
                      ) : (
                        <FileCheck2 size={11} />
                      )}
                      Dossier
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={ADMIN_CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Webhook size={16} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Recent webhook events
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                Latest 60 provider callbacks with verification outcomes and payload previews.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void download('webhooks-csv', () =>
                generateAdminExport({ data: { kind: 'webhooks', format: 'csv' } }),
              )
            }
            disabled={busyKey !== null}
            className={ADMIN_BTN_GHOST}
          >
            <Download size={13} />
            Export webhooks CSV
          </button>
        </div>
        <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead className="bg-[var(--ob-surface)] text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              <tr>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Payment</th>
                <th className="px-3 py-2">Provider</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Error</th>
                <th className="px-3 py-2">Payload preview</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ob-border)]">
              {(!overview || overview.webhooks.length === 0) && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                    {loading ? 'Loading webhook logs…' : 'No webhook events recorded yet.'}
                  </td>
                </tr>
              )}
              {overview?.webhooks.map((hook) => (
                <tr key={hook.id} className="hover:bg-[var(--ob-hover)]">
                  <td className="px-3 py-2.5 whitespace-nowrap text-[10px] text-[var(--ob-text-muted)]">
                    {formatDate(hook.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    {hook.paymentId ? (
                      <CopyButton value={hook.paymentId} label={hook.paymentId} />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">{hook.provider}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone={webhookTone(hook.status)}>{hook.status}</StatusPill>
                  </td>
                  <td className="max-w-[160px] truncate px-3 py-2.5 text-[var(--ob-danger)]">
                    {hook.errorMessage || '—'}
                  </td>
                  <td
                    className="max-w-[260px] truncate px-3 py-2.5 font-mono text-[10px] text-[var(--ob-text-subtle)]"
                    title={hook.payloadPreview}
                  >
                    {hook.payloadPreview || '—'}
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

export function AdminCompliancePanel() {
  const [transactionId, setTransactionId] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const baseOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.kylrix.space'

  const generate = async (key: string, kind: 'transaction' | 'platform') => {
    if (kind === 'transaction' && !transactionId.trim()) return
    setBusy(key)
    setError(null)
    try {
      const result = await generateAdminDocument({
        data: {
          kind,
          ...(kind === 'transaction' ? { transactionId: transactionId.trim() } : {}),
        },
      })
      downloadTextFile(result.filename, result.content, result.mimeType)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not generate the document.'))
    } finally {
      setBusy(null)
    }
  }

  const policies = [
    { label: 'Pricing', href: `${baseOrigin}/pricing`, detail: 'Published plans and billing terms' },
    { label: 'Refund Policy', href: `${baseOrigin}/refund-policy`, detail: '14-day card refunds via Bachs' },
    { label: 'Terms of Service', href: `${baseOrigin}/terms-of-service`, detail: 'Customer agreement' },
    { label: 'Privacy Policy', href: `${baseOrigin}/privacy-policy`, detail: 'Data handling and retention' },
    { label: 'Support', href: 'mailto:support@kylrix.space', detail: 'support@kylrix.space' },
  ]

  const controls = [
    {
      title: 'Proof-of-fulfillment chain',
      detail:
        'Each transaction dossier links payer, payment ID, provider, amount, status, metadata, subscription entitlement, webhook timeline, and audit trail.',
      icon: CheckCircle2,
    },
    {
      title: 'Chargeback evidence pack',
      detail:
        'Documents capture the customer-aware refund policy, merchant-of-record details, support contact, entitlement delivery, and timestamped verification events.',
      icon: ShieldCheck,
    },
    {
      title: 'Webhook verification & reconciliation',
      detail:
        'Provider callbacks are signature-verified before fulfillment; failed and signature-rejected events are isolated in the ledger for review.',
      icon: Webhook,
    },
    {
      title: 'Admin access hardening',
      detail:
        'Every admin server function requires an authenticated session first, then an exact email match in the server-only ADMINS allowlist. Cross-origin and cross-site requests are rejected.',
      icon: ShieldCheck,
    },
    {
      title: 'Data minimization',
      detail:
        'Exports and generated documents exclude vault plaintext, encrypted vault payloads, password hashes, session tokens, API keys, and provider secrets. AI analysis uses aggregate counts only.',
      icon: Database,
    },
    {
      title: 'Audit durability',
      detail:
        'Admin access, denied attempts, user views, exports, documents, email sends, coupon mutations, seal views, and AI analyses are written to team_audit_logs.',
      icon: FileCheck2,
    },
  ]

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className={ADMIN_CARD}>
          <div className="flex items-start gap-2.5">
            <FileCheck2 size={17} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Transaction evidence dossier
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                Generate a printable HTML record for a payment inquiry, refund request, or
                chargeback. Save as PDF from the print dialog.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              value={transactionId}
              onChange={(event) => setTransactionId(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void generate('tx', 'transaction')
              }}
              placeholder="Transaction ID, payment ID, or order ID"
              className={ADMIN_INPUT}
            />
            <button
              type="button"
              onClick={() => void generate('tx', 'transaction')}
              disabled={!transactionId.trim() || busy !== null}
              className={ADMIN_BTN_PRIMARY}
            >
              {busy === 'tx' ? <Loader2 size={13} className="animate-spin" /> : <FileCheck2 size={13} />}
              Generate dossier
            </button>
          </div>
          <p className="m-0 mt-2 text-[10px] text-[var(--ob-text-subtle)]">
            Includes payment details, linked subscription, webhook history, related audit events,
            and policy references.
          </p>
        </div>

        <div className={ADMIN_CARD}>
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={17} className="mt-0.5 text-[var(--ob-success)]" />
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Platform readiness report
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                Printable deployment snapshot covering access controls, fulfillment integrity,
                webhook health, and policy surface.
              </p>
            </div>
          </div>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => void generate('platform', 'platform')}
              disabled={busy !== null}
              className={ADMIN_BTN_PRIMARY}
            >
              {busy === 'platform' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <FileCheck2 size={13} />
              )}
              Generate readiness report
            </button>
          </div>
          <p className="m-0 mt-2 text-[10px] text-[var(--ob-text-subtle)]">
            Useful for processor reviews, KYC follow-ups, or internal compliance checkpoints.
          </p>
        </div>
      </div>

      <ErrorNotice message={error} />

      <div className={ADMIN_CARD}>
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
          Compliance controls in place
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {controls.map((control) => {
            const Icon = control.icon
            return (
              <div key={control.title} className={ADMIN_CARD_TIGHT}>
                <div className="flex items-start gap-2.5">
                  <Icon size={15} className="mt-0.5 shrink-0 text-[var(--ob-success)]" />
                  <div>
                    <p className="m-0 text-xs font-black text-[var(--ob-text-strong)]">
                      {control.title}
                    </p>
                    <p className="m-0 mt-1 text-[11px] leading-relaxed text-[var(--ob-text-muted)]">
                      {control.detail}
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className={ADMIN_CARD}>
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
          Public policy & support surface
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {policies.map((policy) => (
            <a
              key={policy.label}
              href={policy.href}
              target={policy.href.startsWith('http') ? '_blank' : undefined}
              rel={policy.href.startsWith('http') ? 'noreferrer' : undefined}
              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2.5 no-underline transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
            >
              <span>
                <span className="block text-xs font-bold text-[var(--ob-text-strong)]">
                  {policy.label}
                </span>
                <span className="block text-[10px] text-[var(--ob-text-muted)]">
                  {policy.detail}
                </span>
              </span>
              <ExternalLink size={13} className="shrink-0 text-[var(--ob-text-subtle)]" />
            </a>
          ))}
        </div>
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--ob-warning)]" />
          <p className="m-0 text-[11px] leading-relaxed text-[var(--ob-text-muted)]">
            Generated documents are confidential internal records. Do not include vault secrets,
            passwords, or full payment provider payloads in customer-facing correspondence.
          </p>
        </div>
      </div>
    </div>
  )
}

const EXPORT_OPTIONS: Array<{
  kind: AdminExportKind
  label: string
  description: string
  icon: typeof Database
  csv: boolean
}> = [
  {
    kind: 'platform',
    label: 'Platform snapshot',
    description:
      'Complete aggregate metrics, compliance references, and billing summary in a structured JSON file.',
    icon: Database,
    csv: false,
  },
  {
    kind: 'users',
    label: 'User directory',
    description: 'Account IDs, names, emails, verification, 2FA, contributor, and admin flags.',
    icon: Users,
    csv: true,
  },
  {
    kind: 'transactions',
    label: 'Transaction ledger',
    description: 'All billing transactions with user, plan, amount, provider, status, and metadata.',
    icon: CreditCard,
    csv: true,
  },
  {
    kind: 'webhooks',
    label: 'Webhook logs',
    description: 'Provider callback rows, verification status, errors, metadata, and raw payloads.',
    icon: Webhook,
    csv: true,
  },
  {
    kind: 'coupons',
    label: 'Coupons',
    description: 'Coupon codes, scope, discounts, redemption counts, targets, and expiry dates.',
    icon: Database,
    csv: true,
  },
  {
    kind: 'audit',
    label: 'Audit trail',
    description: 'Deployment-wide audit events with actor, source, path, IP, and metadata.',
    icon: FileCheck2,
    csv: true,
  },
  {
    kind: 'subscriptions',
    label: 'Subscriptions',
    description: 'Subscription entitlements, tiers, plans, status, seats, and billing periods.',
    icon: CreditCard,
    csv: true,
  },
  {
    kind: 'sponsorships',
    label: 'Sponsorships',
    description: 'Sponsor records, amounts, tiers, providers, and transaction hashes.',
    icon: Sparkles,
    csv: true,
  },
]

export function AdminExportsPanel() {
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastResult, setLastResult] = useState<{
    filename: string
    recordCount: number
    kind: AdminExportKind
    format: AdminExportFormat
  } | null>(null)

  const runExport = async (kind: AdminExportKind, format: AdminExportFormat) => {
    setBusyKey(`${kind}:${format}`)
    setError(null)
    try {
      const result = await generateAdminExport({ data: { kind, format } })
      downloadTextFile(result.filename, result.content, result.mimeType)
      setLastResult({
        filename: result.filename,
        recordCount: result.recordCount,
        kind: result.kind,
        format: result.format,
      })
    } catch (caught) {
      setError(errorMessage(caught, 'Could not generate export.'))
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className={`${ADMIN_CARD} border-l-4 border-l-[var(--ob-primary)]`}>
        <div className="flex items-start gap-2.5">
          <Database size={17} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Admin data exports
            </h3>
            <p className="m-0 mt-1 text-[11px] leading-relaxed text-[var(--ob-text-muted)]">
              Download records for analytics, accounting, reconciliation, or compliance review.
              CSV exports neutralize spreadsheet formula injection and JSON exports preserve full
              structure. Exports omit vault plaintext, password hashes, session tokens, API keys,
              and provider secrets.
            </p>
          </div>
        </div>
        <ErrorNotice message={error} />
        {lastResult && (
          <div className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2 text-[11px] font-semibold text-[var(--ob-text-muted)]">
            Last export: {lastResult.filename} · {formatNumber(lastResult.recordCount)} record
            {lastResult.recordCount === 1 ? '' : 's'} ({lastResult.format.toUpperCase()})
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {EXPORT_OPTIONS.map((option) => {
          const Icon = option.icon
          const csvBusy = busyKey === `${option.kind}:csv`
          const jsonBusy = busyKey === `${option.kind}:json`
          return (
            <div key={option.kind} className={ADMIN_CARD_TIGHT}>
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-tone-indigo-soft)]">
                  <Icon size={14} />
                </span>
                <div>
                  <p className="m-0 text-xs font-black text-[var(--ob-text-strong)]">
                    {option.label}
                  </p>
                  <p className="m-0 mt-1 text-[11px] leading-relaxed text-[var(--ob-text-muted)]">
                    {option.description}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {option.csv && (
                  <button
                    type="button"
                    onClick={() => void runExport(option.kind, 'csv')}
                    disabled={busyKey !== null}
                    className={ADMIN_BTN_GHOST}
                  >
                    {csvBusy ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Download size={12} />
                    )}
                    CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void runExport(option.kind, 'json')}
                  disabled={busyKey !== null}
                  className={ADMIN_BTN_GHOST}
                >
                  {jsonBusy ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Download size={12} />
                  )}
                  JSON
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const AI_PROMPTS = [
  'Summarize platform health and highlight anything that needs attention.',
  'Review revenue, pending transactions, and webhook failures for fulfillment risk.',
  'What should we fix or document next for compliance readiness?',
]

export function AdminAiPanel() {
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<{
    provider: string
    configured: boolean
    analysis: string
    generatedAt: string
    note: string
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (prompt = question) => {
    setLoading(true)
    setError(null)
    try {
      const response = await runAdminAiAnalysis({ data: { question: prompt } })
      setResult({
        provider: response.provider,
        configured: response.configured,
        analysis: response.analysis,
        generatedAt: response.generatedAt,
        note: response.note,
      })
    } catch (caught) {
      setError(errorMessage(caught, 'Could not run AI analysis.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className={ADMIN_CARD}>
        <div className="flex items-start gap-2.5">
          <Bot size={17} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              AI operations analyst
            </h3>
            <p className="m-0 mt-1 max-w-3xl text-[11px] leading-relaxed text-[var(--ob-text-muted)]">
              Ask for an executive briefing over aggregate platform metrics. Only counts,
              revenue totals, and daily series are sent to a configured provider — no emails,
              names, workspace content, vault data, or personal identifiers. If no provider is
              configured, a deterministic rules-based briefing is computed locally.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {AI_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setQuestion(prompt)}
              disabled={loading}
              className="cursor-pointer rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-2.5 py-1 text-[10px] font-semibold text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Question (optional)</span>
            <textarea
              rows={3}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask about growth, revenue, fulfillment health, or compliance readiness…"
              className={`${ADMIN_INPUT} resize-y`}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void run()}
              disabled={loading}
              className={ADMIN_BTN_PRIMARY}
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              Run analysis
            </button>
            {result && (
              <StatusPill tone={result.configured ? 'success' : 'info'}>
                {result.provider}
              </StatusPill>
            )}
          </div>
        </div>
        <ErrorNotice message={error} />
      </div>

      {result && (
        <div className={ADMIN_CARD}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Operations briefing
              </h3>
              <p className="m-0 mt-0.5 text-[10px] text-[var(--ob-text-subtle)]">
                Generated {formatDate(result.generatedAt)} · provider {result.provider}
              </p>
            </div>
            <CopyButton value={result.analysis} label="Copy briefing" />
          </div>
          <div className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-4">
            <p className="m-0 whitespace-pre-wrap text-xs leading-relaxed text-[var(--ob-text)]">
              {result.analysis}
            </p>
          </div>
          <p className="m-0 mt-2 text-[10px] leading-relaxed text-[var(--ob-text-subtle)]">
            {result.note}
          </p>
        </div>
      )}
    </div>
  )
}
