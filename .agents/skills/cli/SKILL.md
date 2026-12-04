# CLI (`@kylrix/cli`)

Official CLI, MCP stdio bridge, and local-first client. Source lives in `packages/cli/`; the shared HTTP client is `sdk/api/client.ts`.

## Build, test, ship

- Build only the subpackage: `pnpm --filter @kylrix/cli build` (tsup emits `dist/index.js`).
- On any CLI change bump the patch in **both** `packages/cli/package.json` and `packages/cli/src/updater/index.ts`, rebuild, commit `dist/`, and push. Never run `npm/pnpm publish` (human WebAuthn 2FA).
- Dogfood the freshly built binary directly: `node packages/cli/dist/index.js ...` against the human account. The agent's home workspace is **kylrix** (`ws switch kylrix`).
- Writes go to `https://www.kylrix.space` (deployed); local code changes to routes/dispatch are not live until deployed. "Not found" from a brand-new route on the remote API usually means the route is not deployed yet, not a CLI bug.

## Local-first invariants

- Every `create*` writes to local SQLite first, then pushes to cloud when authed; a failed push keeps `syncStatus = 'unsynced'` for `kylrix sync`.
- `upsert*FromCloud` must **merge**, never wipe: cloud rows can omit `category`/`tags`; keep existing local metadata. Turso stores `tags` as a JSON string, so parse arrays *and* JSON strings.
- Update helpers must filter `undefined` keys before spreading into the existing row, otherwise a partial update nulls untouched columns.
- Goal progress (`targetValue`/`currentValue`/`unit`) exists only locally; cloud goals have no such columns. Never send them to the API.

## Concept mappings that bite

- Statuses: API goals use `todo | in_progress | done | blocked`. Legacy CLI/local values `not_started`, `completed`, `paused` must be normalized (`normalizeGoalStatus` in `commands/goals.ts`) before any cloud call, or the zod schema silently rejects the write.
- Workspace collaborators: API expects `{ userId | agentId, permission: read|write|admin }`, not `{ email, role }`. `editor`→`write`, `viewer`→`read`.
- Notes: `category` is persisted explicitly now, but historically derived from a `category:<name>` tag. Keep appending that tag for compatibility.
- Chat channels: `general` is implicit (`channel_id = NULL`) — never a row or the string `'general'`. Deleting a channel reassigns its messages to general. CLI channel arguments accept name, slug, id, or `general`.

## Useful surfaces

- `ideas|notes`, `goals`, `hangouts|chats` (+ channels), `workspaces` (+ `collaborators`, `invite`), `collaborators`, `objects`, `identities`, `sync --verify` (handshake), `vault`, `env`, `totp`, `agents`, `billing`, `tags`, `trash`, `export`, `search`.
- API parity source of truth: `sdk/contracts/*` and `sdk/api/client.ts`. When exposing a route, update contracts → client → CLI command → `packages/cli/src/index.ts` registration.
