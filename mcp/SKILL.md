---
name: mcp
description: >-
  Connect AI tools, Claude Code, Cursor, and autonomous agents to Kylrix via the
  Model Context Protocol (MCP) server. Provides stateless JSON-RPC over Streamable HTTP
  with full 1:1 parity for workspaces, ideas, goals, calendar, forms, flows, chats, moments, and agent sessions.
---

# Kylrix Model Context Protocol (MCP)

**Start here:** [docs/mcp.md](../docs/mcp.md)

## Endpoint

**Production (recommended):** `https://kylrix.tech/mcp` (Streamable HTTP; aliases `/api/v1/mcp` and `/api/mcp`)

Self-hosted? See [SELFHOST.md](../SELFHOST.md).

OAuth-capable clients need only the URL: the server exposes
`/.well-known/oauth-protected-resource/mcp`, dynamic client registration,
and a `401` + `WWW-Authenticate` challenge. PATs still work for clients without OAuth.

## Quick Start

### Hosted endpoint (recommended)

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp
```

Or add `https://kylrix.tech/mcp` as a Streamable HTTP server in Cursor, Claude Desktop, Codex, or VS Code. OAuth opens in your browser on first connect — no install or token required.

### Optional CLI setup

```bash
npm install -g @kylrix/cli
kylrix setup agent          # auto-detect tools, write MCP config, add AGENTS.md block
npx skills add kylrix/kylrix --skill kylrix-mcp
```

### Smithery (alternative)

Mint a PAT at [Settings → Developers](https://kylrix.space/settings?tab=developers) (`kyl_pat_…`), then:

```bash
npx -y @smithery/cli install kylrix/kylrix --client cursor
npx -y @smithery/cli install kylrix/kylrix --client claude
npx -y @smithery/cli install kylrix/kylrix --client windsurf
npx -y @smithery/cli install kylrix/kylrix --client codex
npx -y @smithery/cli install kylrix/kylrix --client antigravity
```

Smithery wires the official endpoint. Add your PAT when prompted.

### PAT header (clients without OAuth discovery)

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp \
  --header "Authorization: Bearer <YOUR_PAT_TOKEN>"
```

Copy [`.cursor/mcp.json.example`](../.cursor/mcp.json.example) → `.cursor/mcp.json` (do **not** commit tokens); add the PAT header if your client does not support OAuth.

Mint PAT: **Settings → Developers** on [kylrix.space](https://kylrix.space). Reload IDE after saving.

## Available MCP Tools

| Category | Tools |
|---|---|
| **Identity & Scopes** | `get_my_profile`, `get_token_info`, `list_available_scopes`, `refresh_token_scopes` |
| **Workspaces** | `list_workspaces`, `get_workspace`, `create_workspace`, `update_workspace`, `delete_workspace`, `list_workspace_collaborators`, `add_workspace_collaborator` |
| **Ideas** | `list_ideas`, `get_idea`, `create_idea`, `update_idea`, `delete_idea` |
| **Goals & Tasks** | `list_goals`, `get_goal`, `create_goal`, `update_goal`, `delete_goal` |
| **Calendar & Events** | `list_events`, `get_event`, `create_event`, `update_event`, `delete_event` |
| **Forms** | `list_forms`, `get_form`, `create_form`, `delete_form` |
| **Chats** | `list_chats`, `get_chat`, `list_chat_messages`, `send_chat_message` |
| **Flows** | `list_flows`, `get_flow`, `create_flow`, `delete_flow` |
| **Tags** | `list_tags`, `create_tag`, `delete_tag` |
| **Moments** | `list_moments`, `get_moment`, `create_moment`, `list_moment_comments`, `create_moment_comment` |
| **Threads** | `list_thread_messages`, `create_thread_message` |
| **Agent Sessions** | `list_agent_sessions`, `get_agent_session`, `create_agent_session` |
| **Trash** | `list_trash`, `restore_trash`, `purge_trash` |

## Architecture

- **Streamable HTTP & SSE**: Next.js (`/api/v1/mcp`).
- **Unified with REST**: MCP → `ApiResources` (same as `/api/v1/*`).
- **Auth**: `kyl_pat_…` PATs and OAuth 2.1 tokens.

Full docs: [docs/mcp.md](../docs/mcp.md)
