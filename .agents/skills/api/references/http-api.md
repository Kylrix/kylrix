# HTTP API reference

Install: `npx skills add kylrix/kylrix --skill kylrix-mcp --skill api --skill cli` · Wire-in: [docs/integrations.md](../../docs/integrations.md)

Base: `https://kylrix.tech/api/v1` · MCP: `https://kylrix.tech/mcp` · Self-host: see `SELFHOST.md`

`/workspaces` and `/projects` are aliases. Nested **projects** live under a workspace: `/workspaces/:workspaceId/projects`.

## Actor auth
| Method | Path | Auth |
|--------|------|------|
| GET | `/auth/status` (optional `email=`) | public; discover methods/Telegram availability |
| POST | `/auth/otp/send`, `/auth/otp/verify` | public; email OTP signup/signin (unknown emails create verified accounts) |
| POST | `/auth/telegram/send`, `/auth/telegram/verify` | public; Telegram OTP sign-in for existing verified Telegram connections only |
| POST | `/auth/signin` (alias `/auth/login`) | public; existing email/password accounts only when status reports `emailPasswordSignin: true` |
| POST | `/auth/email/send` (alias `/auth/email/verification`) | bearer; existing account email verification |
| POST | `/auth/email/verify` | bearer |
| POST | `/auth/username` | bearer |
| POST | `/auth/keys/password` | bearer; keychain master passphrase (not a login password) |

Retired endpoints return `410` with guidance: `/auth/bootstrap`, `/auth/recover`, `/auth/signup`, `/auth/account/password`. There is no password signup at any point. Recovery uses email OTP, an existing session, or owner-approved pairing/OAuth.

## Billing & payments
| Method | Path |
|--------|------|
| GET | `/billing/status` |
| POST | `/billing/checkout` |
| GET | `/billing/payments` |
| GET | `/billing/payments/:id` |
| POST | `/billing/payments/:id/refresh` |
| POST | `/billing/payments/:id/cancel` |
| POST | `/billing/payments/:id/resume` |
| GET | `/billing/coins` |
| POST | `/billing/claim` |

Payment statuses: `awaiting_payment`, `confirming`, `completed`, `underpaid`, `expired`, `failed`, `cancelled`. Signed provider webhooks are authoritative/idempotent; no client mark-paid path.

## Self-service
| Method | Path |
|--------|------|
| GET | `/token` |
| GET | `/token/scopes` |
| PATCH | `/token/scopes` — replace scopes (`{ "scopes": [...] }`) |
| POST | `/token/scopes` — grant scopes (`{ "mode": "grant", "scopes": [...] }`) |
| GET | `/pats` |
| POST | `/pats` |
| DELETE | `/pats/:id` |

