/**
 * OAuth app registry backed by the Better Auth OAuth provider (Turso).
 * All reads/writes go through `/api/auth/oauth2/*`; there is no second store.
 */
export type OauthApp = {
  $id: string;
  $createdAt: string;
  $updatedAt: string;
  name: string;
  description: string;
  clientUri: string;
  logoUri: string;
  privacyPolicyUrl: string;
  termsUrl: string;
  contacts: string[];
  tagline: string;
  tags: string[];
  labels: string[];
  images: string[];
  supportUrl: string;
  dataDeletionUrl: string;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  enabled: boolean;
  type: string;
  deviceFlow?: boolean;
  userId?: string;
  teamId?: string;
};

export type OauthAppSecretPlaintext = {
  $id: string;
  appId: string;
  secret: string;
  hint: string;
  createdById: string;
  createdByName: string;
};

type OauthClientResponse = {
  client_id: string;
  client_id_issued_at?: number;
  client_secret?: string;
  client_name?: string;
  client_uri?: string;
  logo_uri?: string;
  policy_uri?: string;
  tos_uri?: string;
  contacts?: string[];
  redirect_uris?: string[];
  post_logout_redirect_uris?: string[];
  token_endpoint_auth_method?: string;
  disabled?: boolean;
  user_id?: string;
};

function apiBase(): string {
  if (typeof window !== 'undefined') return '';
  return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
}

async function oauthFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}/api/auth/oauth2${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.message || data?.error_description || data?.error || `Request failed (${res.status})`
    );
  }
  return data as T;
}

function toOauthApp(r: OauthClientResponse): OauthApp {
  const created = r.client_id_issued_at ? new Date(r.client_id_issued_at * 1000) : new Date();
  return {
    $id: r.client_id,
    $createdAt: created.toISOString(),
    $updatedAt: created.toISOString(),
    name: r.client_name || r.client_id,
    description: '',
    clientUri: r.client_uri || '',
    logoUri: r.logo_uri || '',
    privacyPolicyUrl: r.policy_uri || '',
    termsUrl: r.tos_uri || '',
    contacts: r.contacts || [],
    tagline: '',
    tags: [],
    labels: [],
    images: [],
    supportUrl: '',
    dataDeletionUrl: '',
    redirectUris: r.redirect_uris || [],
    postLogoutRedirectUris: r.post_logout_redirect_uris || [],
    enabled: !r.disabled,
    type: r.token_endpoint_auth_method === 'none' ? 'public' : 'confidential',
    userId: r.user_id,
  };
}

export async function listMyApps(_userId: string): Promise<OauthApp[]> {
  try {
    const rows = await oauthFetch<OauthClientResponse[]>('/get-clients');
    return (rows || []).map(toOauthApp);
  } catch {
    return [];
  }
}

export async function getApp(appId: string): Promise<OauthApp> {
  const row = await oauthFetch<OauthClientResponse>(
    `/get-client?client_id=${encodeURIComponent(appId)}`
  );
  return toOauthApp(row);
}

export async function createApp(params: {
  name: string;
  redirectUris: string[];
  type?: 'confidential' | 'public';
  description?: string;
  logoUri?: string;
  tagline?: string;
  privacyPolicyUrl?: string;
  termsUrl?: string;
  postLogoutRedirectUris?: string[];
  deviceFlow?: boolean;
}): Promise<OauthApp> {
  const created = await oauthFetch<OauthClientResponse>('/create-client', {
    method: 'POST',
    body: JSON.stringify({
      client_name: params.name,
      redirect_uris: params.redirectUris,
      token_endpoint_auth_method:
        params.type === 'public' ? 'none' : 'client_secret_basic',
      application_type: 'web',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      ...(params.logoUri ? { logo_uri: params.logoUri } : {}),
      ...(params.privacyPolicyUrl ? { policy_uri: params.privacyPolicyUrl } : {}),
      ...(params.termsUrl ? { tos_uri: params.termsUrl } : {}),
      ...(params.postLogoutRedirectUris
        ? { post_logout_redirect_uris: params.postLogoutRedirectUris }
        : {}),
    }),
  });
  return toOauthApp(created);
}

export async function updateApp(
  appId: string,
  params: {
    name: string;
    redirectUris?: string[];
    type?: string;
    description?: string;
    logoUri?: string;
    tagline?: string;
    privacyPolicyUrl?: string;
    termsUrl?: string;
    postLogoutRedirectUris?: string[];
    deviceFlow?: boolean;
    enabled?: boolean;
  }
): Promise<OauthApp> {
  const updated = await oauthFetch<OauthClientResponse>('/update-client', {
    method: 'POST',
    body: JSON.stringify({
      client_id: appId,
      update: {
        client_name: params.name,
        ...(params.redirectUris ? { redirect_uris: params.redirectUris } : {}),
        ...(params.logoUri ? { logo_uri: params.logoUri } : {}),
        ...(params.privacyPolicyUrl ? { policy_uri: params.privacyPolicyUrl } : {}),
        ...(params.termsUrl ? { tos_uri: params.termsUrl } : {}),
        ...(params.postLogoutRedirectUris
          ? { post_logout_redirect_uris: params.postLogoutRedirectUris }
          : {}),
      },
    }),
  });
  return toOauthApp(updated);
}

export async function deleteApp(appId: string): Promise<void> {
  await oauthFetch('/delete-client', {
    method: 'POST',
    body: JSON.stringify({ client_id: appId }),
  });
}

export async function createAppSecret(appId: string): Promise<OauthAppSecretPlaintext> {
  const row = await oauthFetch<OauthClientResponse>('/client/rotate-secret', {
    method: 'POST',
    body: JSON.stringify({ client_id: appId }),
  });
  const secret = row.client_secret || '';
  return {
    $id: appId,
    appId,
    secret,
    hint: secret ? `${secret.slice(0, 4)}…${secret.slice(-4)}` : '',
    createdById: '',
    createdByName: '',
  };
}

export async function deleteAppTokens(appId: string): Promise<void> {
  const { revokeOAuthAppTokensAction } = await import('@/lib/actions/oauth-apps');
  await revokeOAuthAppTokensAction(appId);
}
