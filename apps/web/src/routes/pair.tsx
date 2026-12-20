import { staticPageHead } from '../lib/site-meta'
import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CheckCircle2, KeyRound, Loader2, Laptop, ShieldAlert, ShieldCheck } from 'lucide-react'
import { SignInButton } from '../components/auth/SignInButton'
import { AuthorizeGate } from '../components/auth/AuthorizeGate'
import { approvePairing, verifyPairing } from '../server/pairing'
import { getAuthorizeGateStatus } from '../server/authorize-gate'
import type { PairingLookupView } from '../server/pairing'
import { getCurrentSession } from '../server/session'

type PairSearch = { code?: string }

export const Route = createFileRoute('/pair')({
  head: () => staticPageHead('pair'),
  validateSearch: (search: Record<string, unknown>): PairSearch => ({
    code: typeof search.code === 'string' ? search.code : undefined,
  }),
  loader: async () => ({ signedIn: Boolean(await getCurrentSession()) }),
  component: PairPage,
})

function PairPage() {
  const { signedIn } = Route.useLoaderData()
  const { code: initialCode } = Route.useSearch()
  const [code, setCode] = useState((initialCode ?? '').toUpperCase())
  const [session, setSession] = useState<PairingLookupView | null>(null)
  const [loading, setLoading] = useState(false)
  const [deciding, setDeciding] = useState(false)
  const [done, setDone] = useState<'approved' | 'denied' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [gateOpen, setGateOpen] = useState(false)

  const lookup = async (raw: string) => {
    const clean = raw.trim().toUpperCase()
    if (!clean) return
    setLoading(true)
    setError(null)
    try {
      const found = await verifyPairing({ data: { code: clean } })
      if (found) {
        setSession(found)
      } else {
        setSession(null)
        setError('Pairing code not found or expired.')
      }
    } catch {
      setError('Could not verify that pairing code.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!initialCode) return
    let active = true
    setLoading(true)
    void verifyPairing({ data: { code: initialCode } })
      .then((found) => {
        if (!active) return
        if (found) setSession(found)
        else setError('Pairing code not found or expired.')
      })
      .catch(() => {
        if (active) setError('Could not verify that pairing code.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [initialCode])

  const submitApprove = async () => {
    if (deciding) return
    setDeciding(true)
    setError(null)
    try {
      await approvePairing({ data: { code, action: 'approve' } })
      setDone('approved')
      setGateOpen(false)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Authorization failed.'
      if (/confirm your identity/i.test(message)) {
        setGateOpen(true)
      } else {
        setError(message)
      }
    } finally {
      setDeciding(false)
    }
  }

  const decide = async (action: 'approve' | 'deny') => {
    if (deciding) return
    if (action === 'deny') {
      setDeciding(true)
      setError(null)
      try {
        await approvePairing({ data: { code, action: 'deny' } })
        setDone('denied')
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Authorization failed.')
      } finally {
        setDeciding(false)
      }
      return
    }
    if (!signedIn) {
      setError('Sign in on this browser first, then approve again.')
      return
    }
    setDeciding(true)
    setError(null)
    try {
      const status = await getAuthorizeGateStatus()
      if (!status.authenticated) {
        setError('Sign in on this browser first, then approve again.')
        return
      }
      if (!status.fresh) {
        setGateOpen(true)
        return
      }
      await approvePairing({ data: { code, action: 'approve' } })
      setDone('approved')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Authorization failed.'
      if (/confirm your identity/i.test(message)) {
        setGateOpen(true)
      } else {
        setError(message)
      }
    } finally {
      setDeciding(false)
    }
  }

  const allScopes =
    session && (session.requestedScopes.length === 0 || session.requestedScopes.length >= 20)

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]">
      <div className="w-full max-w-md rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 shadow-xl sm:p-8">
        <div className="space-y-2 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-primary)]">
            <KeyRound size={24} />
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            Authorize client pairing
          </h1>
          <p className="text-xs text-[var(--ob-text-muted)]">
            Connect a CLI, self-hosted node, or companion app to your Kylrix account.
          </p>
        </div>

        {done ? (
          <div className="mt-8 space-y-3 text-center">
            {done === 'approved' ? (
              <>
                <CheckCircle2 size={44} className="mx-auto text-[var(--ob-primary)]" />
                <h2 className="text-base font-semibold text-[var(--ob-text-strong)]">
                  Client authorized
                </h2>
                <p className="text-xs text-[var(--ob-text-muted)]">
                  The client received its access token and can continue. You can close this window.
                </p>
              </>
            ) : (
              <>
                <ShieldAlert size={44} className="mx-auto text-[var(--ob-danger)]" />
                <h2 className="text-base font-semibold text-[var(--ob-text-strong)]">
                  Pairing denied
                </h2>
                <p className="text-xs text-[var(--ob-text-muted)]">
                  The client was not authorized to access your account.
                </p>
              </>
            )}
            <Link
              to="/"
              className="mt-2 inline-flex rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Back to Kylrix
            </Link>
          </div>
        ) : !session ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void lookup(code)
            }}
            className="mt-8 space-y-4"
          >
            <div>
              <label
                htmlFor="pairing-code"
                className="mb-1.5 block text-xs font-medium text-[var(--ob-text-muted)]"
              >
                Enter your 8-character pairing code
              </label>
              <input
                id="pairing-code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                maxLength={9}
                autoComplete="one-time-code"
                className="w-full rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3 text-center font-mono text-xl uppercase tracking-widest text-[var(--ob-text-strong)] outline-none focus:border-[var(--ob-primary)]"
              />
              <p className="mt-1.5 text-center text-[10px] text-[var(--ob-text-subtle)]">
                Shown in your terminal, self-hosted sync screen, or app.
              </p>
            </div>
            <button
              type="submit"
              disabled={loading || !code.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
              {loading ? 'Verifying code…' : 'Continue'}
            </button>
          </form>
        ) : (
          <div className="mt-8 space-y-5">
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-text-muted)]">
                <Laptop size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                  {session.clientName}
                </h3>
                <p className="text-[11px] capitalize text-[var(--ob-text-subtle)]">
                  {session.clientType.replace(/_/g, ' ')}
                </p>
              </div>
              <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                {session.status}
              </span>
            </div>

            <div className="space-y-2">
              <span className="block text-[11px] font-medium text-[var(--ob-text-muted)]">
                Requested capabilities
              </span>
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
                {allScopes ? (
                  <span className="rounded-lg bg-[var(--ob-chip)] px-2.5 py-1 text-[10px] font-semibold text-[var(--ob-text-strong)]">
                    Full account and workspace access
                  </span>
                ) : (
                  session.requestedScopes.map((scope) => (
                    <span
                      key={scope}
                      className="rounded bg-[var(--ob-chip)] px-2 py-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]"
                    >
                      {scope}
                    </span>
                  ))
                )}
              </div>
            </div>

            {signedIn ? (
              <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-2 text-center text-[11px] text-[var(--ob-text-subtle)]">
                You are signed in and authorizing this client.
              </p>
            ) : (
              <SignInButton
                label="Not signed in. Sign in to authorize this client."
                className="block w-full rounded-xl border border-[var(--ob-warning,var(--ob-border))] bg-[var(--ob-chip)] p-2 text-center text-[11px] font-medium text-[var(--ob-text-strong)] hover:opacity-90"
              />
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={deciding}
                onClick={() => void decide('deny')}
                className="flex-1 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft,var(--ob-chip))] py-2.5 text-center text-xs font-semibold text-[var(--ob-danger)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Deny
              </button>
              <button
                type="button"
                disabled={deciding}
                onClick={() => void decide('approve')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] py-2.5 text-center text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {deciding ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                {deciding ? 'Authorizing…' : 'Authorize'}
              </button>
            </div>
          </div>
        )}

        {error && <p className="mt-3 text-center text-xs text-[var(--ob-danger)]">{error}</p>}
      </div>
      <AuthorizeGate
        open={gateOpen}
        clientName={session?.clientName}
        onClose={() => setGateOpen(false)}
        onVerified={() => {
          setGateOpen(false)
          void submitApprove()
        }}
      />
    </main>
  )
}
