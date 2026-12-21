import { useCallback, useEffect, useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Zap,
} from 'lucide-react'
import {
  getSecurityManager,
  reportTokenLeak,
  restrictTokenScopes,
  revokeTokenRemotely,
  scanTokenActivity,
} from '../../server/security-manager'
import type { SecurityManagerOverview, SecurityStatus, SecurityTokenItem } from '../../server/security-manager'

const STATUS_STYLES: Record<SecurityStatus, string> = {
  healthy: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  watch: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  restricted: 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400',
  revoked: 'border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] text-[var(--ob-danger)]',
}

const STATUS_LABELS: Record<SecurityStatus, string> = {
  healthy: 'Healthy',
  watch: 'Watching',
  restricted: 'Restricted',
  revoked: 'Revoked',
}

function itemScopeLabel(item: SecurityTokenItem): string {
  if (item.token.category === 'collaborator_token' && item.token.grant) {
    const { resourceType, resourceId, permission, resources } = item.token.grant
    const access =
      permission === 'admin' ? 'full control' : permission === 'editor' ? 'view + edit' : 'view only'
    const targets = resources.length
      ? resources
      : [{ resourceType, resourceId }]
    const scope =
      targets.length === 1 && targets[0]
        ? `${targets[0].resourceType.replace(/_/g, ' ')} ${targets[0].resourceId}`
        : `${targets.length} objects`
    return `Scoped key · ${scope} · ${access}`
  }
  return `Agent key · ${item.token.scopes.length} permissions`
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5">
      <p className="font-mono text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
        {label}
      </p>
      <p className={`mt-1 text-xl font-black tracking-tight ${tone ?? 'text-[var(--ob-text-strong)]'}`}>
        {value}
      </p>
    </div>
  )
}

