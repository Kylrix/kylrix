---
name: kylrix-mcp
description: Operate the human's Kylrix workspace through MCP — ideas/notes, goals, events, forms, flows, chats, workspaces, tags, and vault. Use when the user asks to save ideas, plan or track work, post updates, search their workspace, or share project context.
---

# Kylrix for agents

Kylrix is the human's local-first workspace for zero-exposure secrets and persistent memory. It holds notes/ideas, goals, events, forms,
flows, chats/inbox, workspaces, tags, and vault items. You read and write it so plans, decisions, and
context survive across sessions and across tools.

Everything you create is owned by the signed-in human account. Inside a workspace it is also linked
to that workspace, so it appears where the human expects.

## Connect

- Hosted endpoint (recommended): https://kylrix.tech/mcp (Streamable HTTP; OAuth opens in browser on first connect, PAT bearer fallback)
- No credentials yet? Call public MCP `actor_auth_status` (or `GET /api/v1/auth/status?email=...`) to discover available methods, including whether an email has a verified Telegram connection. Sign up or sign in with `send_email_otp` → `verify_email_otp`; existing connected accounts can use `send_telegram_otp` → `verify_telegram_otp`; existing accounts can use `sign_in_actor` only when status reports `emailPasswordSignin: true`. OAuth human approval and owner-approved pairing also work. There is no password signup, instant bootstrap, or public masterPass recovery; recovery uses email OTP, an existing session, or pairing/OAuth. Store returned tokens securely and pass them as `Authorization: Bearer <token>` or `bearerToken` on later calls. See https://kylrix.tech/docs/agents
- Optional local stdio bridge: `kylrix mcp`, written by `kylrix setup agent`. It reads credentials from the managed keychain and serves `get_agent_guide` locally.
- Optional CLI: `kylrix <domain> <command>` (same auth, local-first cache, then sync)
- REST fallback: https://kylrix.tech/api/v1
- Sign in or rotate credentials: `kylrix login` · https://kylrix.tech/settings?tab=developers

## Start of session

1. Call MCP `get_agent_guide` and follow it. If its `version` is newer than the version in the `AGENTS.md` Kylrix block (or the block is missing), add or replace the block with its `instructionsBlock`.
2. Default to one Kylrix workspace per repository or project; reuse an existing matching workspace before creating one.
3. Confirm auth and connectivity with MCP `whoami` and `list_workspaces`.
4. Pass `workspaceId` to workspace-scoped tools for the workspace the work belongs to.
5. Use MCP tools for all reads/writes. List before acting; do not guess IDs.

## Keeping memory current

- Start/resume an agent session and checkpoint the plan before significant work.
- After meaningful code, docs, or design changes, update the matching idea and goal, and add an agent session checkpoint describing what changed, decisions, verification, and blockers.
- Never write secrets, tokens, env values, or vault payloads into Kylrix content.
- If you worked offline, run `kylrix sync` before reporting success.

## Domains

- **ideas / notes** — `list_ideas`, `get_idea`, `create_idea`, `update_idea`, `delete_idea`
- **goals** — `list_goals`, `create_goal`, `update_goal`; statuses: `todo | in_progress | done | blocked`
- **events** — `list_events`, `create_event`
- **forms** — `list_forms`; responses and live preview
- **flows** — `list_flows`; run and manage automations
- **chats / inbox** — `list_chats`, `list_chat_messages`, `send_chat_message`; prefer direct replies by passing the source message `replyToMessageId` (it links `replyTo` and routes to the source channel automatically); omit `channelId` only for general
- **workspaces** — `list_workspaces`; switch with `kylrix ws switch <name>`; collaborators and joins (`list_workspace_collaborators`, `add_workspace_collaborator`, `update_workspace_collaborator`); invite links via `list_workspace_invites`, `create_workspace_invite` (reuses an exact active `scope` + `keychainScope` match unless `noReuse: true`; valid forever by default), `update_workspace_invite`, `revoke_workspace_invite`; CLI: `kylrix workspaces update-collaborator <id> <userId>`, `kylrix workspaces invites list|create|update|revoke`
- **tags & trash** — `list_tags`, `list_trash`
- **vault** — vault item metadata and CRUD; secrets stay encrypted. With `KYLRIX_AGENT_KEY`, local `kylrix mcp` decrypts granted vault/authenticator reads client-side, and `kylrix exec` / `kylrix env run` inject secrets into child processes for zero-knowledge secret injection
- **platform** — agents, scheduler, export/import, search, self-hosting
- **billing** — `get_billing_status`, `create_billing_checkout`, `claim_billing_coupon`; follow payments with `list_billing_payments`, `get_billing_payment`, `refresh_billing_payment`, `cancel_billing_payment`, and `resume_billing_payment`. Payments return normalized `status`, `nextAction`, `amountRemainingUsd`, `expiresAt`, and `pollAfterMs`; signed provider webhooks are authoritative and no client can mark a payment paid.

## Tool flow examples

- "Save this idea" → `create_idea` with a clear title, the body, and relevant tags.
- "What am I working on?" → `list_goals` (filter active statuses) then `list_events` for what is due.
- "Tell the team" → `list_chats` to find the conversation, `list_chat_messages` for context, then `send_chat_message` (use `replyToMessageId` when answering a specific message).
- "Put this in workspace X" → `list_workspaces`, switch context, then create inside that workspace.
- "Find what we decided about X" → `list_ideas` / `list_goals` first, then open the matching row.

## Docs and skills

- Docs hub: https://kylrix.tech/docs — api, mcp, agents, oauth2, markdown
- Related installable skills: `api`, `cli`, `oauth2`, `selfhost`
- Integrating from another repository: this skill is sufficient; use the generated AGENTS.md/CLAUDE.md block for the endpoint and rules.

## Rules

- Prefer MCP tools over guessing REST endpoints or payload shapes.
- If a capability is not exposed as an MCP tool, run `kylrix <domain> …`, then use REST.
- Ask before destructive deletes, bulk overwrites, or public sharing.
- Writes are local-first. Run `kylrix sync` if you worked offline before reporting success.
