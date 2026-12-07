---
name: agentic.runtime
description: In-app agent runtime, agentic sessions and session messages, external agent (Claude Code / Codex / MCP) memory sync, agent drawers, tools registry, execution sandboxing, client executor, and Vercel AI SDK integration.
---

# In-App Agent Runtime & Execution Sandbox

## 1. In-App Agent Experience
- Integrated agent drawers and interactive chat panels powered by Vercel AI SDK.
- Support for tool registration, client-side tool execution, and contextual state hydration.
- Two entry points share one memory model:
  - **Workspace copilot** (topbar Bot) → `WorkspaceCopilotDrawer`, a session workbench (scope tabs, session list, rename/pin/delete, chat).
  - **Object sidekick** → `SidekickDrawer`, a per-object thread that also syncs into the same session memory.

## 2. Execution Sandbox & Safety Engine
- Strict ownership verification before executing mutating tools.
- Layered confirmation bottom sheets for sensitive tool executions without resetting chat context.

## 3. Session Memory Model (Do Not Regress)
- **Two tables, one feature**:
  - `agentic_sessions` = the memory container / thread header (owner, title, scope, harness, pin, status).
  - `agentic_session_messages` = the conversation (id, session_id, user_id, role, content, source, author, metadata, blocks, created_at).
- `chat_history` on `agentic_sessions` is a **legacy mirror**, capped at 200 entries. It exists for old clients and the LLM transcript; it is not the source of truth.
- **One writer per turn**: `recordSessionMessage()` inserts the message row, appends to `chat_history`, bumps `updated_at`, seeds `session_title` from the first user turn, and broadcasts `agentic_session_messages` realtime. Never hand-write `chat_history` in parallel with it.
- `insertSessionMessageRow()` inserts + broadcasts **without** touching history — use it only when the caller already persisted `chat_history` (the object summary path does).
- Reads are dual-source: `listSessionMessagesForSession()` returns the messages table when rows exist, otherwise falls back to `chat_history` (sessions created before the messages table). An empty thread must never be returned when legacy history exists.
- `ensureAgentSessionSchema()` is process-cached and idempotent: creates the messages table/indexes and backfills later session columns (`session_title`, `status`, `workspace_id`, `harness`-era fields). Call it before any raw table access.

## 4. Scopes: Workspace vs Personal vs All (STRICT)
- **Workspace session**: stamped `is_workspace = true`, `project_id = <ws>`, `workspace_id = <ws>`, and linked through `project_objects` (`entity_kind = 'agent_session'`). Visible in the workspace tab.
- **Personal session**: no workspace columns, `is_workspace` false/null. Visible in Personal and All.
- **All**: every session the human owns, including ones in workspaces the user has switched away from. This is the anti-"my session is gone" escape hatch — always ship it.
- People are lazy about workspaces. Default the copilot tab to Workspace only when a real workspace is active; otherwise Personal. Never hide session creation behind a workspace.
- The API/MCP actor is always the human owner (`user_id`), even when Claude Code/Codex creates or posts. External agents never become separate accounts.

## 5. External Agent Bridge (REST + MCP)
- REST (`/api/v1/agents/...`):
  - `GET /agents/sessions?scope=workspace|personal|all&workspaceId=...&harness=...`
  - `POST /agents/sessions` → create (optional `workspaceId`, `title`, `harness`)
  - `GET|PATCH|DELETE /agents/sessions/:id` → detail / rename·pin·status / delete (messages cascade)
  - `GET /agents/sessions/:id/messages?since=&limit=` and `POST .../messages` (`content`, `role`, `source`, `author`)
- MCP tools: `list_agent_sessions`, `get_agent_session`, `create_agent_session`, `update_agent_session`, `list_agent_session_messages`, `post_agent_session_message`.
- A phone prompt ("we need to add feature X") can be posted to a session; Claude Code/Codex read that session, work in their own transcript, and post a reply back — the user sees it in the app within one poll (9s copilot, 10s sidekick). External tool transcripts are **not** uploaded; only the shared session messages are.
- Harness sessions (`harness`, mirror routes) still exist for read-only prompt/tool-call mirrors and require `agents:harness`. Their messages also live in the messages table.

## 6. Drawer Invariants
- Workspace copilot caches sessions and threads in LocalEngine (`f_agent_sessions_<uid>_<scope>_<ws>`, `f_agent_msgs_<sessionId>`) for instant paint, then reconciles with the server. Signature-compare before `setMessages` so polling does not re-render or yank scroll every tick.
- Sidekick drawer polls `listAgentSessionMessagesSecure(sessionId)` while open; external replies replace the local thread without duplicating optimistic rows (signature includes message id + content length).
- Sending through `executeSidekickChat` records the user turn **before** the LLM call and the assistant turn after it. Do not also insert messages from the UI, or every turn duplicates.
- Deleting a session deletes its message rows first, then the session row.
- Rename inline, pin/unpin optimistic with rollback on error, delete behind a confirm. Title seeding: UI-created sessions start as "New session" and are renamed from the first prompt after a successful reply.
