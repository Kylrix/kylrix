import type { OAuthClientKind } from '../../server/oauth-clients'

export type OAuthClientTypeOption = {
  value: OAuthClientKind
  label: string
  summary: string
  detail: string
  redirectPlaceholder: string
  redirectHint: string
}

export const OAUTH_CLIENT_TYPES: OAuthClientTypeOption[] = [
  {
    value: 'web',
    label: 'Web app',
    summary: 'Server-side app with a client secret',
    detail: 'Keep the secret on your backend. Redirect URIs must use HTTPS.',
    redirectPlaceholder: 'https://yourapp.example.com/auth/callback',
    redirectHint: 'Use HTTPS redirect URIs. The client secret stays on your server.',
  },
  {
    value: 'spa',
    label: 'Single-page app',
    summary: 'Browser-only app with no secret',
    detail: 'Uses PKCE. Never embed a secret in browser code. Redirect URIs must use HTTPS.',
    redirectPlaceholder: 'https://yourapp.example.com/auth/callback',
    redirectHint: 'Use HTTPS redirect URIs. Public clients use PKCE instead of a secret.',
  },
  {
    value: 'native',
    label: 'Mobile, desktop or CLI app',
    summary: 'Installed app with no secret',
    detail: 'Uses PKCE. Use a custom URL scheme or a localhost loopback redirect URI.',
    redirectPlaceholder: 'yourapp://auth/callback\nhttp://127.0.0.1:4321/callback',
    redirectHint: 'Use a custom URL scheme or http://localhost / 127.0.0.1 loopback redirect.',
  },
]

export function oauthClientTypeOption(kind: OAuthClientKind): OAuthClientTypeOption {
  return OAUTH_CLIENT_TYPES.find((option) => option.value === kind) ?? OAUTH_CLIENT_TYPES[0]
}

export type OAuthScopeOption = {
  value: string
  label: string
  group: 'identity' | 'api'
}

const IDENTITY_SCOPES: OAuthScopeOption[] = [
  { value: 'openid', label: 'Sign in with Kylrix', group: 'identity' },
  { value: 'profile', label: 'Name, username, and avatar', group: 'identity' },
  { value: 'email', label: 'Email address', group: 'identity' },
  { value: 'offline_access', label: 'Stay connected (refresh tokens)', group: 'identity' },
  { value: 'phone', label: 'Phone number', group: 'identity' },
]

const API_SCOPES: OAuthScopeOption[] = [
  { value: 'profile:read', label: 'Read profile', group: 'api' },
  { value: 'notes:read', label: 'Read ideas', group: 'api' },
  { value: 'notes:write', label: 'Write ideas', group: 'api' },
  { value: 'goals:read', label: 'Read goals', group: 'api' },
  { value: 'goals:write', label: 'Write goals', group: 'api' },
  { value: 'events:read', label: 'Read events', group: 'api' },
  { value: 'events:write', label: 'Write events', group: 'api' },
  { value: 'forms:read', label: 'Read forms', group: 'api' },
  { value: 'forms:write', label: 'Write forms', group: 'api' },
  { value: 'flows:read', label: 'Read flows', group: 'api' },
  { value: 'flows:write', label: 'Write flows', group: 'api' },
  { value: 'flows:install', label: 'Install flows', group: 'api' },
  { value: 'workspaces:read', label: 'Read workspaces', group: 'api' },
  { value: 'workspaces:write', label: 'Write workspaces', group: 'api' },
  { value: 'objects:read', label: 'Read workspace objects', group: 'api' },
  { value: 'objects:write', label: 'Write workspace objects', group: 'api' },
  { value: 'tags:read', label: 'Read tags', group: 'api' },
  { value: 'tags:write', label: 'Write tags', group: 'api' },
  { value: 'chats:read', label: 'Read chats', group: 'api' },
  { value: 'chats:write', label: 'Send chats', group: 'api' },
  { value: 'agents:read', label: 'Read agent sessions', group: 'api' },
  { value: 'agents:write', label: 'Write agent sessions', group: 'api' },
  { value: 'agents:harness', label: 'Run agent harness actions', group: 'api' },
  { value: 'agents:provision', label: 'Provision agent workspaces', group: 'api' },
  { value: 'vault:read', label: 'Read vault item metadata', group: 'api' },
  { value: 'vault:write', label: 'Write vault items', group: 'api' },
  { value: 'feed:read', label: 'Read feed', group: 'api' },
  { value: 'feed:write', label: 'Publish and manage feed', group: 'api' },
  { value: 'trash:read', label: 'Read trash', group: 'api' },
  { value: 'trash:write', label: 'Restore or empty trash', group: 'api' },
  { value: 'collaborators:read', label: 'Read collaborators and invites', group: 'api' },
  { value: 'collaborators:write', label: 'Manage collaborators and invites', group: 'api' },
  { value: 'security:read', label: 'Read Security Manager', group: 'api' },
  { value: 'security:write', label: 'Manage Security Manager', group: 'api' },
  { value: 'pats:read', label: 'List access keys', group: 'api' },
  { value: 'pats:write', label: 'Manage access keys', group: 'api' },
  { value: 'tools:execute', label: 'Run tools on your behalf', group: 'api' },
  { value: 'billing:read', label: 'Read billing and plan', group: 'api' },
  { value: 'billing:write', label: 'Change billing and plan', group: 'api' },
]

export const OAUTH_SCOPE_OPTIONS: OAuthScopeOption[] = [...IDENTITY_SCOPES, ...API_SCOPES]

export const DEFAULT_OAUTH_SCOPES = ['openid', 'profile', 'email', 'offline_access']

export function oauthScopeLabel(scope: string): string {
  return (
    OAUTH_SCOPE_OPTIONS.find((option) => option.value === scope)?.label ??
    scope.replace(/[:_]/g, ' ')
  )
}

export function parseRedirectUriLines(value: string): string[] {
  const seen = new Set<string>()
  const uris: string[] = []
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    uris.push(trimmed)
  }
  return uris
}

export function isValidAbsoluteUri(value: string): boolean {
  try {
    const url = new URL(value)
    return Boolean(url.protocol)
  } catch {
    return false
  }
}