export function SecurityManagerPanel({ hasTeams }: { hasTeams: boolean }) {
  const router = useRouter()
  const [data, setData] = useState<SecurityManagerOverview | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const load = useCallback(async () => {
    if (!hasTeams) return
    setLoading(true)
    setError(null)
    try {
      setData(await getSecurityManager())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load Security Manager')
    } finally {
      setLoading(false)
    }
  }, [hasTeams])

  useEffect(() => {
    void load()
  }, [load])

  const runAction = async (key: string, action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(key)
    setError(null)
    try {
      await action()
      setData(await getSecurityManager())
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Action failed')
    } finally {
      setBusy(null)
    }
  }

  const scan = async () => {
    if (busy) return
    setBusy('scan')
    setError(null)
    try {
      setData(await scanTokenActivity())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Scan failed')
    } finally {
      setBusy(null)
    }
  }

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(value)
      window.setTimeout(() => setCopied((current) => (current === value ? null : current)), 1500)
    } catch {
      // clipboard may be unavailable
    }
  }

  if (!hasTeams) {
    return (
      <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 px-3 py-1 font-mono text-[10px] font-bold tracking-wider text-[var(--ob-tone-indigo-soft)] uppercase">
          <ShieldAlert size={12} />
          Teams plan exclusive
        </span>
        <h3 className="mt-3 text-lg font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
          Security Manager is unlocked with Teams
        </h3>
        <p className="mt-2 max-w-xl text-xs leading-relaxed font-medium text-[var(--ob-text-muted)]">
          Automatically detect leaked keys and abusive activity, reduce a leaked key&apos;s scopes
          the moment it is flagged, and revoke access remotely and instantly from one place.
        </p>
        <ul className="mt-4 grid gap-2 text-xs font-medium text-[var(--ob-text-muted)] sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-[var(--ob-primary)]" />
            Leak and abuse detection with live telemetry
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-[var(--ob-primary)]" />
            Auto-restrict leaked keys to read-only scopes
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-[var(--ob-primary)]" />
            Instant remote revoke endpoints for team managers
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-[var(--ob-primary)]" />
            Full incident trail for every leak and restriction
          </li>
        </ul>
        <div className="mt-5 flex flex-col items-start gap-2 sm:flex-row sm:items-center">
          <Link
            to="/pricing"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-5 text-xs font-extrabold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-opacity hover:opacity-90"
          >
            Upgrade to Teams plan
          </Link>
          <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
            Teams includes 5 seats total including the owner ($10/mo per extra seat), roles, and
            audit logs
          </span>
        </div>
      </section>
    )
  }

  if (loading && !data) {
    return (
      <section className="flex items-center justify-center gap-2 rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] py-16 text-sm text-[var(--ob-text-muted)]">
        <Loader2 size={18} className="animate-spin" />
        Loading Security Manager…
      </section>
    )
  }

  return (
    <div className="flex flex-col gap-5 pb-12">
      <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
              <ShieldAlert size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Security Manager
              </h2>
              <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
                Live leak and abuse protection for every key in your account and managed team
                workspaces.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void scan()}
            className="inline-flex items-center gap-2 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
          >
            {busy === 'scan' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            Scan now
          </button>
        </div>

        {data && (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Metric label="Healthy keys" value={data.summary.healthy} />
            <Metric
              label="Watching"
              value={data.summary.watch}
              tone="text-amber-600 dark:text-amber-400"
            />
            <Metric
              label="Restricted"
              value={data.summary.restricted}
              tone="text-orange-600 dark:text-orange-400"
            />
            <Metric
              label="Leaks found"
              value={data.summary.leaks}
              tone="text-[var(--ob-danger)]"
            />
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-4 py-3 text-xs text-[var(--ob-danger)]">
            {error}
          </div>
        )}

        {data && (
          <ul className="mt-4 grid gap-2 text-[11px] font-medium text-[var(--ob-text-muted)] sm:grid-cols-2">
            {data.protections.map((protection) => (
              <li key={protection} className="flex items-start gap-2">
                <Check size={13} className="mt-0.5 shrink-0 text-[var(--ob-primary)]" />
                <span>{protection}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            Keys under protection
          </h3>
          {data && (
            <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
              {data.tokens.length} keys
            </span>
          )}
        </div>
        {!data || data.tokens.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--ob-text-muted)]">
            No keys are visible yet. Create an agent key or scoped key and activity
            will show up here as it happens.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
            {data.tokens.map((item) => {
              const { token, state } = item
              const disabled = busy !== null
              return (
                <li key={token.id} className="flex flex-col gap-3 px-3.5 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
                        <KeyRound size={14} className="shrink-0 text-[var(--ob-text-subtle)]" />
                        <span className="truncate">{token.name || 'Untitled key'}</span>
                        <span className="font-mono text-[11px] font-normal text-[var(--ob-text-subtle)]">
                          {token.prefix}…
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLES[state.status]}`}
                        >
                          {STATUS_LABELS[state.status]}
                        </span>
                        {state.riskScore > 0 && (
                          <span className="font-mono text-[10px] font-bold text-[var(--ob-text-subtle)]">
                            risk {state.riskScore}
                          </span>
                        )}
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--ob-text-subtle)]">
                        {itemScopeLabel(item)}
                        {token.workspaceId ? ' · workspace key' : ''}
                        {state.lastSeenAt ? ` · last seen ${new Date(state.lastSeenAt).toLocaleString()}` : ' · no activity yet'}
                      </p>
                      {state.lastIp || state.lastPath ? (
                        <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--ob-text-subtle)]">
                          {state.lastIp ? `ip ${state.lastIp}` : ''}
                          {state.lastIp && state.lastPath ? ' · ' : ''}
                          {state.lastPath ?? ''}
                        </p>
                      ) : null}
                      {state.reason && (
                        <p className="mt-1 text-[11px] font-medium text-[var(--ob-text-muted)]">
                          {state.reason}
                        </p>
                      )}
                      {state.indicators.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {state.indicators.map((indicator) => (
                            <span
                              key={indicator}
                              className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]"
                            >
                              {indicator}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  {token.status !== 'revoked' && state.status !== 'revoked' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          void runAction(`leak:${token.id}`, () =>
                            reportTokenLeak({
                              data: { id: token.id, reason: 'Reported leaked from Security Manager' },
                            }),
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-semibold text-amber-600 transition-colors hover:bg-amber-500/10 disabled:opacity-50 dark:text-amber-400"
                      >
                        <AlertTriangle size={12} />
                        Report leak
                      </button>
                      <button
                        type="button"
                        disabled={disabled || state.status === 'restricted'}
                        onClick={() =>
                          void runAction(`restrict:${token.id}`, () =>
                            restrictTokenScopes({
                              data: { id: token.id, reason: 'Restricted from Security Manager' },
                            }),
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                      >
                        <ShieldX size={12} />
                        Restrict
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          void runAction(`revoke:${token.id}`, () =>
                            revokeTokenRemotely({
                              data: { id: token.id, reason: 'Revoked remotely from Security Manager' },
                            }),
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-danger)]/40 bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                      >
                        <Zap size={12} />
                        Revoke now
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {data && (
        <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
          <h3 className="flex items-center gap-2 text-sm font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            <Zap size={15} className="text-[var(--ob-primary)]" />
            Remote control endpoints
          </h3>
          <p className="mt-1 text-xs text-[var(--ob-text-muted)]">
            Automate leak response from your own tooling with a token that has{' '}
            <code className="font-mono text-[11px]">security:write</code>. Revocations take effect
            immediately.
          </p>
          <ul className="mt-3 flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
            {data.endpoints.map((endpoint) => {
              const url = `${origin}${endpoint.path}`
              return (
                <li
                  key={`${endpoint.method}:${endpoint.path}`}
                  className="flex flex-wrap items-center gap-2 px-3 py-2.5"
                >
                  <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--ob-text-strong)]">
                    {endpoint.method}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[11px] text-[var(--ob-text-strong)]">
                      {endpoint.path}
                    </p>
                    <p className="text-[10px] text-[var(--ob-text-subtle)]">{endpoint.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(url)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    {copied === url ? <Check size={11} /> : <Copy size={11} />}
                    {copied === url ? 'Copied' : 'Copy URL'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {data && (
        <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
          <h3 className="flex items-center gap-2 text-sm font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            <Activity size={15} className="text-[var(--ob-primary)]" />
            Incident trail
          </h3>
          {data.events.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--ob-text-muted)]">No incidents recorded yet.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
              {data.events.slice(0, 30).map((event) => (
                <li key={event.id} className="flex items-start gap-3 px-3.5 py-2.5">
                  <span
                    className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                      event.severity === 'critical'
                        ? 'bg-[var(--ob-danger)]'
                        : event.severity === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-[var(--ob-primary)]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[var(--ob-text-strong)]">
                      {event.message}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-[var(--ob-text-subtle)]">
                      {event.type}
                      {event.tokenName ? ` · ${event.tokenName}` : ''}
                      {event.path ? ` · ${event.path}` : ''}
                      {event.ip ? ` · ${event.ip}` : ''} ·{' '}
                      {new Date(event.createdAt).toLocaleString()}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
