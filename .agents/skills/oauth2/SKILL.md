---
name: oauth2
description: Sign in with Kylrix OAuth 2.1 / OIDC identity provider, authorization code flow with PKCE, consent management, and token exchange.
---

# Kylrix OAuth 2.1 / OIDC Provider

## Discovery & client types

- Discovery endpoints: `/.well-known/openid-configuration` and `/.well-known/oauth-authorization-server`.
- Supports confidential and public clients with Authorization Code Flow + PKCE (`S256`).
- Authorization requests show a consent screen at `/oauth/consent` where users approve/deny and filter requested scopes.

## Scopes & tokens

- Supports standard OIDC scopes (`openid`, `profile`, `email`, `offline_access`, `phone`) plus Kylrix workspace scopes for API/MCP access.
- Issued access tokens authenticate against the `/api/v1` API surface and `/api/v1/mcp` endpoints with matching scoped permissions.
- Use the discovery document to obtain current endpoint URLs and supported scopes.

## Completing consent

- Consent is completed with `POST /api/auth/oauth2/consent` using `{ accept, scope?, oauth_query }`, then redirecting the user to the client's `redirect_uri`.

## Client app registration

- Manage OAuth clients through the OAuth client endpoints:
  - `/api/auth/oauth2/create-client`
  - `/api/auth/oauth2/update-client`
  - `/api/auth/oauth2/delete-client`
  - `/api/auth/oauth2/get-client`
  - `/api/auth/oauth2/get-clients`
  - `/api/auth/oauth2/client/rotate-secret`
  - `/api/auth/oauth2/public-client`
- Client app logos are stored as inline data URLs in `logo_uri`; no external file bucket is required.
- Sign in with Kylrix apps are managed at https://kylrix.space/settings?tab=developers.
