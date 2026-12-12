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

## 7. Kylie Sidebar Session Resolution (Local-First, Do Not Regress)
- Opening the topbar Kylie panel must land on a **conversation**, never a workspace/session picker. History lives behind the header `History` icon only.
- Resolution order (`ensureSessionForWorkspace` in `AgenticPanelContent`):
  1. Last activated session cached for this workspace (`AgenticSessionLocalStore.getActiveSessionId(uid, workspace)`).
  2. The workspace default session (`workspaceDefaultSessionId(uid, scope)` — deterministic `wsdef_*` id).
  3. Any cached general session in the workspace.
  4. `ensureWorkspaceDefaultAgentSessionSecure` (single server call, cold cache only).
  5. `ensureLocalWorkspaceDefaultSession` offline fallback; materialized on next send.
- **One workspace default session per workspace**: deterministic id from `lib/agentic/session-scope.ts`, `targetType/targetId` left null so it counts as a general session, `metadata: {"isWorkspaceDefault":true}`, workspace-stamped + `project_objects` join. Unlimited regular sessions still coexist.
- Active session ids are stored **per workspace** in LocalEngine (`f_agent_active_sessions_<uid>` map, legacy personal key still mirrored). Never write one global active id.
- Object sidekick sessions always carry `targetType`/`targetId`; they are never auto-adopted by the general sidebar. They still appear in the history drawer and reopen via `kylrix:open-sidekick`.
- Sending a prompt resolves the session **before** the optimistic write and passes `sessionId` + `workspaceId` into `runInstantAgenticRequest`, so no throwaway `session_<timestamp>` drafts are minted. `TelemetryService.saveSession` accepts a scope so first-turn inserts are workspace-stamped.
- `TelemetryService.loadSession(uid, explicitId)` never falls back to another session when the explicit id is missing (local defaults are materialized under their own id instead of drifting into someone else's conversation).

## 8. Workspace Copilot Drawer (Topbar Icon) Landing (Do Not Regress)
- The topbar "Workspace Copilot" icon (`topbar-sidekick-button` → `WorkspaceCopilotDrawer`) opens straight into a **conversation**, never the session list.
- Landing resolution mirrors the Kylie panel: last activated session for the workspace (LocalEngine map) → any cached chat session in scope → deterministic `wsdef_*` workspace default (`ensureWorkspaceDefaultAgentSessionSecure`, one server call only on cold cache) → offline `ensureLocalWorkspaceDefaultSession`.
- Conversations paint from LocalEngine (`AgenticSessionLocalStore.getSession` chat history, else the `f_agent_msgs_<id>` cache) and reconcile with the server silently; the 9s external-agent poll refreshes both state and cache.
- History lives behind the header `History` icon (`Session history` view with Workspace/Personal/All tabs). The `New` action reuses an existing empty chat in scope before creating a row, and new sessions are created with `targetType/targetId = null` so they are general sessions shared with the Kylie sidebar.
- Opening/deleting a session writes the per-workspace active id (`setActiveSessionId(uid, id, scope)`) and, on delete, resolves the default instead of dumping the user back into the list.

## 9. Cross-Harness Continuity: Checkpoints, Briefs, Resume (v0.1)
Hand-off between harnesses (Claude Code ↔ Codex ↔ this app ↔ phone) syncs **checkpoints**, never transcripts. External tool transcripts stay external; the shared session is the rendezvous point.

### Schema
- `agentic_session_checkpoints`: `id`, `session_id`, `user_id`, `workspace_id`, `seq` (monotonic per session, `COALESCE(MAX(seq),0)+1`), `kind` (`progress|decision|handoff|milestone|blocker|note`), `title`, `summary` (required, ≤8000), `state` JSON (≤24000: `status`, `next`, `decisions[]`, `open[]`, `blockers[]`, `files[]`, `tests`), `refs` JSON, `repo`, `branch`, `commit_ref`, `harness`, `author`, `dedupe_key`, timestamps.
- Unique indexes: `(session_id, seq)` and partial `(session_id, dedupe_key) WHERE dedupe_key IS NOT NULL`. `createSessionCheckpoint` retries 3× on seq collision and returns the existing row on dedupe.
- DDL lives in `turso-schema.sql` **and** `ensureAgentSessionSchema()` (`lib/services/internal/agent-session-schema.ts`) so fresh and old DBs converge. `ensureAgentSessionSchema` is process-cached: a long-lived process won't create the new table until restart.
- Core module: `lib/agentic/session-checkpoints.ts` (shape/list/create/summarize/resume helpers; folding is invoked only by resume).

### Watermark, not timestamps
- Summary position is `throughSeq` (highest checkpoint `seq` folded into the current brief). Timestamps are unreliable under clock skew, reordering, and backfilled checkpoints; seq is total-ordered per session.
- `summarizeSessionCheckpoints` only reads `seq > brief.throughSeq`, so repeated calls are idempotent-ish (no new checkpoints → `created:false`), and insert-only checkpoints can never be double-counted.
- Brief versions are immutable snapshots in `contexts` (`type='agent_session_brief'`, metadata `{sessionId, version, throughSeq}`). Never overwrite an old version — that is how prior context survives app changes.
- Current brief pointer is cached in `agentic_sessions.metadata.agentBrief` / `agentBriefContextId` / `agentBriefVersion`.

### Resume resolution order
`resumeAgentSession`: explicit `sessionId` → latest session for `repo` (git origin, `findLatestSessionIdForRepo` over checkpoints) → latest workspace session. Consolidation is application-owned: resume always folds checkpoints after the brief watermark; there is no public summarize endpoint, param, or command. Returns `{session, brief, checkpoints, recent, workspace, handoff}` where `handoff` is markdown with Start here / Brief / Open threads / Blockers / Decisions / Recent checkpoints / Resume protocol.

### Surfaces (keep in parity)
- REST: `GET|POST /api/v1/agents/sessions/:id/checkpoints`, `GET .../brief`, `GET /agents/resume`. Summarization is internal only.
- MCP: `resume_agent_session`, `checkpoint_agent_session`, `list_agent_session_checkpoints`, `get_agent_session_brief`. No summarize tool.
- CLI: `kylrix agents checkpoint <id> [summary] [--kind --next --decisions --open --blockers --files --tests --repo --branch --commit --dedupe-key --refs --json]`, `agents checkpoints <id>`, `agents brief <id>`, `agents resume [--session --repo --since-seq --json]`. No summarize command.
- `detectGitRepo()` uses `git remote get-url origin`; prefer explicit `--repo` when HEAD has no origin.

### Agent protocol
1. On pickup: `kylrix agents resume` first; do not re-read full chats.
2. Write a checkpoint at every milestone, decision, blocker; make `summary` concrete and `next` a single actionable step.
3. Let resume fold checkpoints; never hand-edit brief snapshots and never expose a summarize step to harnesses.
4. Keep continuity in checkpoints, not ideas/goals/notes — those have their own sync paths.
5. One Kylrix workspace per codebase; multiple sessions per workspace is the expected shape.

## Shared Agent Sessions (Collaboration)

Agent sessions are first-class shareable objects (`resourceType: 'agent_session'`, canonical alias `agentsession`/`session`). Sharing goes through the universal `collaborators` table and the single oracle in `lib/access/object-access.ts`.

- Viewer: read session + messages/checkpoints/brief. Editor: post messages and checkpoints, rename/pin. Admin: delete. Owner is `agentic_sessions.user_id`; collaborators never become the owner.
- `lib/actions/agent-sessions.ts` resolves sessions with `canAccessObject` (`fetchAccessibleSession`) and `listAgentSessionsSecure` unions `listAccessibleForeignObjectIds({kind:'agent_session'})` with the actor's own rows, filtered by scope and `isMemory`.
- `lib/actions/agentic.ts` `listAgentSessions` (used by the Kylie sidebar) does the same union; without it, shared sessions were invisible outside the copilot drawer.
- REST `ApiResources` uses the same oracle for get/list/update/delete/messages/checkpoints/brief/resume, so REST/MCP/CLI/web see identical access.
- Workspace join rows (`entity_kind = 'agent_session'`) still provide inheritance; `workspace-payloads.ts` maps `agent_session`/`agentsession`/`agentic_session` → `schema.agenticSessions`.
- UI: `CollaboratorsButton` renders in `WorkspaceCopilotDrawer`, `AgenticPanelContent`, and the agent drawer. `ShareNoteDrawer` has an `agent_session` config (Collaborator/Viewer/Editor/Admin).
- Invites resolve titles from `sessionTitle || context`; CTA deep-links to `/agents/session/<id>`.
