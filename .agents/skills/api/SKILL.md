---
name: api
description: Kylrix HTTP API (/api/v1), Personal Access Tokens (PATs), rate limiting, developer scopes, and programmatic resource access.
---

# Kylrix HTTP API & Developer Platform (/api/v1)

## 1. Authentication & Scopes
- All programmatic requests authenticate via Personal Access Tokens (PATs) using Bearer auth: \`Authorization: Bearer kyl_pat_...\`.
- Scopes are enforced per endpoint (\`notes:read\`, \`notes:write\`, \`goals:read\`, \`workspaces:read\`, \`vault:read\`, etc.).

## 2. Official API Base URI
- The official deployment base URI is \`https://www.kylrix.space/api/v1\`. The CLI is configured to the official web URI by default; switch servers with \`kylrix server switch <url>\`.
- Do not hardcode local hosts (such as \`localhost:3005\`) or require a local server for normal integrations. Use a local instance only when explicitly testing one.
- Entities created via API inherit the authenticated human user account (\`userId\`).

## 3. Endpoints & Resource Coverage
- Complete REST coverage for notes, goals, workspaces, events, forms, moments, threads, feeds, and tokens.
- `GET /objects` (unified graph) must read `workspace_objects`, joined to workspaces visible through `listWorkspacesTurso(actor.userId)`. The Appwrite-era `objects` table is dead and frozen at 2026-10-09; reading it reports 94 stale joins and makes every recent create look unlinked.

## 4. Device Pairing (/api/v1/pairing)
- Flow: `POST /pairing/request` → user approves at `/pair?code=...` → client polls `POST /pairing/exchange`.
- Sessions persist in the Better Auth `verification` table (identifiers `pairing:user:<CODE>` / `pairing:device:<deviceCode>`), NOT process memory. Serverless instances do not share memory, so any in-memory-only store breaks verify/approve/exchange across instances.
- Approval resolves the user exclusively from the request (Better Auth cookie or Bearer). Never trust a `userId` in the approve body.
- `exchange` is one-time (consumes the punch token). Integrations that only need identity (e.g. Discord `check_pair`) must use `PairingService.peekPairingStatus(deviceCode)`, which never consumes the grant.

## Plan quotas (single source: `lib/entitlements/limits.ts`)

- Free: 5 req/min, 50 req/day. Pro: 600/min, 50,000/day. Teams: 3,000/min, 500,000/day.
- These windows apply identically to REST and MCP (any client, including Discord bridges) because both resolve through `lib/api/guard.ts` → `enforceApiRateLimits`.
- Agent keys are **unlimited on all plans** (agent keys = PATs = workspace keys; one mint path in `lib/services/pats.ts`). Never reintroduce per-tier key-count limits or a global active-token ceiling.
- Free AI compute is 0; BYOK keys skip the balance check, but external agent tool calls still consume the API/MCP quota above.
- `notifyUser` drops inbox/email fallbacks after 5 messages per rolling 30 days on every plan; Telegram is never capped.

## Collaborator tokens (object-scoped agent keys, TanStack app)

- PATs/agent/workspace/collaborator keys all live in Better Auth's `@better-auth/api-key` plugin (`api_keys` table, model `apikey`). Domain fields (`category`, `agentId`, `workspaceId`, AET envelope) are stored in plugin `metadata`; scopes map to plugin `permissions` as `{ resource: ['read', 'write'] }`.
- `apps/web/src/server/pats.ts` is the thin adapter: `mintScopedTokenForUser`, `verifyBearer`, plugin rate-limit errors mapped to `TokenRateLimitError` (429 + `retry-after` seconds; plugin `tryAgainIn` is milliseconds). Never cache `verifyBearer`; the plugin increments usage atomically.
- Collaborator tokens (`kyl_ct_` prefix, category `collaborator_token`) are object-scoped principals: `token_grants` stores `resource_type`, `resource_id`, `permission` (`viewer` | `editor` | `admin`, aliases `read` | `write` | `admin`), `expires_at`, `revoked_at`. Inactive/revoked grants fail verification. Flow grants store the canonical `workflows.workflow_id`, and guards accept either row id or workflow id.
- One access oracle: `server/access.ts` (`resolveResourceAccess` / `resolveUserResourceAccess`). Bound tokens never inherit owner, workspace membership, public access, AET/enclave, or owner escrow/managed MEK. Views derive from grant; editor/admin add `:write` scopes and admin satisfies write routes. Minting requires human `admin` on the object and accepts only `resourceId` (type auto-detected across supported objects; optional `resourceType`).
- REST: `GET|POST /api/v1/collaborators/tokens`, `GET|DELETE /api/v1/collaborators/tokens/:id`; MCP tools `list_collaborator_tokens`, `create_collaborator_token`, `revoke_collaborator_token`. Bound-token requests are allowlisted in `assertBoundTokenRequest` / `assertBoundMcpTool` to exact object read/write routes only (plus `GET|DELETE /token`); semantic search and Discord link reject bound tokens.
- Settings UI: `Settings > Agent Keys` → `Item Keys` creates/lists/revokes collaborator tokens (name, item type, item id, read/write/admin, expiry) and shows the one-time key once with grant details. CLI: `kylrix collaborators key <itemId> --permission read|write|admin` (type optional/auto-detected; `--json` prints `{ token, view }` for automation), `kylrix collaborators keys`, `kylrix collaborators revoke-key <tokenId>`.
