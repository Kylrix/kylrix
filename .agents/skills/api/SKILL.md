---
name: api
description: Kylrix HTTP API (/api/v1), Personal Access Tokens (PATs), rate limiting, developer scopes, and programmatic resource access.
---

# Kylrix HTTP API & Developer Platform (/api/v1)

## Authentication & scopes

- Auth discovery: call `GET /api/v1/auth/status?email=...` (or MCP `actor_auth_status`) first. It reports available signup/signin methods, whether an account exists, whether Telegram sign-in is connected, the recommended method, and recovery options. Authentication mirrors the web app: **no password signup, no instant bootstrap actor, and no public masterPass recovery**; retired `/auth/bootstrap`, `/auth/recover`, `/auth/signup`, and `/auth/account/password` return `410`.
- Email OTP signup/signin: `POST /api/v1/auth/otp/send` → `/auth/otp/verify` (MCP `send_email_otp` → `verify_email_otp`). Unknown emails create a verified account with personal workspace, managed vault, username, and a one-time full-scope PAT; existing emails sign in. Telegram OTP sign-in for existing accounts with a verified Telegram chat: `POST /auth/telegram/send` → `/auth/telegram/verify` (MCP `send_telegram_otp` → `verify_telegram_otp`). Existing email/password sign-in (`POST /auth/signin` / `sign_in_actor`) works only when status reports `emailPasswordSignin: true`. Recovery uses email OTP, an existing session, or owner-approved pairing/OAuth.
- All authenticated programmatic requests use Personal Access Tokens (PATs) via Bearer auth: `Authorization: Bearer kyl_pat_...`.
- Scopes are enforced per endpoint (`notes:read`, `notes:write`, `goals:read`, `workspaces:read`, `vault:read`, etc.).
- Agent keys, workspace keys, and collaborator keys authenticate the same way. Agent keys are not subject to per-tier key-count limits.
- Entities created via API inherit the authenticated human user account (`userId`).

## Base URI

- Official API base URI: `https://kylrix.tech/api/v1`.
- Switch servers with `kylrix server switch <url>`. Do not hardcode local hosts for integrations; use a local instance only when explicitly testing one.

## Endpoints & resource coverage

- REST coverage for ideas/notes, goals, workspaces, events, forms, flows, feed, articles, threads, chats, objects, collaborators, pairing, billing/payments, and tokens.
- Payments over HTTP: `GET /billing/status`, `POST /billing/checkout`, `GET /billing/payments`, `GET /billing/payments/:id`, `POST /billing/payments/:id/refresh|cancel|resume`, `GET /billing/coins`, `POST /billing/claim`. Payment intents include `status` (`awaiting_payment`, `confirming`, `completed`, `underpaid`, `expired`, `failed`, `cancelled`), `nextAction`, `amountRemainingUsd`, `expiresAt`, `pollAfterMs`, provider/method, and hosted URL or instructions. Signed provider webhooks are authoritative and idempotent; there is no client mark-paid path.
- Chat replies: `GET /chats/:id/messages` returns `replyTo` when a message replies to another; `POST /chats/:id/messages` (and `POST /chats` with `conversationId`) accepts `replyToMessageId` (aliases `replyToId`, `replyTo`, `reply_to`) to link the reply and keep it in the source channel.
- `GET /objects` returns the unified object graph of workspace-linked objects visible to the caller.

## Device pairing (/api/v1/pairing)

- Flow: `POST /pairing/request` → user approves at `/pair?code=...` → client polls `POST /pairing/exchange`.
- Approval resolves the user from the authenticated request only (signed-in session cookie or Bearer token); never trust a `userId` sent in an approve body.
- `exchange` is one-time and consumes the grant. Integrations that only need to check whether a device is approved should use the non-consuming status lookup instead of exchanging.

## Rate limits & quotas

- Free: 30 req/min, 500 req/day. Pro: 600 req/min, 50,000 req/day. Teams: 3,000 req/min, 500,000 req/day.
- Limits apply identically to REST and MCP requests because both authenticate and meter the same account.
- Request payload limit: ~256 KB.
- 429 responses include `Retry-After` and JSON fields (`error`, `type`, `tier`, `limit`, `window`, `remaining`, `reset_at`, `reset_at_iso`, `retry_after_sec`, `hint`). Responses also include `RateLimit-*` headers.
- Free AI compute is 0; BYOK keys skip the balance check, but external agent tool calls still consume the API/MCP quota.
- `notifyUser` drops inbox/email fallbacks after 5 messages per rolling 30 days on every plan; Telegram is never capped.

## Collaborator tokens (object-scoped keys)

- Collaborator tokens use the `kyl_ct_` prefix and grant a principal scoped to specific objects with a permission level (`read` / `write` / `admin`, or `viewer` / `editor` / `admin`). Grants can expire and can be revoked.
- Bound tokens only access their granted objects and exact object read/write routes; they do not inherit owner, workspace membership, public access, or vault/escrow access.
- Minting a collaborator token requires human `admin` permission on the object. The object type is auto-detected from the provided item id.
- REST: `GET|POST /api/v1/collaborators/tokens`, `GET|DELETE /api/v1/collaborators/tokens/:id`.
- MCP tools: `list_collaborator_tokens`, `create_collaborator_token`, `revoke_collaborator_token`.
- CLI: `kylrix collaborators key <itemId> [read|write|admin] [--type <type>] [--name <label>] [--expires <days>] [--json]` (mints a one-time key; `--json` emits `{ token, view }` for automation), `kylrix collaborators keys [--type] [--item]`, `kylrix collaborators revoke-key <tokenId>`.
- Settings UI: **Settings > Agent Keys → Item Keys** creates, lists, and revokes collaborator tokens, showing the one-time key once.
