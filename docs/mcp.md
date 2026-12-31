# Kylrix Model Context Protocol (MCP) Server

[![smithery badge](https://smithery.ai/badge/kylrix/kylrix)](https://smithery.ai/servers/kylrix/kylrix)

Connect Cursor, Claude Desktop, Claude Code, and autonomous terminal agents to your persistent memory and zero-exposure agent secrets in Kylrix.

**→ [Wire any agent in 60 seconds](./integrations.md)**

---

## Endpoint

**Production (recommended):** `https://kylrix.tech/mcp` — Streamable HTTP

Aliases: `https://kylrix.tech/api/v1/mcp` and `https://kylrix.tech/api/mcp` (same server).

Self-hosted? See [SELFHOST.md](../SELFHOST.md) for your instance URL.

---

## Quick Connect

### 1. Hosted endpoint (recommended)

Paste `https://kylrix.tech/mcp` into any MCP client as a Streamable HTTP server. OAuth opens in your browser on first connect — no CLI, install, or token required.

Claude Code:

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp
```

Cursor / Claude Desktop / Codex / VS Code:

```json
{
  "mcpServers": {
    "kylrix": {
      "type": "http",
      "url": "https://kylrix.tech/mcp"
    }
  }
}
```

### 2. PAT header (clients without OAuth discovery)

Mint a PAT at [Settings → Developers](https://kylrix.tech/settings?tab=developers) (`kyl_pat_…`), then:

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp \
  --header "Authorization: Bearer <YOUR_PAT_TOKEN>"
```

Copy [`.cursor/mcp.json.example`](../.cursor/mcp.json.example) → `.cursor/mcp.json` (never commit tokens).

```json
{
  "mcpServers": {
    "kylrix": {
      "type": "http",
      "url": "https://kylrix.tech/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_PAT_TOKEN>"
      }
    }
  }
}
```

### 3. Smithery (alternative installer)

Mint a PAT at [Settings → Developers](https://kylrix.tech/settings?tab=developers) (`kyl_pat_…`), then:

```bash
npx -y @smithery/cli install kylrix/kylrix --client cursor
npx -y @smithery/cli install kylrix/kylrix --client claude
npx -y @smithery/cli install kylrix/kylrix --client windsurf
npx -y @smithery/cli install kylrix/kylrix --client codex
npx -y @smithery/cli install kylrix/kylrix --client antigravity
```

---

## Available MCP Tools

| Category | Tools |
|---|---|
| **Actor Auth (public)** | `actor_auth_status`, `send_email_otp`, `verify_email_otp`, `send_telegram_otp`, `verify_telegram_otp`, `sign_in_actor` — callable without a token; IP-throttled |
| **Secret Generator (public)** | `generate_secret` — callable without a token; IP-throttled. Generates arbitrary random secrets (default length 24, presets, custom alphabet, class toggles, ambiguous-character filtering, prefix/suffix). Vault tools also accept `generatePassword`, `generateFields`, and per-field `{ "generate": true }` directives. |
| **Actor Auth (protected)** | `send_actor_email_verification`, `verify_actor_email`, `claim_actor_username`, `set_actor_master_password` (existing authenticated accounts only) |
| **Billing & Payments** | `get_billing_status`, `create_billing_checkout`, `claim_billing_coupon`, `list_billing_payments`, `get_billing_payment`, `refresh_billing_payment`, `cancel_billing_payment`, `resume_billing_payment` |
| **Identity & Scopes** | `get_agent_guide`, `get_my_profile`, `get_token_info`, `list_available_scopes`, `refresh_token_scopes` |
| **Workspaces** | `list_workspaces`, `get_workspace`, `create_workspace`, `update_workspace`, `delete_workspace`, `list_workspace_collaborators`, `add_workspace_collaborator`, `update_workspace_collaborator`, `list_workspace_invites`, `create_workspace_invite`, `update_workspace_invite`, `revoke_workspace_invite` |
| **Ideas** | `list_ideas`, `get_idea`, `create_idea`, `update_idea`, `delete_idea` |
| **Goals & Tasks** | `list_goals`, `get_goal`, `create_goal`, `update_goal`, `delete_goal` |
| **Calendar & Events** | `list_events`, `get_event`, `create_event`, `update_event`, `delete_event` |
| **Forms** | `list_forms`, `get_form`, `create_form`, `delete_form` |
| **Chats** | `list_chats`, `get_chat`, `list_chat_messages`, `send_chat_message` (prefer `replyToMessageId` for direct replies; it links the reply, returns `replyTo`, and keeps it in the source channel) |
| **Flows** | `list_flows`, `list_flow_templates`, `list_flow_primitives`, `draft_flow`, `get_flow`, `create_flow`, `update_flow`, `delete_flow`, `run_flow`, `install_flow`, `uninstall_flow`, `list_flow_runs` |
| **Tags** | `list_tags`, `create_tag`, `delete_tag` |
| **Feed & Articles** | `list_feed`, `get_feed_item`, `create_feed_item`, `update_feed_item`, `delete_feed_item`, `list_feed_publishable`, `publish_to_feed`, `unpublish_from_feed`, `attach_feed_object`, `detach_feed_object`, `create_article`, `list_article_chapters`, `add_article_chapter`, `remove_article_chapter`, `reorder_article_chapters` |
| **Threads** | `list_thread_messages`, `create_thread_message` |
| **Agent Sessions** | `list_agent_sessions`, `get_agent_session`, `create_agent_session` |
| **Harnesses & Drivers** | `register_harness`, `list_harnesses`, `get_harness`, `list_agent_drivers`, `claim_agent_driver`, `heartbeat_agent_driver_claim`, `release_agent_driver_claim`, `list_agent_instructors`, `grant_agent_instructor`, `revoke_agent_instructor` |
| **Admin** | `list_admin_audit_logs`, `admin_operation` (requires the authenticated account's email in `ADMINS`, `security:read` for audit or `security:write` for operations, and personal user PAT or OAuth credentials; workspace, collaborator, delegated, and agent tokens are rejected) |
| **Trash** | `list_trash`, `restore_trash`, `purge_trash` |

Call `get_agent_guide` at session start. It returns a versioned onboarding guide with workspace-per-repo guidance and the exact `AGENTS.md` instruction block; when the returned `version` changes, replace the managed `<!-- kylrix:begin -->` block with the new `instructionsBlock`. The same guide is served locally by `kylrix mcp`, even for agent keys that lack profile scopes, and via `GET /api/v1/agent/guide`.

Harness tools identify each harness/machine (headers `X-Kylrix-Harness`/`X-Kylrix-Machine-*`, `register_harness`, with `initialize.clientInfo` fallback), list harnesses/agents/claims before driving, and use advisory claims with heartbeat/release and lease expiry so multiple harnesses and machines can coordinate. By default agents/harnesses accept instructions only from their owner account; another user, agent, or harness needs an owner-only `grant_agent_instructor` grant, and workspace membership never grants agent-session or shared workspace-inbox access. Agent tokens cannot grant or revoke instructor access.

`create_workspace_invite` reuses an existing active invite with the same `scope` and `keychainScope` and only mints a new link when no match exists. Pass `noReuse: true` to explicitly request a brand-new link. Invite links are valid forever unless `expiresAt` or `expiresInDays` is supplied, and the invite list includes tracked viewers/joins (signed-in users or `Anonymous`).

Flow tools use the same executable step and trigger catalog as the web builder and REST API. Call `list_flow_templates` for ready-made recipes, `list_flow_primitives` for action/trigger ids and parameter names, `draft_flow` to turn a sentence into a validated draft, then `create_flow` with `steps`/`triggers` or `templateId`. `admin_operation` accepts an allowlisted `operation` (`stats`, `users.list`, `coupons.*`, `emails.send` (legacy transactional notifications), `emails.campaign.prepare` (sync selected contacts to a mailing list and prepare a Loops draft campaign; never sends), `emails.templates.list`, `emails.templates.create`, `emails.templates.update`, `emails.templates.delete`, `emails.recipients.list`, `emails.loops.status`, `emails.lists.create`, `emails.contacts.sync` (contacts only), `emails.campaign.sync` (draft-only, never sends), `emails.campaign.render` (Loops HTML preview; never sends), `emails.campaign.preview` (test preview email to up to 5 addresses), `seal.status`, `billing.overview`, `exports.generate`, `documents.generate`, `ai.analyze`) plus an `input` object; every invocation is audited.

---

## Authentication

Authentication mirrors the web app. There is **no password signup, no instant bootstrap actor, and no public masterPass recovery**. Retired tools such as `bootstrap_actor` and `recover_actor` are gone; HTTP equivalents return `410`.

### Discover methods first (public)

Call `actor_auth_status` before choosing a method. Pass `email` to learn whether the account exists, whether Telegram sign-in is connected, available signup/signin methods, the recommended method, and recovery options. A known account with a verified Telegram connection reports `telegram_otp` availability; deployments without a bot report it unavailable.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "actor_auth_status",
    "arguments": { "email": "you@example.com" }
  }
}
```

### Email OTP signup / sign-in (public)

1. `send_email_otp` with `{ "email": "you@example.com" }` emails a 6-digit code; the code is never returned.
2. `verify_email_otp` with `{ "email", "code", "name?" }`.

Unknown emails create a verified account with a personal workspace, managed vault, auto-assigned username, and a one-time full-scope bearer token (`kyl_pat_...`). Existing emails sign in and return a fresh token. Use the token via `Authorization: Bearer <token>` (recommended) or pass `bearerToken` alongside subsequent stateless `tools/call` arguments.

### Telegram OTP sign-in (public, existing accounts)

For existing accounts with a verified Telegram connection:

1. `send_telegram_otp` with `{ "email": "you@example.com" }`.
2. `verify_telegram_otp` with `{ "email", "code" }`.

Telegram OTP is sign-in only and never creates accounts. It requires the deployment bot and a verified Telegram chat. For recovery, prefer email OTP or owner-approved pairing/OAuth.

### Existing email/password sign-in

`sign_in_actor` accepts `{ "email", "password" }` **only for existing accounts and only when `actor_auth_status` reports `emailPasswordSignin: true`**. Password signup and password setup are permanently disabled.

### Existing authenticated accounts

Protected tools `send_actor_email_verification`, `verify_actor_email`, `claim_actor_username`, and `set_actor_master_password` remain for verified-email management, username claims, and keychain master passphrase setup on existing accounts.

### OAuth (no PAT required)

MCP clients that implement the MCP authorization spec can connect with just the endpoint URL:

- Resource metadata: `https://kylrix.tech/.well-known/oauth-protected-resource/mcp`
- Authorization server metadata: `https://kylrix.tech/.well-known/oauth-authorization-server`
- Dynamic client registration: `POST https://kylrix.tech/api/auth/oauth2/register` (PKCE required)

On first connect the client opens the Kylrix consent screen for human approval and receives a short-lived access token plus a refresh token. The MCP endpoint accepts both OAuth access tokens and PATs, and unauthenticated protected calls return `401` with a `WWW-Authenticate: Bearer resource_metadata="…"` challenge so clients can start the flow automatically.

OAuth approval is workspace-scoped: the consent screen defaults to **All workspaces** (including future workspaces), supports selecting one or more specific workspaces, and enables **Create workspaces** by default so the client can mint workspaces that remain accessible to that same client. Restricted OAuth clients get `403 workspace_not_allowed` for out-of-scope workspace data and cannot use account-wide exports, notifications, scheduler jobs, or unscoped flow installation/binding listings. See [oauth2.md](./oauth2.md#workspace-authorization).

Claude Code, Cursor, Gemini CLI, and VS Code support this discovery path. Clients without OAuth discovery can use a PAT, owner-approved device pairing, or public auth discovery/OTP tools. Anonymous MCP requests are throttled per IP.

### Billing and payments over MCP

`get_billing_status` and `create_billing_checkout` return normalized payment intents with `status`, `nextAction` (message, instructions, URLs), `amountRemainingUsd`, `expiresAt`, `pollAfterMs`, provider/method, and hosted URL or instructions. Follow a checkout with `list_billing_payments`, `get_billing_payment`, `refresh_billing_payment`, `cancel_billing_payment`, and `resume_billing_payment`. Signed provider webhooks are authoritative and idempotent; there is no client mark-paid path. Fully discounted passes can be applied with `claim_billing_coupon`.

- **PATs**: **Settings → Developers** (`kyl_pat_...`)
- **OAuth 2.1**: See [oauth2.md](./oauth2.md)
- **Agents**: See [agents.md](./agents.md)
- **Payments**: See [billing.md](./billing.md)

## Unified with REST

MCP `tools/call` and `/api/v1/*` share **`ApiResources`**. Goal fields: **`sdk/contracts/goals.ts`**.
