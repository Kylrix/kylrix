import { useEffect, useState } from 'react'
import { Activity, ChevronDown, Loader2, RefreshCw, Search, UserRound } from 'lucide-react'
import { getAdminAuditLogs } from '../../server/admin'
import type { AdminAuditEntry } from '../../server/admin'
import { getMyAuditLogs } from '../../server/audit-actions'
import { SidebarChoiceButton, useSidebarChoice } from './SidebarChoiceField'

const AUDIT_SOURCE_OPTIONS = [
  { value: '', label: 'All sources', description: 'Do not filter by request source.' },
  { value: 'web', label: 'web', description: 'Requests from the web application.' },
  { value: 'api', label: 'api', description: 'Requests from the HTTP API.' },
  { value: 'mcp', label: 'mcp', description: 'Requests from MCP tools.' },
  { value: 'auth', label: 'auth', description: 'Authentication and session events.' },
  { value: 'worker', label: 'worker', description: 'Background worker activity.' },
  { value: 'system', label: 'system', description: 'System-initiated events.' },
  { value: 'public', label: 'public', description: 'Public unauthenticated endpoints.' },
]

const AUDIT_STATUS_OPTIONS = [
  { value: '', label: 'All statuses', description: 'Do not filter by outcome.' },
  { value: 'success', label: 'success', description: 'Completed successfully.' },
  { value: 'error', label: 'error', description: 'Failed with an error.' },
  { value: 'denied', label: 'denied', description: 'Blocked by permissions.' },
]

type AuditFilters = {
  action: string
  actionPrefix: string
  workspaceId: string
  actorUserId: string
  onBehalfOfUserId: string
  resourceType: string
  resourceId: string
  status: string
  source: string
}

const EMPTY_FILTERS: AuditFilters = {
  action: '',
  actionPrefix: '',
  workspaceId: '',
  actorUserId: '',
  onBehalfOfUserId: '',
  resourceType: '',
  resourceId: '',
  status: '',
  source: '',
}

const CARD_CLASS =
  'rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 shadow-xl sm:p-5'
const INPUT_CLASS =
  'w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]'
const LABEL_CLASS = 'text-[10px] font-bold uppercase tracking-wider text-[var(--ob-text-subtle)]'
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50'
const BTN_GHOST =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-xs font-bold text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50'

