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
| form | `forms.is_public` |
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
