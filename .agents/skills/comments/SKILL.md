---
name: comments
description: Public per-object comments on shared notes/ideas, goals, forms, events, flows, vault items, TOTP secrets, agent sessions and workspaces, with a default-on comments_enabled flag.
---

# Public Object Comments

Comments on shared objects are stored in the polymorphic `comments` table
(`resource_id` + `resource_type`, with legacy `target_id`/`target_type`/`note_id`
mirrors). They are **public by default** and readable by guests whenever the
owning object is shared publicly.

## Non-negotiables

1. **Two systems, do not merge.** `threads`/`thread_messages` are the authenticated
   discussion substrate. Public object comments live in `comments` and must keep
   working without a session.
2. **Canonical resource types** are written as the object kind: `note`, `goal`,
   `event`, `form`, `vault`, `totp`, `flow`, `agent_session`, `workspace`.
   Reads accept every legacy alias (`idea`, `task`, `secret`, `credential`,
   `workflow`, `agentsession`, `session`, `project`).
3. **`comments_enabled` defaults to true.** It lives on every commentable object
   table. `NULL`/missing means enabled. Only an explicit `0` disables comments.
4. **Never declare `comments_enabled` in `lib/db/schema.ts`.** Drizzle `select()`
   emits every declared column; on a live table that has not received the
   additive ALTER yet, every query on that table dies with `no such column`.
   Reads/writes use raw SQL (`lib/comments/object-comments.ts`).
5. **Schema is additive at runtime.** `lib/comments/schema.ts` adds
   `comments_enabled` to ideas/goals/events/forms/workflows/agentic_sessions/
   vault_items/totp_secrets/workspaces, backfills the legacy `comments` columns,
   and creates the resource index once per process. `turso-schema.sql` carries the
   same column for fresh installs.
6. **Owner detection is raw snake_case** (`user_id || owner_id || creator_id`).
   Do not pass raw rows into `canAccessObject`; it expects camelCase Drizzle rows.
   Resolve the physical row id (flows: `workflow_id` may be the public id) and let
   the oracle reload the row.

## Access model

- Read: object is public (`is_public`/`is_published`, or metadata `isPublic`/
  `isShared`/`isGuest` for goals/vault/totp) → anyone, including guests. Private
  objects require `canAccessObject(..., 'read')`.
- Guest-share resolution (`resolveGuest` in `lib/comments/object-comments.ts`)
  mirrors `getResourcePublicGuestSecure`: notes/forms/events/workspaces treat
  public as guest; goals need metadata `isGuest`; vault/TOTP need
  `isGuest`/`isShared`; flows and agent sessions read the `is_guest` column.
