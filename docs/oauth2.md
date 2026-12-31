# Sign in with Kylrix (OAuth 2.1 / OIDC)

Integrate third-party applications and services with Kylrix using the OpenID Connect (OIDC) and OAuth 2.1 protocol with Authorization Code Flow + Proof Key for Code Exchange (PKCE).

---

## 🧭 Discovery & Endpoints

| Resource | URI |
|---|---|
| **OIDC Discovery URL** | `https://kylrix.tech/.well-known/openid-configuration` |
| **Authorization Endpoint** | `https://kylrix.tech/oauth/authorize` |
| **Token Endpoint** | `https://kylrix.tech/api/v1/oauth/token` |
| **JWKS Keyset** | `https://kylrix.tech/.well-known/jwks.json` |
| **Userinfo Endpoint** | `https://kylrix.tech/api/v1/oauth/userinfo` |

---

## 🔒 Authorization Flow with PKCE

1. **Generate PKCE Parameters**:
   - `code_verifier`: 43–128 char cryptographic random string.
   - `code_challenge`: `BASE64URL(SHA256(code_verifier))`.
   - `code_challenge_method`: `S256`.

2. **Redirect User to Authorization Screen**:
   ```
   https://kylrix.tech/oauth/authorize?
     response_type=code
     &client_id=YOUR_CLIENT_ID
     &redirect_uri=https://your-app.com/callback
     &scope=openid profile email notes:read notes:write
     &state=xyz123
     &code_challenge=CODE_CHALLENGE
     &code_challenge_method=S256
   ```

3. **Exchange Code for Scoped Access Token**:
   ```bash
   curl -X POST https://kylrix.tech/api/v1/oauth/token \
     -H "Content-Type: application/x-www-form-urlencoded" \
     -d "grant_type=authorization_code" \
     -d "client_id=YOUR_CLIENT_ID" \
     -d "code=AUTHORIZATION_CODE" \
     -d "redirect_uri=https://your-app.com/callback" \
     -d "code_verifier=ORIGINAL_CODE_VERIFIER"
   ```

4. **Call Protected Kylrix APIs**:
   Pass the returned `access_token` in the `Authorization: Bearer <access_token>` header on any `/api/v1/*` or `/api/v1/mcp` endpoint.


## Workspace authorization

OAuth approval is workspace-scoped. On the Kylrix consent screen the user must choose workspace access before approving:

- **All workspaces (default)** — grants access to every workspace the user currently has and every workspace created later.
- **Selected workspaces** — grants access to one or more chosen workspaces only.
- **Create workspaces (default on)** — lets the OAuth client create new workspaces. Workspaces created by that client are automatically added to its own allowed set, even when it was approved with selected workspaces only.

The consent submission sends `workspace_access` (`"all"` or an array of workspace IDs) and `create_workspaces` alongside the OAuth query. Grants are stored per client and user, and are enforced across the web application, REST API, and MCP. Restricted clients receive `403 workspace_not_allowed` for out-of-scope resources and cannot use account-wide exports, notifications, scheduler jobs, or unscoped flow installation/binding listings. Tokens issued before workspace grants were introduced remain unrestricted (`all`) until re-consented.
