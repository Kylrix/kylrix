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

Mint tokens: **Settings → Developers** on [kylrix.tech](https://kylrix.tech).

### Instant actor bootstrap (no pre-existing credentials)

Actors are agnostic — a human, autonomous agent, or service uses the same onboarding. Create an actor and receive a personal workspace, managed key material, and a one-time full-scope bearer token:

```bash
curl -X POST https://kylrix.tech/api/v1/auth/bootstrap \
  -H "Content-Type: application/json" \
  -d '{ "name": "My Agent" }'
```

Response (abridged):

```json
{
  "ok": true,
  "accountId": "01...",
  "token": "kyl_pat_...",
  "tokenType": "Bearer",
  "actor": { "id": "01...", "name": "My Agent", "username": null, "emailVerified": false },
  "keychain": { "mode": "managed", "managedEnabled": true, "personalKeychain": false },
  "limits": { "perMinute": 8, "perDay": 125, "unverified": true },
  "recovery": { "methods": ["bearer token"], "retention": "..." },
  "nextSteps": ["..."]
}
```

- Store `accountId` and `token` immediately; the full token is shown once. Use `Authorization: Bearer <token>` on every subsequent request.
- **Default:** managed key material is minted and a personal workspace is created; zero user input. Optionally pass `masterPass` (16+ chars) to wrap the existing managed MEK in a personal password keychain. Managed unlock **stays enabled** alongside the personal keychain unless you explicitly disable it.
- **`selfCustodialOnly: true`** requires `masterPass` and disables managed unlock. Kylrix cannot recover that account or vault without the master password; losing it is permanent data loss.
- **No username until verification.** Unverified actors have no username and cannot claim one.
- **Unverified limits:** 8 req/min, 125 req/day. **Unverified accounts inactive for 6 months are permanently wiped** (account, workspaces, objects, keys).
- Bootstrap and recovery are aggressively rate-limited per IP.

### Verify email, claim username, and upgrade keys

All routes below require `Authorization: Bearer <token>`.

```bash
# 1. Send a 6-digit code (code is never returned by the API)
curl -X POST https://kylrix.tech/api/v1/auth/email/send \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "email": "you@example.com" }'

# 2. Verify the code: unlocks standard limits, removes the 6-month wipe timer, enables web linking
curl -X POST https://kylrix.tech/api/v1/auth/email/verify \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "code": "123456" }'

# 3. Claim a username (only after verification; 3-32 chars, a-z 0-9 . _)
curl -X POST https://kylrix.tech/api/v1/auth/username \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "username": "my_actor" }'

# 4. Set or change master password; managed stays enabled unless disableManaged is true
curl -X POST https://kylrix.tech/api/v1/auth/keys/password \
  -H "Authorization: Bearer $KYLRIX_PAT" -H "Content-Type: application/json" \
  -d '{ "masterPass": "a-long-unique-master-passphrase" }'
```

Once an email is verified, signing in on the web with Google/GitHub using that same email (or with an email code) reaches this same actor automatically. `GET /me` returns `accountId`, `emailVerified`, `username`, `limits`, and keychain mode.

### Recovery (accountId + masterPass)

```bash
curl -X POST https://kylrix.tech/api/v1/auth/recover \
  -H "Content-Type: application/json" \
  -d '{ "accountId": "01...", "masterPass": "your-master-passphrase" }'
```

Recovery requires a master password previously set during bootstrap or via `/auth/keys/password`. It mints a fresh full-scope bearer token; the previous token remains valid unless revoked. Recovery is aggressively rate-limited per IP and per account, and failures are generic.

---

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

### Actor auth (public + bearer)
- `POST /auth/bootstrap` (public) · `POST /auth/recover` (public)
- `POST /auth/email/send` (or `/auth/email/verification`) · `POST /auth/email/verify`
- `POST /auth/username` · `POST /auth/keys/password`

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

### Flows
- `GET /flows?limit=` · `POST /flows` · `GET|PATCH|DELETE /flows/:id`
- `POST /flows` accepts `name`/`title`, `description`, `kind` (`automation|agent|template`), `workspaceId`, `templateId`, `steps`, and `triggers`.
- `GET /flows/templates` · `GET /flows/primitives` · `POST /flows/draft` (`{ prompt, workspaceId? }`)
- `POST /flows/:id/run` · `POST|DELETE /flows/:id/installations` · `GET /flows/:id/runs`

Steps are executable objects: `{ "actionId": "notify.user", "params": { "title": "…" }, "condition"?: "object.status == 'done'", "continueOnError"?: true }`, or `{ "flowId": "…" }` to chain another flow. Triggers are `{ "type": "object.created", "entityKinds"?: ["note"], "tags"?: ["urgent"], "condition"?: "…" }`. Legacy prose-only steps remain readable in the UI but do not execute. Use `GET /flows/primitives` or `GET /flows/templates` for the allowlisted catalog.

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

### Events, forms, flows, feed, articles, chats, vault, tags, trash, agents

See [api/references/http-api.md](../api/references/http-api.md) for the full route table.

MCP and REST share the same `ApiResources` layer — same PAT, same scopes. Prefer **MCP** in IDEs; use **REST** for mobile apps, CI, and scripts.

Domain shapes: `sdk/contracts/` (e.g. `goals.ts`).
