# Kylrix REST HTTP API

External agents, mobile apps, CLI tools, and integrations use Personal Access Tokens (PATs) or OAuth 2.1 tokens.

**→ [Wire any agent](./integrations.md)** · MCP: [mcp.md](./mcp.md) · Full route table: [api/references/http-api.md](../api/references/http-api.md)

---

## Base URI

**Production:** `https://kylrix.tech/api/v1`

Self-hosted? See [SELFHOST.md](../SELFHOST.md).

```bash
export KYLRIX_PAT='kyl_pat_…'
export KYLRIX_API_BASE='https://kylrix.tech/api/v1'
```

---

## Authentication

```bash
curl -H "Authorization: Bearer $KYLRIX_PAT" https://kylrix.tech/api/v1/me
```

Mint personal tokens at **Settings → Developers** on [kylrix.tech](https://kylrix.tech), or connect with OAuth/pairing. Authentication mirrors the web app: **password signup is never allowed**, and there is no instant bootstrap actor or public `accountId + masterPass` recovery. Retired `/auth/bootstrap`, `/auth/recover`, `/auth/signup`, and `/auth/account/password` endpoints return `410` with guidance.

### Discover available methods first

```bash
curl "https://kylrix.tech/api/v1/auth/status?email=you@example.com"
```

`GET /auth/status` (MCP `actor_auth_status`) reports deployment-wide methods, endpoints, MCP tools, and guidance. With `email` it also reports whether the account exists, Telegram connection readiness, per-account available signup/signin methods, the recommended method, and recovery methods. Agents should call discovery first and choose a method from the response.

### Email OTP signup and sign-in

```bash
# 1. Send a 6-digit code (never returned by the API)
curl -X POST https://kylrix.tech/api/v1/auth/otp/send \
  -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com" }'

# 2. Verify: unknown emails create a verified account; existing emails sign in
curl -X POST https://kylrix.tech/api/v1/auth/otp/verify \
  -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com", "code": "123456", "name": "My Agent" }'
```

Verification returns a one-time full-scope PAT (`kyl_pat_...`) plus profile data. New accounts get a personal workspace, managed vault, and auto-assigned username. Store the token securely; use `Authorization: Bearer <token>` on subsequent requests. MCP equivalents: `send_email_otp` and `verify_email_otp`.

### Telegram OTP sign-in (existing accounts)

Accounts with a verified Telegram connection can sign in through the linked Telegram chat. Telegram OTP never creates accounts.

```bash
curl -X POST https://kylrix.tech/api/v1/auth/telegram/send \
  -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com" }'

curl -X POST https://kylrix.tech/api/v1/auth/telegram/verify \
  -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com", "code": "123456" }'
```

Use `GET /auth/status?email=...` first to confirm Telegram is available. MCP equivalents: `send_telegram_otp` and `verify_telegram_otp`.

### Existing email/password sign-in

```bash
curl -X POST https://kylrix.tech/api/v1/auth/signin \
  -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com", "password": "your-existing-password" }'
```

Only existing accounts can sign in and only when auth status reports `emailPasswordSignin: true`. Password signup and password setup are permanently disabled. MCP equivalent: `sign_in_actor`.

### OAuth 2.1 / OIDC and owner-approved pairing

- OAuth 2.1 / OIDC: `/oauth/authorize` with human approval, authorization code + PKCE, token exchange. See [oauth2.md](./oauth2.md).
- Device pairing: `POST /api/v1/pairing/request` → human approves at `/pair?code=...` or `POST /api/v1/pairing/approve` → one-time `POST /api/v1/pairing/exchange`. Approval resolves the user only from the authenticated request; never trust a body `userId`.

### Recovery and existing-account settings

Recovery uses email OTP to the account email, an already signed-in session, or owner-approved pairing/OAuth. Authenticated accounts can manage email verification, username, and keychain master passphrase with:

```bash
curl -X POST https://kylrix.tech/api/v1/auth/email/send \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com" }'

curl -X POST https://kylrix.tech/api/v1/auth/email/verify \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "code": "123456" }'

curl -X POST https://kylrix.tech/api/v1/auth/username \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "username": "my_actor" }'

curl -X POST https://kylrix.tech/api/v1/auth/keys/password \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "masterPass": "a-long-unique-master-passphrase" }'
```

`/auth/keys/password` configures the keychain master passphrase (not a login password); managed unlock stays enabled unless `disableManaged` is true. `GET /me` returns `accountId`, `emailVerified`, `username`, `limits`, and keychain mode.

## OAuth workspace authorization

Human OAuth consent requires a workspace grant. `workspace_access` defaults to `all` (current and future workspaces) and can instead be an array of selected workspace IDs; `create_workspaces` defaults to `true` so the client can create workspaces, and workspaces it creates are added to its own allowed set. Restricted OAuth tokens get `403 workspace_not_allowed` outside their grant and cannot use account-wide operations such as full exports, notifications, scheduler jobs, or unscoped flow listings.

## Scopes

| Scope | Description |
|---|---|
| `profile:read` | Profile and identity |
| `notes:read` / `notes:write` | Ideas & markdown pages |
| `goals:read` / `goals:write` | Goals & tasks |
| `workspaces:read` / `workspaces:write` | Workspaces & nested projects |
| `chats:read` / `chats:write` | Conversations, threads, messages |
| `events:read` / `events:write` | Calendar |
| `forms:read` / `forms:write` | Forms |
| `flows:read` / `flows:write` / `flows:install` | Workflows |
| `vault:read` / `vault:write` | Vault metadata (not plaintext secrets without unlock) |
| `feed:read` / `feed:write` | Feed, published objects, and articles |
| `tags:read` / `tags:write` | Tags |
| `objects:read` / `objects:write` | Object links |
| `trash:read` / `trash:write` | Trash restore / purge |
| `agents:read` / `agents:write` / `agents:harness` / `agents:provision` | Agent sessions |
| `pats:read` / `pats:write` | Manage PATs |
| `security:read` / `security:write` | Security Manager and, for `ADMINS` accounts, platform audit logs and admin operations |
| `tools:execute` | Run tools (restricted) |

---

## Endpoints (summary)

### Actor auth
- Public: `GET /auth/status` · `POST /auth/otp/send` · `POST /auth/otp/verify` · `POST /auth/telegram/send` · `POST /auth/telegram/verify` · `POST /auth/signin` (existing accounts only when enabled)
- Authenticated: `POST /auth/email/send` (alias `/auth/email/verification`) · `POST /auth/email/verify` · `POST /auth/username` · `POST /auth/keys/password`
- OAuth/pairing: `/oauth/authorize` · `/api/v1/pairing/request|verify|approve|exchange`
- Retired (`410`): `/auth/bootstrap`, `/auth/recover`, `/auth/signup`, `/auth/account/password`

### Token & PAT self-service
- `GET /token` · `GET|PATCH /token/scopes` · `POST /token/scopes` (`mode: grant`)
- `GET /pats` · `POST /pats` · `DELETE /pats/:id`

### Profile
- `GET /me`

### Ideas & goals
- `GET /ideas?workspace_id=&limit=` · `POST /ideas` · `GET|PATCH|DELETE /ideas/:id` (`/notes` remains a compatibility alias)
- `GET /goals?workspace_id=&status=&limit=` · `POST /goals` · `GET|PATCH|DELETE /goals/:id`

### Workspaces & projects
- `GET /workspaces` · `POST /workspaces` · `GET|PATCH|DELETE /workspaces/:id`
- `/projects` is an alias for `/workspaces`
- `GET|POST /workspaces/:id/collaborators` · `PATCH|DELETE /workspaces/:id/collaborators/:userId` · `POST /workspaces/:id/objects`
- Invite links: `GET|POST /workspaces/:id/invites` · `PATCH|DELETE /workspaces/:id/invites/:inviteId` (`:inviteId` may be `default`)
  - `POST` reuses an active link with the same `scope` + `keychainScope` by default; pass `noReuse: true` (or `no_reuse`) to force a fresh link.
  - Links never expire unless `expiresAt` or `expiresInDays` is set; `expiresAt: null` restores forever.
  - Responses include per-link `uses` with tracked viewers/joins (signed-in names or `Anonymous`).
- **Nested projects:** `GET|POST /workspaces/:workspaceId/projects` · `GET|PATCH|DELETE /workspaces/:workspaceId/projects/:projectId`
- Discussions: `GET /threads?parent_kind=workspace&parent_id=:id` · `POST /threads`

### Secret generation
- `POST /generate/secret` (aliases `POST /generate`, `POST /secrets/generate`, and the same paths with `GET` query parameters) — public and IP-throttled; no authentication required. Generates a cryptographically secure random secret and returns `{ secret, length }`.
- Options: `length` (default `24`, max `512`), `charset` (`full`, `alphanumeric`, `letters`, `lowercase`, `uppercase`, `digits`, `hex`, `base64url`, `custom`), `alphabet`, per-class toggles (`uppercase`, `lowercase`, `digits`, `symbols`), `excludeAmbiguous` (removes `0 O o 1 l I |`), and `prefix`/`suffix` (count toward length).
- Vault item create/update can generate values automatically: pass `generatePassword: true` (or options) or `password: { "generate": true }`, and `generateFields: { "<field>": { ...options } }` for arbitrary custom fields. Individual custom fields can also use `{ "generate": true, ...options }`. Generated values are encrypted in the vault and are not logged or returned as plaintext.
- MCP equivalents: `generate_secret` (public), plus `generatePassword` / `generateFields` / per-field `generate` on `create_vault_item` and `update_vault_item`.

### Flows
- `GET /flows?limit=` · `POST /flows` · `GET|PATCH|DELETE /flows/:id`
- `POST /flows` accepts `name`/`title`, `description`, `kind` (`automation|agent|template`), `workspaceId`, `templateId`, `steps`, and `triggers`.
- `GET /flows/templates` · `GET /flows/primitives` · `POST /flows/draft` (`{ prompt, workspaceId? }`)
- `POST /flows/:id/run` · `POST|DELETE /flows/:id/installations` · `GET /flows/:id/runs`

Steps are executable objects: `{ "actionId": "notify.user", "params": { "title": "…" }, "condition"?: "object.status == 'done'", "continueOnError"?: true }`, or `{ "flowId": "…" }` to chain another flow. Triggers are `{ "type": "object.created", "entityKinds"?: ["note"], "tags"?: ["urgent"], "condition"?: "…" }`. Legacy prose-only steps remain readable in the UI but do not execute. Use `GET /flows/primitives` or `GET /flows/templates` for the allowlisted catalog.

### Billing and payments
- `GET /billing/status` · `POST /billing/checkout` · `GET /billing/payments` · `GET /billing/payments/:id`
- `POST /billing/payments/:id/refresh` · `POST /billing/payments/:id/cancel` · `POST /billing/payments/:id/resume`
- `GET /billing/coins` · `POST /billing/claim`
- Signed provider webhooks are authoritative and idempotent; no client mark-paid path exists. See [billing.md](./billing.md).

### Admin
Every endpoint below requires the authenticated account's email in `ADMINS`, a personal user PAT or OAuth token (workspace-scoped, collaborator, delegated, and agent tokens are rejected), and `security:write`. Calls are audited.
- `GET /admin/stats`
- `POST /admin/users` — `{ search?, verifiedOnly?, limit? }`
- `GET|POST /admin/coupons` · `POST /admin/coupons/:id/revoke` · `DELETE /admin/coupons/:id`
- `POST /admin/emails` — legacy transactional send: `{ recipientIds, templateId }`
- `POST /admin/emails/campaign/prepare` — `{ templateId, mailingListId, recipientIds?, selectAllMatching?, excludedRecipientIds?, search?, verifiedOnly?, limit?, campaignName? }` syncs selected recipients as Loops contacts in the required mailing list and creates/updates a Loops Draft campaign with Loops-managed footer and unsubscribe. Never sends; open the returned campaign `url` in Loops to review and send.
- `GET|POST /admin/emails/templates` · `POST|PATCH|PUT|DELETE /admin/emails/templates/:id` — email template CRUD
- `GET|POST /admin/emails/recipients` — curated user list with resolved usernames (`search?`, `verifiedOnly?`, `limit?`)
- `GET /admin/emails/loops` — Loops API status, mailing lists, and contact properties
- `POST /admin/emails/lists` — `{ name, description?, isPublic? }`
- `POST /admin/emails/contacts/sync` — `{ recipientIds?, selectAllMatching?, excludedRecipientIds?, search?, verifiedOnly?, limit?, mailingListId? }` upserts Loops contacts without sending
- `POST /admin/emails/campaign/sync` — `{ templateId, mailingListId?, campaignName? }` creates/updates a Loops Draft campaign only (never sends)
- `POST /admin/emails/campaign/render` — `{ templateId, username? }` renders a synced draft through Loops as HTML without sending
- `POST /admin/emails/campaign/preview` — `{ templateId, emails, username? }` sends Loops test previews to up to 5 addresses
- `GET /admin/seal-key`
- `GET|POST /admin/billing` — `{ search?, provider?, status?, limit? }`
- `POST /admin/exports` — `{ kind, format }`; response includes file `content`
- `POST /admin/documents` — `{ kind: "platform"|"transaction", transactionId? }`; response includes file `content`
- `POST /admin/ai` — `{ question? }`; aggregate metrics only
- `GET /admin/audit` (`admin/audit-logs` alias) — requires `security:read` (or `security:write`). Filters: `action`, `actionPrefix`, `workspaceId`, `actorUserId`, `onBehalfOfUserId`, `resourceType`, `resourceId`, `status`, `source`, `before`, `beforeId`, `limit`.

### Harnesses, machines, driver claims, instructors

- Identify harnesses and machines with request headers: `X-Kylrix-Harness: <name>/<version>` (or JSON with `name`, `version`, `instanceId`, `machineId`, `machineLabel`, `platform`) plus `X-Kylrix-Machine-Id`, `X-Kylrix-Instance-Id`, and `X-Kylrix-Machine-Label`. Multiple harnesses/processes and machines get deterministic `hrn_...` ids; background touches are throttled per isolate so identity tracking adds minimal DB load.
- `POST /harnesses` (alias `/harnesses/register`) registers/refreshes the caller's harness; `GET /harnesses` lists harnesses (`overview=true` includes active claims and instructor grants); `GET /harnesses/:id` reads one.
- `GET|POST /harnesses/claims` lists/acquires advisory driver leases (`targetType: agent|session`, `mode: shared|exclusive`, `leaseSeconds` 30–3600, `force`); `POST /harnesses/claims/:id/heartbeat` renews; `POST /harnesses/claims/:id/release` or `DELETE /harnesses/claims/:id` releases. Exclusive conflicts are returned with guidance, never silently stolen unless `force=true`.
- `GET|POST /harnesses/instructors` lists/grants owner-only driving-instructor access for another user, agent, or harness (`principalKind: user|agent|harness`, `permission: read|write`, optional `expiresAt`); `POST /harnesses/instructors/:id/revoke` or `DELETE /harnesses/instructors/:id` revokes.
- **Isolation:** agents and harnesses accept instructions only from their owner account by default. Workspace membership alone never grants agent-session access, agent context, or shared workspace-inbox access; agent/harness contexts are blocked from workspace inboxes and conversations with external accounts. Other principals require an explicit instructor grant, and agent tokens cannot grant or revoke instructor access.

### Events, forms, flows, feed, articles, chats, vault, tags, trash, agents

See [api/references/http-api.md](../api/references/http-api.md) for the full route table.

MCP and REST share the same `ApiResources` layer — same PAT, same scopes. Prefer **MCP** in IDEs; use **REST** for mobile apps, CI, and scripts.

Domain shapes: `sdk/contracts/` (e.g. `goals.ts`).
