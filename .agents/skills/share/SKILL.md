# Share / Publish State

`ShareLockButton` colors itself from `isPublic || isGuest`. Those props are only truthful if the
resource row actually persists share state — there are no generic `is_public`/`is_guest` columns
on every Turso table (`turso-schema.sql`). Persistence lives in
`toggleResourcePublicGuestSecure` (`lib/actions/secure-ops/misc.ts`).

## Where share state is stored

| Resource | Storage |
|---|---|
| note / idea | `ideas.is_public` **and** `ideas.is_published` (write both) |
| goal / task | `goals.metadata` JSON (`isPublic`, `isGuest`) — no dedicated columns |
| credential / secret | `vault_items.metadata` JSON (`isPublic`, `isGuest`, `isShared`) |
| totp | `totp_secrets.metadata` JSON (same keys) |
| form | `forms.is_public` **and** `forms.is_published` (+ `forms.status`) |
| event | `events.is_public` |
| workflow / flow | `workflows.is_public`, `workflows.is_guest` |

## Non-negotiables

1. **Read helpers must accept every alias.** `getNotePublicState` checks `isPublic`, `published`,
   and `isPublished`; notes loaded from Turso only have `isPublished`/`isPublic`.
2. **Metadata merges, never replaces.** Vault/goal/totp metadata holds real payload (username, URL,
   encrypted secret fields). Parse the existing JSON, spread the share flags, write back.
3. **Invalidate server list caches.** `listNotesTurso`/`listFormsTurso`/`listVaultItemsTurso`/etc. are
   `resourceCache`-backed. Without `invalidateResourceCache(<prefix>, userId, rowId)` after a
   toggle, the UI keeps receiving `isPublic: false` until TTL expiry. Prefixes: `notes`, `goals`,
   `vault`, `totp`, `forms`, `events`, `workspaces`.
4. **Broadcast the persisted patch.** PartyKit payloads for goals/vault/totp must include the
   merged `metadata` string so `mapAppwriteTaskToTask` and vault/TOTP subscribers see the flags
   immediately.
5. **Never default share flags to `true`** when hydrating rows. Unknown/missing means `false`.
6. Tagged-resource lists (`components/share/TaggedResourcesTabs.tsx`) must forward real flags and
   map its internal `kind="password"` to `resourceType="credential"`.

## Sync race

`ensureSharePublished` only flushes content that is **already queued**, then runs the single
`toggleResourcePublicGuest` write. It no longer enqueues a synthetic pending row, so sharing an
already-synced object costs exactly one DB update. The stamped note payload must include
`isPublished: true` as well as `isPublic`/`isGuest`, otherwise the flush can rewrite
`is_published` back to `false` after a successful share.

- Pending keys are namespaced (`goal:`, `cred:`, `totp:`, `form:`, `event:`). Never call
  `markPending(rawId)` for a non-note resource — the engine would flush it as a note row.
- Draining is bounded and awaits the in-flight cycle (`runCycle()` now resolves to it), so the
  share toggle is always the final writer.
- `ShareContextDrawer` must not publish again when it was opened on a row that is already
  `isPublic && isGuest`; otherwise every drawer open becomes an update + cache invalidation +
  realtime broadcast.
- A 1.5s success memo dedupes `ShareLockButton` and the drawer confirming the same share.

## Forms: never report "published" while unreachable

Forms are readable by id through `getPublicFormDataSecure` (used by `/form/[id]`). Three rules keep
a shared link from saying "inaccessible":

1. **Publish writes all three columns.** `toggleResourcePublicGuestSecure` and the form settings
   dialog must set `is_public`, `is_published`, and `status: 'published'` together. Writing only
   `is_public` let a later save/flag reset make the row look private.
2. **Reads are inclusive.** `getPublicFormDataSecure` treats the form as live when
   `isPublic || isPublished || status === 'published'`; the client `isAccessibleRemote` gate accepts
   the same aliases. Anonymous readers get `null` for a genuinely private/draft form; the owner may
   preview with a JWT.
3. **Server-render like ideas.** `app/(app)/form/[id]/page.tsx` is a server component that awaits
   `getPublicFormDataSecure(id)` and passes `initialForm` to `PublicFormClient` (the idea
   `SharedNoteClient` pattern). Do not revert to a client-only page that races auth + local cache
   before showing content.
