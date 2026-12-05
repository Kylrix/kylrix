---
name: inbox
description: Inbox/conversation channels model, implicit general channel, local-first caches, workspace inboxes, and message fan-out.
---

# Inboxes & Channels

## 1. Model
- An **inbox** is a row in `conversations` (`direct`, `group`, `channel`). DMs are single-channel inboxes; groups/workspace inboxes may have multiple channels.
- **Channels** live in `inbox_channels` (`conversation_id`, `name`, `slug`, `position`). They are conversation-scoped only — no `project_objects` join.
- **General is implicit**: `messages.channel_id IS NULL` means general. There is no `general` row. Never create one, never store the literal string `general` in `channel_id`.
- `messages.channel_id` is nullable by design (backwards compatible). Legacy rows have `NULL` and show in general.

## 2. Server invariants
- `ensureInboxSchema()` (`lib/services/internal/inbox-schema.ts`) idempotently creates `inbox_channels`, adds `messages.channel_id`, and indexes on first use. It is safe to call on every message read/write and cached per process.
- `getMessagesAction` returns the Turso result even when empty (`tursoRes.success`) and only uses the legacy fallback on failure. Do not restore the `rows.length > 0` guard — it re-runs dead fallback scans for every empty channel.
- Message access requires membership: creator, `conversations.participants`, or a `conversation_members` row. Workspace inbox creation backfills workspace members into participants + `conversation_members`.
- Workspace inbox id is deterministic: `ws-<workspaceId>` with `isWorkspace`, `contextType='workspace'`, `contextId=workspaceId`. Never random ids for workspace inboxes.
- Reusing a legacy workspace inbox also syncs its stale `participants`/`participantCount` when the member set changed, because realtime fan-out reads `participants` from the conversation row.
- Sending a message updates the conversation preview (`last_message_*`) in the same request.
- Channel create/rename/delete is member-only. Deleting a channel reassigns its messages to general (`channel_id = NULL`), never drops history.
- Realtime: `createMessageAction` broadcasts `messages` create events to the sender and conversation participants; clients append only when the event's channel matches the active channel, otherwise they only merge into that channel's local cache.

## 3. Local-first caching
- Keys: `f_chat_messages_<conversationId>` (aggregate), `f_chat_channels_<conversationId>`.
- `writeMessagesLocal(conv, rows, encrypted, channelId?)` merges into the aggregate rather than replacing when a channel is supplied, so switching channels paints instantly.
- `filterMessagesByChannel(rows, channelId)` uses `null`/`general` ⇒ rows without `channelId`.
- Channel loads are scoped server-side (`listMessagesTurso(conv, limit, channelId)`), so first paint per channel is one bounded query; switching after that is memory-only.

## 4. UI
- `ChatWindow` shows a channel rail only for group/workspace/channel inboxes. Default active channel is general (`null`). Direct inboxes hide channels entirely.
- Channel scope resolution in `loadMessages`: an explicit override (including `null` = general) always wins, even while `isChannelInbox` is still false during hydration. The initial load passes `null` when the seed/list row is already a group/workspace inbox; a one-shot guard effect reloads in general scope for deep-linked inboxes whose conversation resolves after mount.
- Every message bubble shows its channel name when the inbox supports channels.
- Creating a channel is inline in the rail (`#`, name, Create); reserved slugs: `general`, `new`, `all`.

## 5. Regressions to avoid
- Do not make `general` a real row or stamp `channel_id='general'`; queries would double-count.
- Do not replace the aggregate message cache on channel-scoped writes — custom-channel history would vanish from memory.
- Do not filter realtime events into the active state without checking `channelId`; cross-channel leakage was a real bug risk.

## 6. Participant parsing quirk (learned the hard way)
- `conversations.participants` is a TEXT column holding a JSON string. Any code path that reads a raw row (adapter `getRow`/`listRows`, Drizzle `select()`) gets a **string**, not an array.
- `Array.isArray(row.participants)` on a raw row is always false. Doing this in a membership check silently rejects every chat (`Chat not found`) — this was the actual cause of CLI/API chat reads failing for all conversations, including the system inbox.
- Always normalize first: `typeof p === 'string' ? JSON.parse(p) : (p || [])`, wrapped in try/catch, and re-check `Array.isArray`.
- Same rule for `admins`, `readBy`, `attachments`, `metadata`: parse before use, never assume shape.
- Never repaint an empty list over cached rows when a list fetch fails; `ChatService.getConversations` returns `authoritative: false` on error for exactly this reason.