function formatTimestamp(value: string): string {
  if (!value) return '—'
  const parsed = new Date(/^\d+$/.test(value) ? Number(value) : value)
  if (!Number.isFinite(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function shortId(value: string | null): string {
  if (!value) return ''
  return value.length > 14 ? `${value.slice(0, 10)}…` : value
}

function statusTone(status: string): string {
  const normalized = status.toLowerCase()
  if (normalized === 'success' || normalized === 'ok') return 'text-[var(--ob-success)]'
  if (normalized === 'denied' || normalized === 'error' || normalized === 'failed') {
    return 'text-[var(--ob-danger)]'
  }
  return 'text-[var(--ob-text-muted)]'
}

function compactFilters(filters: AuditFilters) {
  return {
    action: filters.action.trim() || null,
    actionPrefix: filters.actionPrefix.trim() || null,
    workspaceId: filters.workspaceId.trim() || null,
    actorUserId: filters.actorUserId.trim() || null,
    onBehalfOfUserId: filters.onBehalfOfUserId.trim() || null,
    resourceType: filters.resourceType.trim() || null,
    resourceId: filters.resourceId.trim() || null,
    status: filters.status.trim() || null,
    source: filters.source.trim() || null,
  }
}

export function AuditLogPanel({ mode }: { mode: 'account' | 'admin' }) {
  const openChoice = useSidebarChoice()
  const [draft, setDraft] = useState<AuditFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<AuditFilters>(EMPTY_FILTERS)
  const [entries, setEntries] = useState<AdminAuditEntry[]>([])
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const fetchPage = async (
    filters: AuditFilters,
    options: { append?: boolean; before?: string; beforeId?: string } = {},
  ) => {
    const data = {
      ...compactFilters(filters),
      limit: 100,
      ...(options.before ? { before: options.before } : {}),
      ...(options.beforeId ? { beforeId: options.beforeId } : {}),
    }
    const result =
      mode === 'admin'
        ? await getAdminAuditLogs({ data })
        : await getMyAuditLogs({ data })
    return result
  }

  const loadFirst = async (filters: AuditFilters) => {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchPage(filters)
      setEntries(result.entries)
      setCursor(
        result.nextCursor && result.nextCursorId
          ? { before: result.nextCursor, beforeId: result.nextCursorId }
          : null,
      )
      setHasMore(Boolean(result.hasMore))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load audit events.')
    } finally {
      setLoading(false)
    }
  }

  const loadMore = async () => {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    setError(null)
    try {
      const result = await fetchPage(applied, { before: cursor.before, beforeId: cursor.beforeId })
      setEntries((previous) => [...previous, ...result.entries])
      setCursor(
        result.nextCursor && result.nextCursorId
          ? { before: result.nextCursor, beforeId: result.nextCursorId }
          : null,
      )
      setHasMore(Boolean(result.hasMore))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load more audit events.')
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    void loadFirst(EMPTY_FILTERS)
  }, [mode])

  const applyFilters = () => {
    setApplied(draft)
    setExpanded(null)
    void loadFirst(draft)
  }

  const resetFilters = () => {
    setDraft(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setExpanded(null)
    void loadFirst(EMPTY_FILTERS)
  }

  const update = (key: keyof AuditFilters, value: string) => {
    setDraft((previous) => ({ ...previous, [key]: value }))
  }

  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
            <Activity size={18} />
          </span>
          <div>
            <h3 className="text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              {mode === 'admin' ? 'System audit trail' : 'Account audit trail'}
            </h3>
            <p className="mt-0.5 text-[11px] font-medium text-[var(--ob-text-muted)]">
              {mode === 'admin'
                ? 'Every audited action across the deployment. Filter by actor, workspace, source, and status.'
                : 'Every action tied to your account, including who acted and on whose behalf it happened.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadFirst(applied)}
          disabled={loading}
          className={BTN_GHOST}
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          Refresh
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Action</span>
          <input
            value={draft.action}
            onChange={(event) => update('action', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="e.g. ideas.createIdea"
            className={INPUT_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Action prefix</span>
          <input
            value={draft.actionPrefix}
            onChange={(event) => update('actionPrefix', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="e.g. vault."
            className={INPUT_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Workspace ID</span>
          <input
            value={draft.workspaceId}
            onChange={(event) => update('workspaceId', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="workspace id"
            className={INPUT_CLASS}
          />
        </label>
        <div className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Source</span>
          <SidebarChoiceButton
            surface="canvas"
            value={draft.source || 'All sources'}
            onClick={() =>
              openChoice({
                title: 'Audit source',
                subtitle: 'Filter events by request source',
                options: AUDIT_SOURCE_OPTIONS,
                value: draft.source,
                accent: '#6366F1',
                onSelect: (value) => update('source', value),
              })
            }
          />
        </div>
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Actor user ID</span>
          <input
            value={draft.actorUserId}
            onChange={(event) => update('actorUserId', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="who performed it"
            className={INPUT_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>On behalf of user ID</span>
          <input
            value={draft.onBehalfOfUserId}
            onChange={(event) => update('onBehalfOfUserId', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="account acted for"
            className={INPUT_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Resource type</span>
          <input
            value={draft.resourceType}
            onChange={(event) => update('resourceType', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="e.g. vault"
            className={INPUT_CLASS}
          />
        </label>
        <div className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Status</span>
          <SidebarChoiceButton
            surface="canvas"
            value={draft.status || 'All statuses'}
            onClick={() =>
              openChoice({
                title: 'Audit status',
                subtitle: 'Filter events by outcome',
                options: AUDIT_STATUS_OPTIONS,
                value: draft.status,
                accent: '#6366F1',
                onSelect: (value) => update('status', value),
              })
            }
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1">
          <span className={LABEL_CLASS}>Resource ID</span>
          <input
            value={draft.resourceId}
            onChange={(event) => update('resourceId', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyFilters()
            }}
            placeholder="specific object id"
            className={INPUT_CLASS}
          />
        </label>
        <button type="button" onClick={applyFilters} disabled={loading} className={BTN_PRIMARY}>
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
          Apply filters
        </button>
        <button type="button" onClick={resetFilters} disabled={loading} className={BTN_GHOST}>
          Reset
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <ul className="mt-4 divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
        {entries.length === 0 && (
          <li className="px-3 py-8 text-center text-xs text-[var(--ob-text-subtle)]">
            {loading ? 'Loading audit events…' : 'No audit events match these filters.'}
          </li>
        )}
        {entries.map((entry) => {
          const isExpanded = expanded === entry.id
          return (
            <li key={entry.id} className="px-3 py-2.5">
              <button
                type="button"
                onClick={() => setExpanded(isExpanded ? null : entry.id)}
                className="flex w-full flex-col gap-1 text-left sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[var(--ob-text-strong)]">
                    {entry.action}
                    {entry.resourceType ? (
                      <span className="ml-1.5 font-mono text-[10px] font-medium text-[var(--ob-text-subtle)]">
                        {entry.resourceType}
                        {entry.resourceId ? `:${shortId(entry.resourceId)}` : ''}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 truncate text-[11px] text-[var(--ob-text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <UserRound size={10} />
                      {entry.actorEmail || entry.actorUserId || entry.userId || 'unknown actor'}
                    </span>
                    {entry.actorType ? (
                      <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-px font-mono text-[9px] uppercase">
                        {entry.actorType}
                        {entry.actorId ? `:${shortId(entry.actorId)}` : ''}
                      </span>
                    ) : null}
                    {entry.onBehalfOfUserId && entry.onBehalfOfUserId !== entry.actorUserId ? (
                      <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                        for {shortId(entry.onBehalfOfUserId)}
                      </span>
                    ) : null}
                    {entry.workspaceId ? (
                      <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                        ws {shortId(entry.workspaceId)}
                      </span>
                    ) : null}
                    {entry.source ? (
                      <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                        {entry.source}
                        {entry.method ? ` · ${entry.method}` : ''}
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-[10px]">
                  <span className={`font-bold ${statusTone(entry.status)}`}>{entry.status}</span>
                  <span className="text-[var(--ob-text-subtle)]">
                    {formatTimestamp(entry.createdAt)}
                  </span>
                  <ChevronDown
                    size={12}
                    className={`text-[var(--ob-text-subtle)] transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                  />
                </div>
              </button>
              {isExpanded && (
                <div className="mt-2 grid grid-cols-1 gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5 font-mono text-[10px] text-[var(--ob-text-muted)] sm:grid-cols-2">
                  <span>event: {entry.id}</span>
                  <span>account: {entry.userId || '—'}</span>
                  <span>actor user: {entry.actorUserId || '—'}</span>
                  <span>on behalf: {entry.onBehalfOfUserId || '—'}</span>
                  <span>workspace: {entry.workspaceId || '—'}</span>
                  <span>
                    resource: {entry.resourceType || '—'}
                    {entry.resourceId ? `:${entry.resourceId}` : ''}
                  </span>
                  <span>
                    request: {entry.method || '—'} {entry.path || ''}
                  </span>
                  <span>ip: {entry.ip || '—'}</span>
                  <span className="sm:col-span-2 break-all">user agent: {entry.userAgent || '—'}</span>
                  {entry.metadata ? (
                    <span className="sm:col-span-2 break-all whitespace-pre-wrap">
                      metadata: {entry.metadata}
                    </span>
                  ) : null}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-[var(--ob-text-subtle)]">
          Showing {entries.length} event{entries.length === 1 ? '' : 's'}
          {hasMore ? ' · more available' : ''}
        </span>
        {hasMore && (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className={BTN_GHOST}
          >
            {loadingMore ? <Loader2 size={13} className="animate-spin" /> : null}
            Load more
          </button>
        )}
      </div>
    </div>
  )
}
