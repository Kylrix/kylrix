import { PAT_SCOPE_META } from '@/lib/api/scopes';

export const OAUTH2_DISCOVERY_URL =
  process.env.NEXT_PUBLIC_OAUTH2_DISCOVERY_URL ||
  `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.kylrix.space'}/.well-known/openid-configuration`;

/** Built-in OIDC scopes (always available; cannot be removed in Console). */
export const OIDC_LOCKED_SCOPES = ['openid', 'profile', 'email', 'phone'] as const;

export const OAUTH2_SCOPE_LABELS: Record<string, { label: string; danger?: boolean }> = {
  openid: { label: 'Confirm who you are' },
  profile: { label: 'See your name and profile' },
  email: { label: 'See your email' },
  phone: { label: 'See your phone number' },
  offline_access: { label: 'Maintain offline access via refresh tokens' },
  ...PAT_SCOPE_META,
};

export function isLockedOidcScope(scope: string): boolean {
  return (OIDC_LOCKED_SCOPES as readonly string[]).includes(scope);
}

export function scopeLabel(scope: string): string {
  return OAUTH2_SCOPE_LABELS[scope]?.label || scope;
}
