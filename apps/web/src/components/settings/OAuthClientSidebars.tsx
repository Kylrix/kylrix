import { useEffect, useState } from 'react'
import {
  AppWindow,
  Check,
  Copy,
  Globe,
  KeyRound,
  Loader2,
  RotateCw,
  ShieldAlert,
  Smartphone,
  Trash2,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SIDEBAR_TEXTAREA,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import type {
  CreatedOAuthClient,
  OAuthClientKind,
  OAuthClientSummary,
} from '../../server/oauth-clients'
import {
  createOAuthClient,
  deleteOAuthClient,
  rotateOAuthClientSecret,
  updateOAuthClient,
} from '../../server/oauth-clients'
import {
  DEFAULT_OAUTH_SCOPES,
  OAUTH_CLIENT_TYPES,
  OAUTH_SCOPE_OPTIONS,
  isValidAbsoluteUri,
  oauthClientTypeOption,
  oauthScopeLabel,
  parseRedirectUriLines,
} from './oauth-client-config'

const ACCENT = '#6366F1'

function ClientKindIcon({ kind, size = 15 }: { kind: OAuthClientKind; size?: number }) {
  if (kind === 'native') return <Smartphone size={size} />
  if (kind === 'spa') return <AppWindow size={size} />
  return <Globe size={size} />
}

function CopyBlock({
  label,
  value,
  copyLabel = 'Copy',
}: {
  label: string
  value: string
  copyLabel?: string
}) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      // clipboard may be unavailable
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <SidebarLabel>{label}</SidebarLabel>
      <div className="flex items-stretch gap-2">
        <code className="min-w-0 flex-1 break-all rounded-xl border border-white/[0.12] bg-[var(--ob-surface)] px-3 py-2.5 font-mono text-xs leading-5 text-white select-all">
          {value}
        </code>
        <SidebarGhostButton onClick={() => void copy()} className="shrink-0">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? 'Copied' : copyLabel}
        </SidebarGhostButton>
      </div>
    </div>
  )
}

