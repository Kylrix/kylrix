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

`ensureSharePublished` enqueues a pending flush before toggling. The stamped note payload must
include `isPublished: true` as well as `isPublic`/`isGuest`, otherwise the flush can rewrite
`is_published` back to `false` after a successful share.
