---
name: kylrix-mcp
description: Operate the human's Kylrix workspace through MCP — ideas/notes, goals, events, forms, flows, chats, workspaces, tags, and vault. Use when the user asks to save ideas, plan or track work, post updates, search their workspace, or share project context.
---

# Kylrix for agents

Kylrix is the human's local-first workspace and memory. It holds notes/ideas, goals, events, forms,
flows, chats/inbox, workspaces, tags, and vault items. You read and write it so plans, decisions, and
context survive across sessions and across tools.

Everything you create is owned by the signed-in human account. Inside a workspace it is also linked
to that workspace (`isWorkspace` + `projectId` + the `project_objects` join), so it appears exactly
where the human expects.

## Connect

- Transport: local stdio bridge (`kylrix mcp`), written by `kylrix setup agent`. It reads credentials from the managed keychain.
- Hosted endpoint: https://www.kylrix.space/api/v1/mcp (Streamable HTTP)
- CLI: `kylrix <domain> <command>` (same auth, local-first cache, then sync)
- REST fallback: https://www.kylrix.space/api/v1
- Sign in or rotate credentials: `kylrix login` · https://www.kylrix.space/settings?tab=developers

## Start of session

1. `kylrix sync --verify` — confirms auth and connectivity.
2. `kylrix workspaces list` — see available workspaces.
3. `kylrix ws switch <name>` — enter the workspace the work belongs to.
4. Use MCP tools for all reads/writes. List before acting; do not guess IDs.

## Domains

- **ideas / notes** — `list_ideas`, `get_idea`, `create_idea`, `update_idea`, `delete_idea`
- **goals** — `list_goals`, `create_goal`, `update_goal`; statuses: `todo | in_progress | done | blocked`
- **events** — `list_events`, `create_event`
- **forms** — `list_forms`; responses and live preview
- **flows** — `list_flows`; run and manage automations
- **chats / inbox** — `list_chats`, `send_chat_message`; the `general` channel is implicit
- **workspaces** — `list_workspaces`; switch with `kylrix ws switch <name>`; collaborators and joins
- **tags & trash** — `list_tags`, `list_trash`
- **vault** — vault item metadata and CRUD; secrets stay encrypted
- **platform** — agents, scheduler, export/import, search, self-hosting

## Tool flow examples

- "Save this idea" → `create_idea` with a clear title, the body, and relevant tags.
- "What am I working on?" → `list_goals` (filter active statuses) then `list_events` for what is due.
- "Tell the team" → `list_chats` to find the conversation, then `send_chat_message`.
- "Put this in workspace X" → `list_workspaces`, switch context, then create inside that workspace.
- "Find what we decided about X" → `list_ideas` / `list_goals` first, then open the matching row.

## Docs and skills

- Docs hub: https://www.kylrix.space/docs — api, mcp, agents, oauth2, markdown
- Inside the Kylrix repo: `.agents/skills/SKILLS.md` is the catalog. Open only the skill that matches the task:
- Product vision, architecture, vendor/stack decisions: `kylrix`, `why`, `invariants`, `guardrails`, `system.ops`
- Designing UI: `openbricks`
- API, MCP, CLI, OAuth, editor extensions: `api`, `mcp`, `cli`, `oauth2`, `vscode`
- Workspaces, notes, sharing, discussions: `workspace`, `note`, `threads`, `collaboration`, `share`
- Offline sync, data, storage, import/export: `sync`, `storage`, `data-transfer`, `turso-first-auth`
- Security, vault, passkeys, accounts: `security`, `passkeys`, `multi-account`, `agentid`
- Automations, forms, inbox, notifications, schedules: `flows`, `forms`, `inbox`, `notifications`, `scheduler`
- Agents and runtime sessions: `agents`, `agentic.runtime`
- Self-hosting and deployment: `selfhost`, `vercel`, `ota`
- Human/agent contribution rules: `invariants`, `guardrails`
- Integrating from another repository: this skill is sufficient; use the generated AGENTS.md/CLAUDE.md block for the endpoint and rules.

## Rules

- Prefer MCP tools over guessing REST endpoints or payload shapes.
- If a capability is not exposed as an MCP tool, run `kylrix <domain> …`, then use REST.
- Ask before destructive deletes, bulk overwrites, or public sharing.
- Writes are local-first. Run `kylrix sync` if you worked offline before reporting success.