function ScopePicker({
  selected,
  onToggle,
  disabled,
}: {
  selected: string[]
  onToggle: (scope: string) => void
  disabled?: boolean
}) {
  const groups: Array<{ key: 'identity' | 'api'; title: string }> = [
    { key: 'identity', title: 'Sign-in and identity' },
    { key: 'api', title: 'Kylrix API access' },
  ]
  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <div key={group.key} className="flex flex-col gap-1.5">
          <SidebarLabel>{group.title}</SidebarLabel>
          <div className="flex flex-wrap gap-1.5">
            {OAUTH_SCOPE_OPTIONS.filter((option) => option.group === group.key).map((option) => {
              const active = selected.includes(option.value)
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => onToggle(option.value)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                      : 'border-white/10 bg-[var(--ob-surface)] text-white/60 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function validateClientFields(input: {
  name: string
  kind: OAuthClientKind
  homepageUrl: string
  redirectUris: string[]
  scopes: string[]
}): string | null {
  if (!input.name.trim()) return 'Add an app name'
  if (input.homepageUrl.trim() && !isValidAbsoluteUri(input.homepageUrl.trim())) {
    return 'Homepage URL must be a valid absolute URL'
  }
  if (input.redirectUris.length === 0) return 'Add at least one redirect URI'
  if (input.redirectUris.some((uri) => !isValidAbsoluteUri(uri))) {
    return 'Every redirect URI must be a valid absolute URI'
  }
  if (
    (input.kind === 'web' || input.kind === 'spa') &&
    input.redirectUris.some((uri) => new URL(uri).protocol !== 'https:')
  ) {
    return 'Web and single-page apps require HTTPS redirect URIs'
  }
  if (input.kind === 'native') {
    for (const uri of input.redirectUris) {
      const url = new URL(uri)
      if (
        url.protocol === 'http:' &&
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
      ) {
        return 'Native apps may use http only on localhost, 127.0.0.1, or [::1]'
      }
    }
  }
  if (input.scopes.length === 0) return 'Select at least one scope'
  return null
}

export function CreateOAuthClientSidebar({
  open,
  defaultKind = 'web',
  onClose,
  onCreated,
}: {
  open: boolean
  defaultKind?: OAuthClientKind
  onClose: () => void
  onCreated: (client: CreatedOAuthClient) => void | Promise<void>
}) {
  useSidebarPanel(open, {
    key: 'create-oauth-client',
    width: 480,
    presentation: 'bottom',
    mobileHeight: 84,
    onClose,
    render: (api) => (
      <CreateOAuthClientContent
        api={api}
        defaultKind={defaultKind}
        onCreated={onCreated}
      />
    ),
  })
  return null
}

function CreateOAuthClientContent({
  api,
  defaultKind,
  onCreated,
}: {
  api: SidebarLayerApi
  defaultKind: OAuthClientKind
  onCreated: (client: CreatedOAuthClient) => void | Promise<void>
}) {
  const [step, setStep] = useState<'details' | 'confirm' | 'created'>('details')
  const [kind, setKind] = useState<OAuthClientKind>(defaultKind)
  const [name, setName] = useState('')
  const [homepageUrl, setHomepageUrl] = useState('')
  const [redirectText, setRedirectText] = useState('')
  const [scopes, setScopes] = useState<string[]>(DEFAULT_OAUTH_SCOPES)
  const [confirmed, setConfirmed] = useState(false)
  const [created, setCreated] = useState<CreatedOAuthClient | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const typeOption = oauthClientTypeOption(kind)
  const redirectUris = parseRedirectUriLines(redirectText)
  const validationError = validateClientFields({
    name,
    kind,
    homepageUrl,
    redirectUris,
    scopes,
  })

  const toggleScope = (scope: string) => {
    setScopes((current) =>
      current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope],
    )
  }

  const goToConfirm = () => {
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    setStep('confirm')
  }

  const create = async () => {
    if (busy || !confirmed) return
    setBusy(true)
    setError(null)
    try {
      const result = await createOAuthClient({
        data: {
          name: name.trim(),
          kind,
          homepageUrl: homepageUrl.trim(),
          redirectUris,
          scopes,
        },
      })
      setCreated(result)
      setStep('created')
      await onCreated(result)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the OAuth client')
    } finally {
      setBusy(false)
    }
  }

  if (step === 'created' && created) {
    return (
      <SidebarFrame
        icon={<KeyRound size={15} />}
        accent={ACCENT}
        title="OAuth client created"
        subtitle="Save the credentials now — the secret is shown once"
        onClose={() => api.close()}
        footer={
          <SidebarPrimaryButton onClick={() => api.close()} accent={ACCENT} className="w-full">
            Done
          </SidebarPrimaryButton>
        }
      >
        <div className="flex flex-col gap-4">
          <SidebarCard className="border-[#6366F1]/25">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[var(--ob-canvas)] text-white">
                <ClientKindIcon kind={created.kind} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-white">{created.name}</p>
                <p className="mt-0.5 text-xs leading-5 font-medium text-white/60">
                  {oauthClientTypeOption(created.kind).label}
                </p>
              </div>
            </div>
          </SidebarCard>

          {created.clientSecret ? (
            <SidebarCard className="border-amber-500/25">
              <p className="text-xs leading-5 font-medium text-amber-300">
                The client secret is shown once. Store it on your server now — you can rotate it
                later, but you cannot view this value again.
              </p>
            </SidebarCard>
          ) : (
            <SidebarCard>
              <p className="text-xs leading-5 font-medium text-white/60">
                This is a public client, so there is no client secret. Authenticate with PKCE from
                your app.
              </p>
            </SidebarCard>
          )}

          <CopyBlock label="Client ID" value={created.clientId} />
          {created.clientSecret && (
            <CopyBlock label="Client secret" value={created.clientSecret} copyLabel="Copy secret" />
          )}

          <CopyBlock
            label="Discovery URL"
            value={`${origin || 'https://kylrix.space'}/.well-known/openid-configuration`}
          />

          <div className="flex flex-col gap-1.5">
            <SidebarLabel>Redirect URIs</SidebarLabel>
            <div className="flex flex-col gap-1">
              {created.redirectUris.map((uri) => (
                <code
                  key={uri}
                  className="break-all rounded-lg border border-white/[0.08] bg-[var(--ob-surface)] px-2.5 py-2 font-mono text-[11px] leading-4 text-white"
                >
                  {uri}
                </code>
              ))}
            </div>
          </div>
        </div>
      </SidebarFrame>
    )
  }

  if (step === 'confirm') {
    return (
      <SidebarFrame
        icon={<ShieldAlert size={15} />}
        accent={ACCENT}
        title="Confirm third-party client"
        subtitle="Review and acknowledge before creating the OAuth client"
        onBack={() => {
          setError(null)
          setStep('details')
        }}
        onClose={() => api.close()}
        footer={
          <div className="flex items-center gap-2">
            <SidebarGhostButton
              onClick={() => {
                setError(null)
                setStep('details')
              }}
              disabled={busy}
              className="flex-1"
            >
              Back
            </SidebarGhostButton>
            <SidebarPrimaryButton
              onClick={() => void create()}
              disabled={busy || !confirmed}
              accent={ACCENT}
              className="flex-[1.4]"
            >
              {busy ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Creating…
                </>
              ) : (
                'Create client'
              )}
            </SidebarPrimaryButton>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <SidebarCard className="border-amber-500/25">
            <div className="flex items-start gap-2.5">
              <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-300" />
              <div className="flex flex-col gap-2">
                <p className="text-xs leading-5 font-extrabold text-amber-300">
                  Do not use Kylrix branding for third-party apps
                </p>
                <p className="text-xs leading-5 font-medium text-white/60">
                  This OAuth client is for an independent third-party app built by you or your
                  team. Do not name your app “Kylrix”, do not use the Kylrix name, logo, or icons,
                  and do not imply your app is affiliated with, endorsed by, or operated by Kylrix.
                  Your sign-in screen must make it clear that users are authorizing your app.
                </p>
              </div>
            </div>
          </SidebarCard>

          <SidebarCard>
            <div className="flex flex-col gap-3">
              <SummaryRow label="App name" value={name.trim()} />
              <SummaryRow label="Client type" value={typeOption.label} />
              <SummaryRow label="Homepage" value={homepageUrl.trim() || 'None'} />
              <SummaryRow
                label="Redirect URIs"
                value={redirectUris.length === 1 ? redirectUris[0] : `${redirectUris.length} URIs`}
              />
              <SummaryRow
                label="Scopes"
                value={scopes.map((scope) => oauthScopeLabel(scope)).join(', ')}
              />
            </div>
          </SidebarCard>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-[var(--ob-surface)] p-3">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#6366F1]"
            />
            <span className="text-xs leading-5 font-bold text-white">
              I confirm this OAuth client is for an independent third-party app and will not use
              the Kylrix name, logo, or branding, or imply affiliation with Kylrix.
            </span>
          </label>

          {error && (
            <p className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300">
              {error}
            </p>
          )}
        </div>
      </SidebarFrame>
    )
  }

  return (
    <SidebarFrame
      icon={<KeyRound size={15} />}
      accent={ACCENT}
      title="New OAuth client"
      subtitle="Build a third-party app that signs in with Kylrix"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={goToConfirm}
            disabled={busy || Boolean(validationError)}
            accent={ACCENT}
            className="flex-[1.4]"
          >
            Review and confirm
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          goToConfirm()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>App name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            placeholder="Acme Mobile"
            maxLength={120}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <SidebarLabel>Client type</SidebarLabel>
          <div className="flex flex-col gap-2">
            {OAUTH_CLIENT_TYPES.map((option) => {
              const active = option.value === kind
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setKind(option.value)
                    setError(null)
                  }}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[#6366F1]/50 bg-[#6366F1]/10'
                      : 'border-white/10 bg-[var(--ob-surface)] hover:border-white/20'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                      active
                        ? 'border-[#6366F1]/40 bg-[#6366F1]/15 text-[#A5B4FC]'
                        : 'border-white/10 bg-[var(--ob-canvas)] text-white/60'
                    }`}
                  >
                    <ClientKindIcon kind={option.value} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-white">{option.label}</p>
                      {active && <Check size={14} className="shrink-0 text-[#A5B4FC]" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-4 font-bold text-white/60">
                      {option.summary}
                    </p>
                    <p className="mt-1 text-[11px] leading-4 font-medium text-white/60">
                      {option.detail}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
          <p className="text-[11px] leading-4 font-medium text-white/60">
            Pick the type that matches where your app runs. Public clients have no secret and use
            PKCE; confidential web apps keep their secret on a server.
          </p>
        </div>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Homepage URL (optional)</SidebarLabel>
          <input
            value={homepageUrl}
            onChange={(event) => {
              setHomepageUrl(event.target.value)
              setError(null)
            }}
            placeholder="https://yourapp.example.com"
            className={SIDEBAR_INPUT}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Redirect URIs</SidebarLabel>
          <textarea
            value={redirectText}
            onChange={(event) => {
              setRedirectText(event.target.value)
              setError(null)
            }}
            placeholder={typeOption.redirectPlaceholder}
            rows={3}
            className={`${SIDEBAR_TEXTAREA} font-mono text-xs`}
          />
          <p className="text-[11px] leading-4 font-medium text-white/60">
            One URI per line. {typeOption.redirectHint}
          </p>
        </label>

        <ScopePicker
          selected={scopes}
          onToggle={(scope) => {
            toggleScope(scope)
            setError(null)
          }}
          disabled={busy}
        />

        {error && (
          <p className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-black tracking-[0.12em] text-white/60 uppercase">
        {label}
      </span>
      <span className="break-words text-xs leading-5 font-bold text-white">{value}</span>
    </div>
  )
}

export function ManageOAuthClientSidebar({
  client,
  onClose,
  onUpdated,
  onDeleted,
}: {
  client: OAuthClientSummary | null
  onClose: () => void
  onUpdated: (client: OAuthClientSummary) => void | Promise<void>
  onDeleted: (clientId: string) => void | Promise<void>
}) {
  useSidebarPanel(Boolean(client), {
    key: 'manage-oauth-client',
    width: 480,
    presentation: 'bottom',
    mobileHeight: 84,
    onClose,
    render: (api) =>
      client ? (
        <ManageOAuthClientContent
          api={api}
          client={client}
          onUpdated={onUpdated}
          onDeleted={onDeleted}
        />
      ) : null,
  })
  return null
}

function ManageOAuthClientContent({
  api,
  client,
  onUpdated,
  onDeleted,
}: {
  api: SidebarLayerApi
  client: OAuthClientSummary
  onUpdated: (client: OAuthClientSummary) => void | Promise<void>
  onDeleted: (clientId: string) => void | Promise<void>
}) {
  const [name, setName] = useState(client.name)
  const [homepageUrl, setHomepageUrl] = useState(client.uri ?? '')
  const [redirectText, setRedirectText] = useState(client.redirectUris.join('\n'))
  const [scopes, setScopes] = useState<string[]>(client.scopes)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [rotated, setRotated] = useState<CreatedOAuthClient | null>(null)
  const [confirmRotate, setConfirmRotate] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const typeOption = oauthClientTypeOption(client.kind)
  const redirectUris = parseRedirectUriLines(redirectText)
  const validationError = validateClientFields({
    name,
    kind: client.kind,
    homepageUrl,
    redirectUris,
    scopes,
  })

  const toggleScope = (scope: string) => {
    setScopes((current) =>
      current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope],
    )
    setNotice(null)
  }

  const save = async () => {
    if (busy || validationError) {
      if (validationError) setError(validationError)
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const updated = await updateOAuthClient({
        data: {
          clientId: client.clientId,
          name: name.trim(),
          kind: client.kind,
          homepageUrl: homepageUrl.trim(),
          redirectUris,
          scopes,
        },
      })
      setNotice('Changes saved')
      await onUpdated(updated)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the OAuth client')
    } finally {
      setBusy(false)
    }
  }

  const rotateSecret = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await rotateOAuthClientSecret({
        data: { clientId: client.clientId },
      })
      setRotated(result)
      setConfirmRotate(false)
      await onUpdated(result)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not rotate the client secret')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteOAuthClient({ data: { clientId: client.clientId } })
      await onDeleted(client.clientId)
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the OAuth client')
      setBusy(false)
    }
  }

  if (rotated?.clientSecret) {
    return (
      <SidebarFrame
        icon={<RotateCw size={15} />}
        accent={ACCENT}
        title="Client secret rotated"
        subtitle="Copy the new secret now — it will not be shown again"
        onClose={() => api.close()}
        footer={
          <SidebarPrimaryButton
            onClick={() => setRotated(null)}
            accent={ACCENT}
            className="w-full"
          >
            I saved the new secret
          </SidebarPrimaryButton>
        }
      >
        <div className="flex flex-col gap-4">
          <SidebarCard className="border-amber-500/25">
            <p className="text-xs leading-5 font-medium text-amber-300">
              The previous secret no longer works. Update your server configuration with the new
              secret before closing this panel.
            </p>
          </SidebarCard>
          <CopyBlock label="Client ID" value={client.clientId} />
          <CopyBlock
            label="New client secret"
            value={rotated.clientSecret}
            copyLabel="Copy secret"
          />
        </div>
      </SidebarFrame>
    )
  }

  return (
    <SidebarFrame
      icon={<ClientKindIcon kind={client.kind} />}
      accent={ACCENT}
      title={client.name}
      subtitle={`${typeOption.label} · ${client.isPublic ? 'Public client (PKCE)' : 'Confidential client'}`}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Close
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void save()}
            disabled={busy || Boolean(validationError)}
            accent={ACCENT}
            className="flex-[1.4]"
          >
            {busy ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Saving…
              </>
            ) : (
              'Save changes'
            )}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <CopyBlock label="Client ID" value={client.clientId} />

        <SidebarCard>
          <p className="text-xs leading-5 font-medium text-white/60">
            {client.isPublic
              ? 'This public client has no secret. Use PKCE in your app and never embed credentials in client code.'
              : 'This confidential client authenticates with a secret. Keep the secret on your server only.'}
          </p>
        </SidebarCard>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>App name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setNotice(null)
              setError(null)
            }}
            maxLength={120}
            className={SIDEBAR_INPUT}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Homepage URL</SidebarLabel>
          <input
            value={homepageUrl}
            onChange={(event) => {
              setHomepageUrl(event.target.value)
              setNotice(null)
              setError(null)
            }}
            placeholder="https://yourapp.example.com"
            className={SIDEBAR_INPUT}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Redirect URIs</SidebarLabel>
          <textarea
            value={redirectText}
            onChange={(event) => {
              setRedirectText(event.target.value)
              setNotice(null)
              setError(null)
            }}
            placeholder={typeOption.redirectPlaceholder}
            rows={3}
            className={`${SIDEBAR_TEXTAREA} font-mono text-xs`}
          />
          <p className="text-[11px] leading-4 font-medium text-white/60">
            One URI per line. {typeOption.redirectHint}
          </p>
        </label>

        <ScopePicker
          selected={scopes}
          onToggle={toggleScope}
          disabled={busy}
        />

        {!client.isPublic && (
          <SidebarCard>
            <div className="flex flex-col gap-2.5">
              <div>
                <p className="text-xs font-extrabold text-white">Client secret</p>
                <p className="mt-0.5 text-[11px] leading-4 font-medium text-white/60">
                  Rotating immediately invalidates the current secret.
                </p>
              </div>
              {confirmRotate ? (
                <div className="flex items-center gap-2">
                  <SidebarGhostButton
                    onClick={() => setConfirmRotate(false)}
                    disabled={busy}
                    className="flex-1 !bg-[var(--ob-canvas)]"
                  >
                    Cancel
                  </SidebarGhostButton>
                  <SidebarPrimaryButton
                    onClick={() => void rotateSecret()}
                    disabled={busy}
                    accent="#F59E0B"
                    className="flex-[1.4]"
                  >
                    {busy ? 'Rotating…' : 'Rotate secret'}
                  </SidebarPrimaryButton>
                </div>
              ) : (
                <SidebarGhostButton
                  onClick={() => setConfirmRotate(true)}
                  disabled={busy}
                  className="w-full !bg-[var(--ob-canvas)]"
                >
                  <RotateCw size={14} />
                  Rotate secret
                </SidebarGhostButton>
              )}
            </div>
          </SidebarCard>
        )}

        <SidebarCard className="border-red-500/20">
          <div className="flex flex-col gap-2.5">
            <div>
              <p className="text-xs font-extrabold text-red-300">Delete OAuth client</p>
              <p className="mt-0.5 text-[11px] leading-4 font-medium text-white/60">
                This revokes all connected consents and tokens for this client. It cannot be
                undone.
              </p>
            </div>
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <SidebarGhostButton
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                  className="flex-1 !bg-[var(--ob-canvas)]"
                >
                  Cancel
                </SidebarGhostButton>
                <SidebarPrimaryButton
                  onClick={() => void remove()}
                  disabled={busy}
                  accent="#EF4444"
                  className="flex-[1.4]"
                >
                  {busy ? 'Deleting…' : 'Delete permanently'}
                </SidebarPrimaryButton>
              </div>
            ) : (
              <SidebarGhostButton
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                className="w-full !border-red-500/20 !bg-red-500/10 !text-red-300 hover:!bg-red-500/20"
              >
                <Trash2 size={14} />
                Delete client
              </SidebarGhostButton>
            )}
          </div>
        </SidebarCard>

        {notice && (
          <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300">
            {notice}
          </p>
        )}
        {error && (
          <p className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
