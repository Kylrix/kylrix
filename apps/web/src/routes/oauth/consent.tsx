import { staticPageHead } from '../../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { ChevronDown, ChevronUp, Loader2, ShieldCheck, ShieldX, UserCheck } from 'lucide-react'
import { Logo } from '../../components/brand/Logo'
import { SignInButton } from '../../components/auth/SignInButton'
import { AuthorizeGate } from '../../components/auth/AuthorizeGate'
import { authClient } from '../../lib/auth-client'
import { getAuthorizeGateStatus } from '../../server/authorize-gate'

type ConsentSearch = {
  client_id?: string
  clientId?: string
  scope?: string
  prompt?: string
}

export const Route = createFileRoute('/oauth/consent')({
  head: () => staticPageHead('consent'),
  validateSearch: (search: Record<string, unknown>): ConsentSearch => ({
    client_id: typeof search.client_id === 'string' ? search.client_id : undefined,
    clientId: typeof search.clientId === 'string' ? search.clientId : undefined,
    scope: typeof search.scope === 'string' ? search.scope : undefined,
    prompt: typeof search.prompt === 'string' ? search.prompt : undefined,
  }),
  component: ConsentPage,
})

const LOCKED_SCOPES = new Set([
  'openid',
  'profile',
  'email',
  'offline_access',
  'phone',
  'ACCESS_VIEW_MANAGE_MCP_CONTENT',
  'SHARE_THROUGH_MCP_CONVERSATION_INFO',
  'TRIGGER_TOOLS_AND_FUNCTION',
])

const SCOPE_LABELS: Record<string, string> = {
  'notes:read': 'Read your ideas',
  'notes:write': 'Create and edit ideas',
  'goals:read': 'Read your goals',
  'goals:write': 'Create and edit goals',
  'forms:read': 'Read your forms',
  'forms:write': 'Create and edit forms',
  'events:read': 'Read your events',
  'events:write': 'Create and edit events',
  'flows:read': 'Read your flows',
  'flows:write': 'Create and edit flows',
  'flows:install': 'Install flows',
  'vault:read': 'Read vault item metadata',
  'vault:write': 'Change vault items',
  'workspaces:read': 'Read your workspaces',
  'workspaces:write': 'Change your workspaces',
  'collaborators:read': 'Read collaborators, invites, and scoped keys',
  'collaborators:write': 'Invite, remove collaborators, and manage scoped keys',
  'security:read': 'Read Security Manager status and incidents',
  'security:write': 'Restrict, report, or remotely revoke keys',
  'chats:read': 'Read chats',
  'chats:write': 'Send chats',
  'agents:read': 'Read agent sessions',
  'agents:write': 'Write agent sessions',
  'agents:harness': 'Run agent harness actions',
  'agents:provision': 'Provision agent workspaces',
  'moments:read': 'Read shared moments',
  'moments:write': 'Create and change moments',
  'objects:read': 'Read workspace objects',
  'objects:write': 'Change workspace objects',
  'trash:read': 'Read trashed items',
  'trash:write': 'Restore or permanently delete trashed items',
  'tags:read': 'Read tags',
  'tags:write': 'Change tags',
  'pats:read': 'List access tokens',
  'pats:write': 'Create or revoke access tokens',
  'tools:execute': 'Run tools on your behalf',
  'billing:read': 'Read your plan and billing',
  'billing:write': 'Create checkouts and change your plan',
  ACCESS_VIEW_MANAGE_MCP_CONTENT: 'View and manage your workspace content',
  SHARE_THROUGH_MCP_CONVERSATION_INFO: 'Share conversation context with enabled tools',
  TRIGGER_TOOLS_AND_FUNCTION: 'Run Kylrix tools and actions on your behalf',
}

function scopeLabel(scope: string): string {
  if (scope === 'openid' || scope === 'profile') return 'Confirm who you are'
  if (scope === 'email') return 'Share your email address'
  if (scope === 'offline_access') return 'Stay connected when you are away'
  if (scope === 'phone') return 'Share your phone number'
  return SCOPE_LABELS[scope] ?? scope.replace(/[:_]/g, ' ')
}

type ConsentRequest = { clientId: string; scopes: string[] }