## Resources
| Method | Path | Scope |
|--------|------|-------|
| GET | `/me` | profile:read |
| CRUD | `/notes`, `/notes/:id` | notes:* |
| CRUD | `/goals`, `/goals/:id` | goals:* |
| CRUD | `/workspaces`, `/workspaces/:id` | workspaces:* |
| CRUD | `/projects`, `/projects/:id` | workspaces:* (alias) |
| GET/POST | `/workspaces/:id/collaborators` (or `/members`) | workspaces:* |
| PATCH/DELETE | `/workspaces/:id/collaborators/:userId` (or `/members/:userId`) | workspaces:write |
| POST | `/workspaces/:id/objects` (or `/attach`) | workspaces:write, objects:write |
| CRUD | `/workspaces/:workspaceId/projects`, `.../projects/:projectId` | workspaces:* |
| CRUD | `/events`, `/events/:id` | events:* |
| CRUD | `/forms`, `/forms/:id` | forms:* |
| GET/POST | `/flows` | flows:read / flows:write |
| GET | `/flows/:id` | flows:read |
| DELETE | `/flows/:id` | flows:write |
| POST | `/flows/:id/publish` | flows:write |
| GET | `/flows/installations` | flows:read |
| POST | `/flows/:id/installations` | flows:install |
| GET | `/feed` | public (session bearer optional) |
| GET/POST | `/feed` | feed:read / feed:write |
| GET/PATCH/DELETE | `/feed/:id` | feed:read / feed:write |
| POST | `/feed/publish`, `/feed/unpublish` | feed:write |
| POST/DELETE | `/feed/:id/objects` | feed:write |
| GET/POST | `/articles` | feed:read / feed:write |
| GET | `/articles/:id` | public |
| GET/POST/DELETE | `/articles/:id/chapters` | feed:read / feed:write |
| POST | `/articles/:id/reorder` | feed:write |
| GET | `/threads?parent_kind=&parent_id=` | chats:read |
| POST | `/threads` | chats:write — ensure thread (`{ parent_kind, parent_id }`) |
| GET | `/threads/:id`, `/threads/:id/messages` | chats:read |
| POST | `/threads/:id/messages` | chats:write |
| GET/POST | `/chats` | chats:read / chats:write |
| GET | `/chats/:id`, `/chats/:id/messages` | chats:read |
| POST | `/chats/:id/messages` | chats:write (unencrypted only; pass `replyToMessageId` for direct replies) |
| GET/POST | `/vault`, `/vault/:id` | vault:read / vault:write (metadata; MEK header when encrypted) |
| GET/POST | `/vault/totp`, `/vault/totp/:id` | vault:* |
| GET/POST | `/totp`, `/totp/:id` | vault:* (alias) |
| GET | `/tags`, `/objects` | tags:read / objects:read |
| POST | `/tags` | tags:write |
| DELETE | `/tags/:id` | tags:write |
| GET | `/trash?kind=` | trash:read |
| POST | `/trash` | trash:write — restore or purge via body |
| POST | `/trash/restore`, `/trash/purge` | trash:write |
| DELETE | `/trash/:kind/:id` | trash:write |
| GET/DELETE | `/agents/sessions`, `/agents/sessions/:id` | agents:* |
| POST | `/agents/harness` | agents:harness |
| POST | `/agents/sessions/:id/mirror` | agents:harness |
| POST | `/agents/provision` | agents:provision |
| POST | `/agents/keys` | agents:write |

Query parameters use **snake_case** (`parent_kind`, `parent_id`, `workspace_id`). Aliases: `workspaceId`, `projectId`.

Direct replies: `GET /chats/:id/messages` includes `replyTo` (the parent message id) on each message. `POST /chats/:id/messages` and `POST /chats` accept `replyToMessageId` (aliases `replyToId`, `replyTo`, `reply_to`); the reply is linked to the source message and automatically placed in its channel.

## Rate Limits (Rolling 1m / 24h)

| Tier | Burst (1 min) | Daily ceiling |
| --- | --- | --- |
| **Free** | 30 req / min | 500 req / day |
| **Pro** | 600 req / min | 50,000 req / day |
| **Teams** | 3,000 req / min | 500,000 req / day |

Every window applies to MCP (via any client) and the REST API alike. The **daily** cap is what blocks long MCP/agent sessions; the **minute** cap protects the server from burst abuse.

Request payload constraint: Max ~256 KB per request.

HTTP 429 response structure:
```json
{
  "error": "rate_limit_exceeded",
  "message": "You have exceeded your rolling 1-minute limit of 30 requests.",
  "type": "per_minute",
  "tier": "FREE",
  "limit": 30,
  "window": "minute",
  "remaining": 0,
  "scope": "user",
  "reset_at": 1722676643,
  "reset_at_iso": "2024-08-03T12:17:23.000Z",
  "retry_after_sec": 42,
  "upgrade_url": "https://kylrix.tech/pricing",
  "hint": "Free includes 30 requests/min. Pro raises this to 600/min and 50,000/day."
}
```

Response headers include `RateLimit-Policy`, `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, and `Retry-After` on 429.

Intentional gaps: E2EE chat send, vault secret plaintext without MEK unlock, WebRTC calls.
