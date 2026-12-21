import { useEffect, useState } from 'react'
import {
  AppWindow,
  Globe,
  KeyRound,
  Plus,
  ShieldAlert,
  Smartphone,
  Terminal,
} from 'lucide-react'
import type { OAuthClientKind, OAuthClientSummary } from '../../server/oauth-clients'
import { OAUTH_CLIENT_TYPES, oauthClientTypeOption } from './oauth-client-config'
import {
  CreateOAuthClientSidebar,
  ManageOAuthClientSidebar,
} from './OAuthClientSidebars'

function KindIcon({ kind, size = 15 }: { kind: OAuthClientKind; size?: number }) {
  if (kind === 'native') return <Smartphone size={size} />
  if (kind === 'spa') return <AppWindow size={size} />
  return <Globe size={size} />
}

function formatIssuedDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function withoutSecret(client: OAuthClientSummary): OAuthClientSummary {
  return {
    clientId: client.clientId,
    name: client.name,
    uri: client.uri,
    redirectUris: client.redirectUris,
    scopes: client.scopes,
    applicationType: client.applicationType,
    tokenEndpointAuthMethod: client.tokenEndpointAuthMethod,
    kind: client.kind,
    isPublic: client.isPublic,
    grantTypes: client.grantTypes,
    createdAt: client.createdAt,
  }
}

export function OAuthClientsSettings({
  initialClients,
  onClientsChange,
}: {
  initialClients: OAuthClientSummary[]
  onClientsChange?: (clients: OAuthClientSummary[]) => void
}) {
  const [clients, setClients] = useState(initialClients)
  useEffect(() => {
    setClients(initialClients)
  }, [initialClients])
  const [createOpen, setCreateOpen] = useState(false)
  const [manageClientId, setManageClientId] = useState<string | null>(null)

  const manageClient =
    clients.find((client) => client.clientId === manageClientId) ?? null

  const upsertClient = (next: OAuthClientSummary) => {
    const summary = withoutSecret(next)
    const updated = clients.some((client) => client.clientId === summary.clientId)
      ? clients.map((client) => (client.clientId === summary.clientId ? summary : client))
      : [summary, ...clients]
    setClients(updated)
    onClientsChange?.(updated)
  }

  return (
    <>
      <section className="rounded-[26px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              style={{
                color: 'var(--ob-tone-indigo-soft)',
                backgroundColor:
                  'color-mix(in srgb, var(--ob-tone-indigo) 14%, var(--ob-surface))',
                borderColor:
                  'color-mix(in srgb, var(--ob-tone-indigo) 32%, transparent)',
              }}
            >
              <Terminal size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                OAuth clients
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-[var(--ob-text-muted)]">
                Create OAuth clients so independent third-party apps — mobile apps, desktop apps,
                CLIs, browser apps, or your own servers — can sign in with Kylrix and access your
                account with the scopes you choose.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
          >
            <Plus size={13} />
            New OAuth client
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-tone-amber)]/35 bg-[var(--ob-tone-amber)]/10 px-4 py-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={15} className="mt-0.5 shrink-0 text-[var(--ob-tone-amber)]" />
            <div>
              <p className="text-xs font-bold text-[var(--ob-text-strong)]">
                For independent third-party apps — no Kylrix branding
              </p>
              <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
                Do not name your app “Kylrix”, use the Kylrix name or logo, or imply that your app
                is affiliated with, endorsed by, or operated by Kylrix. You will confirm this
                before a client is created.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          {OAUTH_CLIENT_TYPES.map((option) => (
            <div
              key={option.value}
              className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                  <KindIcon kind={option.value} size={14} />
                </span>
                <p className="text-xs font-bold text-[var(--ob-text-strong)]">{option.label}</p>
              </div>
              <p className="mt-2 text-[11px] leading-4 font-semibold text-[var(--ob-text-muted)]">
                {option.summary}
              </p>
              <p className="mt-1 text-[11px] leading-4 text-[var(--ob-text-subtle)]">
                {option.detail}
              </p>
            </div>
          ))}
        </div>

        {clients.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-5">
            <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
              No OAuth clients yet
            </p>
            <p className="mt-1 max-w-xl text-xs leading-5 text-[var(--ob-text-muted)]">
              Generate a client ID and, for confidential web apps, a client secret. Public clients
              for mobile, desktop, CLI, and single-page apps use PKCE and never ship a secret.
            </p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <KeyRound size={13} />
              Create your first OAuth client
            </button>
          </div>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {clients.map((client) => {
              const typeOption = oauthClientTypeOption(client.kind)
              const issued = formatIssuedDate(client.createdAt)
              const metaParts = [
                `${client.redirectUris.length} redirect URI${client.redirectUris.length === 1 ? '' : 's'}`,
                `${client.scopes.length} scope${client.scopes.length === 1 ? '' : 's'}`,
                issued ? `Issued ${issued}` : null,
              ].filter(Boolean)
              return (
                <li
                  key={client.clientId}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                    <KindIcon kind={client.kind} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                        {client.name}
                      </p>
                      <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ob-text-subtle)]">
                        {typeOption.label}
                      </span>
                      <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ob-text-subtle)]">
                        {client.isPublic ? 'Public · PKCE' : 'Confidential'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--ob-text-subtle)]">
                      {client.clientId}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--ob-text-subtle)]">
                      {metaParts.join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManageClientId(client.clientId)}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text-strong)]"
                  >
                    Manage
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <CreateOAuthClientSidebar
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(client) => {
          upsertClient(client)
        }}
      />

      <ManageOAuthClientSidebar
        key={manageClientId ?? 'none'}
        client={manageClient}
        onClose={() => setManageClientId(null)}
        onUpdated={upsertClient}
        onDeleted={(clientId) => {
          const updated = clients.filter((client) => client.clientId !== clientId)
          setClients(updated)
          onClientsChange?.(updated)
          setManageClientId(null)
        }}
      />
    </>
  )
}