function ConsentPage() {
  const search = Route.useSearch()
  const { data: session, isPending: sessionPending } = authClient.useSession()

  const clientId = search.client_id || search.clientId || ''
  const scopes = useMemo(
    () => (search.scope || 'openid profile email').split(/\s+/).filter(Boolean),
    [search.scope],
  )

  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [request, setRequest] = useState<ConsentRequest | null>(null)
  const [selected, setSelected] = useState<string[]>(scopes)
  const [showAllScopes, setShowAllScopes] = useState(false)
  const [app, setApp] = useState<{ name: string; tagline: string; logoUri: string } | null>(null)
  const [gateOpen, setGateOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<'continue' | 'consent' | null>(null)
  const [pendingConsentScope, setPendingConsentScope] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (sessionPending) return
    setSelected(scopes)
  }, [scopes, sessionPending])

  useEffect(() => {
    if (sessionPending || !session?.user?.id) return
    let active = true
    void getAuthorizeGateStatus()
      .then((status) => {
        if (!active) return
        if (status.authenticated && !status.fresh) {
          setPendingAction('continue')
          setGateOpen(true)
        }
      })
      .catch(() => {
        // The consent endpoint enforces freshness if this check cannot run.
      })
    return () => {
      active = false
    }
  }, [sessionPending, session?.user?.id])

  useEffect(() => {
    if (sessionPending) return
    if (!clientId) {
      setError('This permission request is incomplete. Open it again from the app.')
      setLoading(false)
      return
    }
    if (!session) {
      setLoading(false)
      return
    }
    const job = { cancelled: false }
    setLoading(true)
    setError(null)
    void (async () => {
      const meta = { name: 'Unnamed app', tagline: 'Connected app', logoUri: '' }
      try {
        const res = await fetch(
          `/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`,
          { credentials: 'include' },
        )
        if (res.ok) {
          const data = await res.json().catch(() => null)
          const name = data?.client_name || data?.name
          const uri = data?.client_uri || data?.uri
          const logo = data?.logo_uri || data?.icon
          if (name) meta.name = String(name)
          if (uri) meta.tagline = String(uri)
          if (logo) meta.logoUri = String(logo)
        }
      } catch {
        // Metadata is cosmetic; continue with defaults.
      }
      if (job.cancelled) return
      setApp(meta)
      setRequest({ clientId, scopes })
      setSelected(scopes)
      setLoading(false)
    })()
    return () => {
      job.cancelled = true
    }
  }, [clientId, scopes, session, sessionPending])

  const toggleScope = (scope: string) => {
    if (LOCKED_SCOPES.has(scope)) return
    setSelected((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope],
    )
  }

  const submitConsent = async (accept: boolean, scope?: string) => {
    setActing(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/oauth2/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accept,
          ...(scope ? { scope } : {}),
          oauth_query: window.location.search,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const failure = new Error(
          data?.message || data?.error_description || 'Consent processing failed',
        ) as Error & { code?: string }
        failure.code = typeof data?.error === 'string' ? data.error : undefined
        throw failure
      }
      const redirect = data?.redirect_uri || data?.redirectUrl || data?.url
      if (redirect) {
        window.location.assign(redirect)
        return
      }
      throw new Error(data?.message || data?.error_description || 'Consent processing failed')
    } catch (caught) {
      const failure = caught as Error & { code?: string }
      if (failure?.code === 'authorize_gate_required' && accept) {
        setPendingAction('consent')
        setPendingConsentScope(scope)
        setGateOpen(true)
        setActing(false)
        return
      }
      setError(failure instanceof Error ? failure.message : 'Could not process this request')
      setActing(false)
    }
  }

  const continueOAuth = async () => {
    setActing(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/oauth2/continue', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postLogin: true,
          oauth_query: window.location.search,
        }),
      })
      const data = (await res.json().catch(() => null)) as
        | { url?: string; redirect_uri?: string; redirectUrl?: string; message?: string; error_description?: string }
        | null
      const redirect = data?.url || data?.redirect_uri || data?.redirectUrl
      if (res.ok && redirect) {
        window.location.assign(redirect)
        return
      }
      throw new Error(
        data?.message || data?.error_description || 'Could not continue authorization.',
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not continue authorization.')
      setActing(false)
    }
  }

  const approve = async () => {
    if (acting) return
    const locked = scopes.filter((scope) => LOCKED_SCOPES.has(scope))
    const optional = selected.filter((scope) => !LOCKED_SCOPES.has(scope))
    const fullScope = Array.from(new Set([...locked, ...optional])).join(' ')
    setActing(true)
    setError(null)
    try {
      const gate = await getAuthorizeGateStatus()
      if (!gate.authenticated) {
        setError('Sign in to continue.')
        setActing(false)
        return
      }
      if (!gate.fresh) {
        setActing(false)
        setPendingAction('consent')
        setPendingConsentScope(fullScope)
        setGateOpen(true)
        return
      }
    } catch {
      // Let the consent endpoint enforce freshness if this check fails.
    }
    setActing(false)
    await submitConsent(true, fullScope)
  }

  const handleGateVerified = () => {
    const action = pendingAction
    const scope = pendingConsentScope
    setGateOpen(false)
    setPendingAction(null)
    setPendingConsentScope(undefined)
    if (action === 'consent') {
      if (scope) void submitConsent(true, scope)
      else void approve()
      return
    }
    void continueOAuth()
  }

  const cancelGate = () => {
    setGateOpen(false)
    setPendingAction(null)
    setPendingConsentScope(undefined)
  }

  const appName = app?.name.trim() || 'this app'
  const primaryScopes = scopes.slice(0, 6)
  const visibleScopes = showAllScopes ? scopes : primaryScopes
  const hasMoreScopes = scopes.length > primaryScopes.length
  const accountLabel = session?.user.name || session?.user.email || ''

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
        <div className="flex items-center justify-between">
          <Logo size={24} to="/" />
        </div>
        <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-text-subtle)]">
          Sign in with Kylrix
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          Allow {appName}?
        </h1>
        {app?.tagline ? (
          <p className="mt-1 break-words text-sm text-[var(--ob-text-muted)]">{app.tagline}</p>
        ) : (
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            This app wants permission to use your Kylrix account.
          </p>
        )}

        {app?.logoUri ? (
          <img
            src={app.logoUri}
            alt=""
            className="mt-4 h-14 w-14 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] object-cover"
          />
        ) : null}

        {loading || sessionPending ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--ob-text-muted)]">
            <Loader2 size={18} className="animate-spin" />
            Loading request…
          </div>
        ) : !session ? (
          <div className="mt-5 space-y-3">
            <p className="text-sm text-[var(--ob-text-muted)]">
              Sign in to continue. You will return here to review permissions.
            </p>
            <SignInButton className="w-full rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)]" />
          </div>
        ) : error ? (
          <div className="mt-5 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-4 py-3 text-sm text-[var(--ob-danger)]">
            {error}
          </div>
        ) : request ? (
          <>
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-primary)]">
                  <UserCheck size={15} />
                </span>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                    Signed in as
                  </span>
                  <span className="block truncate text-xs font-semibold text-[var(--ob-text-strong)]">
                    {accountLabel || 'Your account'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                  Permissions
                </p>
                <span className="text-[10px] text-[var(--ob-text-subtle)]">
                  {request.scopes.length} requested
                </span>
              </div>
              <ul className="space-y-2">
                {visibleScopes.map((scope) => {
                  const locked = LOCKED_SCOPES.has(scope)
                  const on = selected.includes(scope)
                  return (
                    <li key={scope}>
                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 ${
                          on
                            ? 'border-[var(--ob-primary)]/40 bg-[var(--ob-chip)]'
                            : 'border-[var(--ob-border)] bg-[var(--ob-canvas)]'
                        } ${locked ? 'cursor-default opacity-90' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-1 accent-[var(--ob-primary)]"
                          checked={on}
                          disabled={locked || acting}
                          onChange={() => toggleScope(scope)}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-[var(--ob-text-strong)]">
                            {scopeLabel(scope)}
                          </span>
                          <span className="block font-mono text-[11px] text-[var(--ob-text-subtle)]">
                            {scope}
                          </span>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              {hasMoreScopes && (
                <button
                  type="button"
                  onClick={() => setShowAllScopes((value) => !value)}
                  aria-expanded={showAllScopes}
                  className="inline-flex items-center gap-1.5 px-1 py-1 text-xs font-semibold text-[var(--ob-primary)] hover:underline"
                >
                  {showAllScopes ? (
                    <>
                      Show fewer permissions
                      <ChevronUp size={14} />
                    </>
                  ) : (
                    <>
                      Show all {scopes.length} permissions
                      <ChevronDown size={14} />
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={acting}
                onClick={() => void submitConsent(false)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] py-2.5 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-40"
              >
                <ShieldX size={16} />
                Deny
              </button>
              <button
                type="button"
                disabled={acting || gateOpen || selected.length === 0}
                onClick={() => void approve()}
                className="inline-flex min-w-0 items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <ShieldCheck size={16} className="shrink-0" />
                <span className="min-w-0 truncate">Allow {appName}</span>
              </button>
            </div>
          </>
        ) : (
          <p className="mt-6 text-center text-sm text-[var(--ob-text-muted)]">Nothing to review.</p>
        )}
      </div>
      <AuthorizeGate
        open={gateOpen}
        clientName={app?.name}
        onClose={cancelGate}
        onVerified={handleGateVerified}
      />
    </main>
  )
}
