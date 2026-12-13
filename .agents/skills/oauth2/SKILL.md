---
name: oauth2
description: Sign in with Kylrix OAuth 2.1 / OIDC identity provider, authorization code flow with PKCE, consent management, and token exchange.
---

# Kylrix OAuth 2.1 / OIDC Provider

## 1. Identity Provider Architecture
- Better Auth OAuth 2.1 / OIDC server backed by Turso libSQL acts as the identity provider for applications, client registration, consent grants, and token issuance.
- Native RFC 8414 and OIDC discovery endpoints at `/.well-known/openid-configuration` and `/.well-known/oauth-authorization-server`.
- Supports both Confidential and Public clients with Authorization Code Flow + PKCE (`S256`).

## 2. Consent & Token Scopes
- Comprehensive scope catalog supporting the full range of workspace operations (`PAT_SCOPES` from `@/lib/api/scopes`), plus standard OIDC scopes (`openid`, `profile`, `email`, `offline_access`, `phone`).
- User consent screens at `/oauth/consent` allow approval and granular scope filtering.
- Issued tokens authenticate against the `/api/v1` API surface and `/api/v1/mcp` endpoints with matching scoped permissions.

## Opaque access token verification (critical)
- Better Auth's OAuth provider defaults to `storeTokens: "hashed"`. The `oauth_access_token.token` column contains **SHA-256 base64url (no padding)** of the issued token, not the raw bearer string.
- `lib/oauth2/verify-access-token.ts` must hash the incoming bearer before querying the table. Querying the raw token always returns no row and makes every OAuth-authenticated API/MCP request fail with `401 Invalid credentials` even though `/api/auth/oauth2/userinfo` accepts the same token.
- The verifier also falls back to the raw value for deployments configured with plain token storage. Keep both candidates when changing storage settings.

## OAuth app registry (no Appwrite)
- Client apps are registered through Better Auth endpoints: `/api/auth/oauth2/create-client`, `update-client`, `delete-client`, `get-client`, `get-clients`, `client/rotate-secret`, `public-client`. `lib/oauth2/apps.ts` is the only wrapper; it maps snake_case responses (`client_id`, `redirect_uris`, …) to the legacy `OauthApp` shape.
- The Appwrite-era grant/approve/reject modules (`lib/oauth2/oauth2.ts`, `http.ts`) are deleted. Consent is completed by `POST /api/auth/oauth2/consent` with `{ accept, scope?, oauth_query }`, then redirecting to `redirect_uri`.
- App logos are compressed client-side and stored as inline data URLs in `logo_uri`; there is no file bucket dependency.