- Create: object must be readable **and** comments enabled. Guests only when the
  object is **public and guest-shared** (`target.isPublic && target.isGuest`) —
  public-only items require an authenticated actor ("who can sign in can
  comment"). Guest comments are rate-limited per IP with three windows: 2/min,
  10/hour, 40/day (`takeGuestSlot`); Cloudflare edge rules are the backstop.
  Signed-in collaborators can comment on private objects they can read.
- Update: author only. Guest authors prove authorship with the random
  `guestToken` minted at create time and stored in comment metadata.
- Delete: author, guest author with token, or moderator (owner / admin
  collaborator). A comment with live replies is soft-deleted to `[Deleted]`;
  leaves are hard-deleted.
- Toggle: `setObjectCommentsEnabledAction` requires moderator rights.

`guestToken` is never returned in list payloads (`publicMetadata` strips it).

## Reactions (persisted, one per person)

- Reactions live in the same polymorphic `reactions` table (`resource_id` +
  `resource_type` + `user_id` + `emoji`, with legacy `target_id`/`target_type`/
  `reaction` mirrors). Comments are reacted to as `resource_type='comment'` and
  `resource_id=<comment id>`; every other target uses the object's canonical
  kind/id. Access is checked against the comment's owning object, so reacting to
  a comment on a shared note only needs read access to that note.
- `getObjectReactionsAction` / `getObjectCommentReactionsAction` read;
  `toggleObjectReactionAction` writes. All require sign-in for writes
  ("Sign in to react"); guests can read reactions on public objects.
- **One reaction per person per target.** The toggle deletes when the same emoji
  is clicked again and replaces the row when a different emoji is chosen.
  Emoji are restricted to `REACTION_EMOJIS` in `lib/comments/reactions.ts`
  (shared by server + UI because "use server" modules cannot export constants).
- Comment lists **batch** reactions: `getObjectCommentReactionsAction` verifies
  every requested comment belongs to the resource, then does one query. Do not
  mount a per-comment reactions fetcher — that is N server actions per load.
- The picker (`NoteReactions.tsx`) is an OpenBricks `Drawer`: bottom sheet on
  mobile, right sidebar on desktop, conditionally rendered. Selected reactions
  render as amber chips inline (counts), and toggling is optimistic with
  rollback. Reactions broadcast on table `reactions`; each mounted chip row only
  refetches when the broadcast targets its own resource id.

## Author identity (do not regress)

- Comment DTOs carry a public-safe `author: { username, displayName, isPrivate }`
  resolved server-side by `loadCommentAuthors` (batched `profiles` lookup, with
  the Better Auth `user` row as a fallback). Never ship email or private profile
  fields. `create/update/delete` responses and realtime payloads include the
  same `author`.
- **Do not resolve comment identities on the client.** `getSharedProfilesSecure`
  is auth-gated (guests would see "Unknown") and returns profile row ids, which
  never match `comments.user_id` — the old `userMap[comment.userId]` lookup was
  the "Unknown + blue avatar" bug. The UI now reads `comment.author` and renders
  the deterministic `Identicon` for everyone (seed: `@username`, guest name, or
  `private:<userId>`).
- **Private-profile provision (not launched):** `profiles.is_public = 0` makes
  the server withhold username/displayName and set `isPrivate`; the UI shows
  "Private profile" plus an identicon seeded by user id. Missing/NULL
  `is_public` always reads as public. Do not gate this behind a live flag yet.
- Guests are identified by `guestName` only (no profile lookup, no identicon
  access to a real account).

## Surfaces

| Layer | File |
|---|---|
| Schema guard | `lib/comments/schema.ts` |
| Target registry / public resolution | `lib/comments/object-comments.ts` |
| Server actions | `lib/actions/comments.ts` |
| Generic UI mount | `components/comments/ObjectComments.tsx` |
| Comment UI | `app/(app)/app/(app)/notes/Comments.tsx` |
| Reactions UI | `app/(app)/app/(app)/notes/NoteReactions.tsx` |
| Reaction vocabulary / schema guard | `lib/comments/reactions.ts`, `lib/comments/schema.ts` |
| Share toggle | `components/overlays/ShareContextDrawer.tsx` |

`ObjectComments` resolves state server-side and renders nothing unless the object
is public **and** enabled, so a client cannot reveal a disabled section by
mounting it. The UI is mounted on: note sidebar, shared goal, public form, event
details, flow share page, shared vault, shared TOTP (non-temp), and public agent
session. Workspace comments are supported by the API but not mounted in the app
workspace shell.

## Gotchas

- The old `Comments.tsx` write path was a stub (`createComment` returned a fake
  row, update/delete were no-ops). Any comment surface must call the server
  actions; never re-introduce optimistic fake rows.
- Reactions are persistent (see above); the old `listReactions`/`createReaction`
  stubs that fabricated rows must never come back. Deleting a comment also
  deletes its reaction rows by canonical `resource_id` **and** legacy `target_id`.
- Replies use `parent_comment_id`; the composer expands the parent, posts through
  `createObjectCommentAction`, then inserts the server DTO into the flat list (the
  tree nests it). Never optimistic-fake a reply id.
- `getPublicNoteCommentsSecure` only reads `note` rows and remains for legacy
  callers; new UI uses `getObjectCommentsAction`.
- Share flags are still owned by `toggleResourcePublicGuestSecure`; publishing
  does not touch `comments_enabled`.
- Author profile links are `` `/u/${encodeURIComponent(username)}` ``. Never
  route them through `getEcosystemUrl` or `/connect/u/*` — `/connect` is retired.
  See `.agents/skills/identity/SKILL.md`.
