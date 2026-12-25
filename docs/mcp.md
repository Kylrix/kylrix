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
| **Actor Auth (public)** | `bootstrap_actor`, `recover_actor` — callable without a token; IP-throttled |
| **Actor Auth (protected)** | `send_actor_email_verification`, `verify_actor_email`, `claim_actor_username`, `set_actor_master_password` |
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
| **Admin** | `list_admin_audit_logs`, `admin_operation` (requires the authenticated account's email in `ADMINS`, `security:read` for audit or `security:write` for operations, and personal user PAT or OAuth credentials; workspace, collaborator, delegated, and agent tokens are rejected) |
| **Trash** | `list_trash`, `restore_trash`, `purge_trash` |

Call `get_agent_guide` at session start. It returns a versioned onboarding guide with workspace-per-repo guidance and the exact `AGENTS.md` instruction block; when the returned `version` changes, replace the managed `<!-- kylrix:begin -->` block with the new `instructionsBlock`. The same guide is served locally by `kylrix mcp`, even for agent keys that lack profile scopes, and via `GET /api/v1/agent/guide`.

`create_workspace_invite` reuses an existing active invite with the same `scope` and `keychainScope` and only mints a new link when no match exists. Pass `noReuse: true` to explicitly request a brand-new link. Invite links are valid forever unless `expiresAt` or `expiresInDays` is supplied, and the invite list includes tracked viewers/joins (signed-in users or `Anonymous`).

Flow tools use the same executable step and trigger catalog as the web builder and REST API. Call `list_flow_templates` for ready-made recipes, `list_flow_primitives` for action/trigger ids and parameter names, `draft_flow` to turn a sentence into a validated draft, then `create_flow` with `steps`/`triggers` or `templateId`. `admin_operation` accepts an allowlisted `operation` (`stats`, `users.list`, `coupons.*`, `emails.send` (legacy transactional notifications), `emails.campaign.prepare` (sync selected contacts to a mailing list and prepare a Loops draft campaign; never sends), `emails.templates.list`, `emails.templates.create`, `emails.templates.update`, `emails.templates.delete`, `emails.recipients.list`, `emails.loops.status`, `emails.lists.create`, `emails.contacts.sync` (contacts only), `emails.campaign.sync` (draft-only, never sends), `emails.campaign.render` (Loops HTML preview; never sends), `emails.campaign.preview` (test preview email to up to 5 addresses), `seal.status`, `billing.overview`, `exports.generate`, `documents.generate`, `ai.analyze`) plus an `input` object; every invocation is audited.

---

## Authentication

### Instant actor bootstrap (no token required)

Unauthenticated `tools/call` requests can create a new actor with `bootstrap_actor`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "bootstrap_actor",
    "arguments": { "name": "My Agent" }
  }
}
```

It returns `accountId`, a one-time full-scope `token`, a personal workspace, managed key material, `limits`, `recovery`, and `nextSteps`.

- Default onboarding mints managed key material with zero prompts. Optional `masterPass` (16+ chars) wraps the managed MEK in a personal password keychain while **keeping managed unlock enabled** unless `disableManaged` / `selfCustodialOnly` is explicitly set. Self-custodial-only disables managed unlock and has no Kylrix recovery if the master password is lost.
- **No username until email verification:** call `send_actor_email_verification`, then `verify_actor_email`, then `claim_actor_username`. Before verification the actor is limited to 8 req/min and 125/day and is permanently wiped after 6 months of inactivity.
- Use the returned token via `Authorization: Bearer <token>` (recommended) or pass `bearerToken` as a tool argument on subsequent stateless `tools/call` requests.
- `recover_actor` (also unauthenticated) takes `accountId` + `masterPass` and returns a fresh full-scope token. Bootstrap and recovery are aggressively rate-limited per IP.
- Verifying an email lets the actor sign in on the web with Google/GitHub using that same email and reach the same account instantly.
- Anonymous MCP requests are throttled per IP; protected tools return `401` with OAuth discovery metadata when no credential is supplied.

### OAuth (no PAT required)

MCP clients that implement the MCP authorization spec can connect with just the endpoint URL:

- Resource metadata: `https://kylrix.tech/.well-known/oauth-protected-resource/mcp`
- Authorization server metadata: `https://kylrix.tech/.well-known/oauth-authorization-server`
- Dynamic client registration: `POST https://kylrix.tech/api/auth/oauth2/register` (PKCE required)

On first connect the client opens the Kylrix consent screen and receives a short-lived access token plus a refresh token. The MCP endpoint accepts both OAuth access tokens and PATs, and unauthenticated requests return `401` with a `WWW-Authenticate: Bearer resource_metadata="…"` challenge so clients can start the flow automatically.

Claude Code, Cursor, Gemini CLI, and VS Code support this discovery path. Clients without OAuth discovery can keep using a PAT.

- **PATs**: **Settings → Developers** (`kyl_pat_…`)
- **OAuth 2.1**: See [oauth2.md](./oauth2.md)
- **Agents**: See [agents.md](./agents.md)

## Unified with REST

MCP `tools/call` and `/api/v1/*` share **`ApiResources`**. Goal fields: **`sdk/contracts/goals.ts`**.
