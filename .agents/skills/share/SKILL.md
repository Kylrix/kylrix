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

## Vault / TOTP encrypted share links (`/vault/<id>/<dek>`, `/vault/totp/<id>/<dek>`)

1. **`shapeRow` must surface metadata share flags.** `TursoDatabaseAdapter.shapeRow` copies
   `isPublic/isGuest/isShared` out of the vault/totp metadata JSON onto the shaped row. Public
   getters (`getPublicVaultItem`, `getPublicTotpSecret`) authorize on `r.isPublic || r.isGuest`;
   without this the guard is always false and every share link 404s.
2. **Public pages need ciphertext.** `shapeVaultItem`/`shapeTotpSecret` accept
   `exposeCiphertext`. Share pages and their client refetches must pass it (or the shaped payload
   masks the fields, leaving the browser nothing to decrypt).
3. **DEK fragment encoding is shared.** Always use `encodeDekFragment` (URL-safe base64, no
   padding) for the path segment and `decodeDekFragment` on the client. Legacy links may be
   standard base64 (`/`, `+`, `=`), percent-encoded, or even split across catch-all segments —
   consumers rejoin `keySegments` and `parseKeyToBytes` percent-decodes. Never hand-roll
   `replace(/\+/g,'-')` again.
4. **Never mint a random DEK client-side.** Rows without `dek` are prepared by calling
   `ApiResources.updateVaultItem/updateTotpSecret(actor, id, plaintextFields, { mek })` with the
   unlocked user MEK (`masterPassCrypto.exportKey()`); the server seals the fields, writes the
   wrapped DEK, and returns it. The URL fragment is `decryptField(returned.dek)`. Passing no MEK
   is what produced the old "Updating encrypted … requires MEK" copy error. Prefer the decrypted
   card/detail view (`displayTotp`, `liveCredential`) so legacy rows are sealed from plaintext,
   not ciphertext.
5. **Temp TOTP tokens** (`/vault/totp/<id>/temp/<params>`) embed `{ seed, start, digits, step,
   algo }`. `start` is epoch **milliseconds** (consumer allows `start + 90_000`); params are
   `encodeDekFragment(btoa(JSON))`.
6. **Publishing never changes the share URL.** `ShareContextDrawer`/`ShareLockButton` must not
   overwrite `resolvedUrl` with the bare URL returned by `ensureSharePublished`/`executeInstantShare`;
   that strips the DEK and breaks decryption.
7. **`getPublicTotpSecret`** is the guest reader for `/vault/totp/...`; `getTotpSecret` requires
   `userId` ownership and must never be used by share pages. Skip it for `temp` tokens (nothing
   server-side to unseal).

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

## Social previews (OG) for every shared kind

Sharing a link must never fall back to the site-wide `/opengraph-image` card. The fix is one
resolver, not per-route ad-hoc reads:

- **Resolver**: `lib/og/resolve-card.ts` → `resolveOgCard(kind, id)` returns the card data
  (title, description, chips, accent, icon, owner). Share state is checked per kind using the
  exact storage from the table above (note `is_public || is_published`; goal/vault/totp `metadata`
  flags; form `is_public || is_published || status`; event `is_public || visibility`; workspace
  `is_public || visibility`; flow/agent session `is_public || is_guest`). Anything unshared,
  trashed, deleted, expired, or missing returns `fallbackOgCard()` — a branded "private link" card
  that leaks nothing.
- **Metadata**: `buildShareOgMetadata(kind, id)` sets explicit `openGraph.images` and
  `twitter.images` to `/og/<kind>/<id>?v=<updatedAt>`. Per Next's documented precedence an
  explicit page/layout `images` config overrides a colocated `opengraph-image` file, so this is the
  reliable path. (A *layout*'s images can still be replaced by a colocated file in the page
  segment — that is why the legacy files were converted to thin wrappers, see below.)
- **Image route**: `app/og/[kind]/[id]/route.tsx` renders `ImageResponse` via
  `lib/og/render-card.ts`. `/og/*` must never collide with a catch-all; there is no
  `app/[alias]` route, so it is safe. Image caching is long (versioned URL); legacy
  `/…/opengraph-image` wrappers use a 60s cache because they carry no version token.
- **Shared kinds wired**: idea, goal, form, event, vault, totp, flow, workspace, coupon,
  agent session, agent chat, profile. `/flow/[id]`, `/workspace/[id]` and
  `/billing/coupon/[id]` are client pages, so their metadata lives in a sibling server `layout.tsx`.
- **Never decrypt for OG**: vault cards use the row's plaintext `title` (item names are stored
  unencrypted) with the type as a chip, and fall back to "A <type> was shared with you" when the
  title is empty. TOTP cards stay fully generic — "An auth code was shared with you" — and never
  reveal the issuer, account, or seed, even when share metadata contains them, because a public
  link should only prove that a code was shared. Never put ciphertext, plaintext passwords,
  account names, or coupon `targetUserId` on a card.
- **Flow cache-busting**: `toggleResourcePublicGuestSecure` does not bump `workflows.updated_at`,
  so `resolveFlow` includes the share flags in the version token. Keep that when editing.
- **Event OG scope bug** (historical): the old event image referenced `event` outside its `try`
  block. The resolver wrapper removes the whole hand-rolled file, so do not reintroduce ad-hoc
  per-kind fetches in `opengraph-image.tsx`.

## Vault share links must carry the DEK

`/vault/<id>` and `/vault/totp/<id>` cannot decrypt anything. Every credential/TOTP share URL
must be `/vault/<id>/<encodedDek>` (plus `/temp/<params>` for the 60s TOTP link). The only
builders are `buildCredentialShareUrl` / `buildTotpShareUrl` / `buildVaultShareUrl` in
`lib/share/vault-share.ts`; they reseal legacy rows with the unlocked MEK when no wrapped DEK
exists and always append `encodeDekFragment`.

Never fall back to `buildPublicResourceUrl` for these types. All copy/send surfaces enforce it:
- `ShareLockButton` refuses to open without `getCustomShareUrl` or a `dek` for vault types.
- `ShareContextDrawer` leaves `resolvedUrl` empty instead of synthesizing a bare vault URL.
- `useAccessControlMenuItems` / `AccessControlDrawer` receive `resolveShareUrl` from the row and
  throw a friendly "unlock your vault" error when it is missing.
- `TaggedResourcesTabs` passes `getShareUrl` built from the full credential/TOTP row.
- `EcosystemSendDrawer` aborts instead of messaging a bare vault link.
