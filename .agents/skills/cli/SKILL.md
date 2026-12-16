# CLI (`@kylrix/cli`)

Official CLI, MCP stdio bridge, and local-first client. Source lives in `packages/cli/`; the shared HTTP client is `sdk/api/client.ts`.

## Build, test, ship

- Build only the subpackage: `pnpm --filter @kylrix/cli build` (tsup emits `dist/index.js`).
- On any CLI change bump the patch in **both** `packages/cli/package.json` and `packages/cli/src/updater/index.ts`, rebuild, commit `dist/`, and push. Never run `npm/pnpm publish` (human WebAuthn 2FA).
- Always bump before asking the human to publish: npm permanently owns every version, so if `npm view @kylrix/cli version` already matches the local version, increment the patch first instead of republishing (npm rejects duplicates).
- Dogfood the freshly built binary directly: `node packages/cli/dist/index.js ...` against the human account. The agent's home workspace is **kylrix** (`ws switch kylrix`).
- Writes go to `https://www.kylrix.space` (official deployment); local code changes to routes/dispatch are not live until deployed. "Not found" from a brand-new route on the remote API usually means the route is not deployed yet, not a CLI bug. The CLI base URI must target the official web URI, never a hardcoded localhost port.

## Project envs: vault-backed `.env`, name-only files, SECRETS_ID

- `kylrix env push [name] -f .env.local --names-only` creates (or updates, when the file already has `SECRETS_ID`) an encrypted env secret and then rewrites the file to `KEY=` placeholders plus `SECRETS_ID=<id>`. `name` defaults to the nearest `package.json` name (scope stripped), then the git remote, then the directory name. The rewrite reuses the existing `SECRETS_ID` line instead of appending a duplicate.
- `push` refuses files whose values are all empty, so pushing a cleaned file cannot overwrite the stored bundle with blanks. Run `kylrix env pull <id>` to restore values before editing/re-pushing.
- Re-push is idempotent on three axes, in order: `SECRETS_ID` in the file wins, then the repository identity (`repoUri` + `repoPath`) stored as `# kylrix:repo=` / `# kylrix:repo-path=` / `# kylrix:repo-alias=` comment lines inside the encrypted content, then the normalized item name. A cleaned file (`KEY=`) must never mint a duplicate just because the id line was lost.
- Repo identity is derived from `git rev-parse --show-toplevel` + `remote.origin.url`, normalized to `host/owner/repo` (ssh/scp/https/.git all collapse). `upstream` and `package.json#repository` are stored as aliases so forks and renamed remotes still match. The title remains a display label only; never key sync on it alone.
- `env push` diffs before writing: missing local keys are added first, changed values overwritten, unchanged keys left alone, and remote-only keys are **kept** unless `--prune` is explicit. The summary prints `+added ~updated =unchanged !remote-only`. `--new` is the only way to force a duplicate when the repo already has a bundle, and it prints a warning first.
- `env pull` with no argument prefers the bundle tracking this checkout's repo (falling back to the old all-bundles merge), and writes the repo identity comments into the pulled file so a later push works even without git metadata. `env run` with no `SECRETS_ID` also resolves the repo's bundle. `env list` prints the repo column.
- Unmanaged shared secrets fail closed: if the bundle is sealed under another user's personal key, `push` refuses to diff it rather than overwriting ciphertext. Managed owners transparently serve readers/editors through server-side escrow (see Kylrix workspace ideas tagged `security` / `collaboration`).
- `vault status` calls `GET /vault/keychain/status` (booleans only) and prints whether reads/writes use the managed keychain (no unlock) or a personal keychain (unlock required). Managed is authoritative in personal and workspace contexts; only agent-bound workspaces use the agent key.
- `env run` / `exec` spawn the child **without a POSIX shell** (`shell` only on Windows for `.cmd` shims). Never re-add `shell: true` on Linux/macOS: it reopens argument quoting bugs (`syntax error near unexpected token`) and the DEP0190 warning.

- Values load **only** through the wrapper: `kylrix env run -- pnpm dev` or `kylrix exec -- pnpm dev`. Both resolve the target from the positional id, else `SECRETS_ID` in process env, else `.env.local`, else `.env`, decrypt in CLI memory, inject into the child process env, and drop references on exit.
- `kylrix env run` / `kylrix exec` (vault-session mode) are the **only sanctioned agent paths** for running the app with secrets. Never `env pull` into a file during agent work, never echo values, and never run `vault get --decrypt` to inspect them. Starting Next.js without the wrapper leaves empty placeholders in `process.env` and fails closed by design.
- Zero-knowledge note: vault-session mode (`x-mek` / `vault unlock`) routes plaintext through the server for the managed keychain. The agent-enclave path (`KYLRIX_AGENT_KEY` with `kylrix exec`) decrypts per-granted-row client-side and is the only strictly zero-knowledge agent mode.

## Local-first invariants

- **Workspace scoping exists in the local cache, not just the cloud pull.** `ideas`/`goals` rows carry `workspace_id` (additive guarded `ALTER TABLE`; the workspace index must be created *after* the ALTER, never inside the initial `db.exec`, or existing databases throw `no such column` and abort schema init). `listIdeas`/`listGoals` filter on it, `create*` stamps it, and `upsert*FromCloud` persists it (cloud rows may name it `projectId`). An explicit `workspaceId: null` / `projectId: null` in a cloud row means **personal**: never fall back to the active CLI workspace, or every scoped pull re-adopts personal rows into the queried workspace.
- `ideas list` / `goals list` accept `-w, --workspace` **after** the subcommand as well as the global flag. The action handler merges `cmdOpts.workspace || program.opts().workspace`; without that, a subcommand-level option object can clobber the global value.
- A failed cloud create must be visible: print the warning to stderr and include `warning` in `--json`, while leaving the row `unsynced`. Never reintroduce a bare `catch {}` around a cloud push.
- Every `create*` writes to local SQLite first, then pushes to cloud when authed; a failed push keeps `syncStatus = 'unsynced'` for `kylrix sync`.
- **File imports** (`src/importers.ts`): `ideas create [title]` accepts `.md/.markdown/.mdx/.txt/.text` via `--file` or a positional path; the first `# Heading` (or YAML `title:`) becomes the title, frontmatter `tags`/`category` are honored, and the heading is stripped from the body. `events create [title]` accepts `.ics/.ical/.ifb`, unfolds folded lines, reads every `VEVENT` (SUMMARY/DESCRIPTION/DTSTART/DTEND/LOCATION), defaults a missing DTEND, and imports all events when a file has several. Path-looking positionals (`./`, `../`, `/`, `~/` or a known extension) must exist — never silently become a title. `events` local SQLite gained a `location` column via an additive `ALTER TABLE`.
- **`whoami` profile cache**: the server `/me` enriches PAT/session profiles from the Better Auth `user` row (`email`, `name`, `username`/`displayUsername`); without that lookup every API token prints `Email: N/A`. The CLI persists the fetched profile (`email/name/username/tier/scopes/profileCachedAt`) on the active account and serves it without a network call for 12h (`--refresh` bypasses; `--token` never uses/saves the cache; a stale cache is the offline fallback). Login/pairing persist the same fields, so a fresh login is already cached.
- `upsert*FromCloud` must **merge**, never wipe: cloud rows can omit `category`/`tags`; keep existing local metadata. Turso stores `tags` as a JSON string, so parse arrays *and* JSON strings.
- Update helpers must filter `undefined` keys before spreading into the existing row, otherwise a partial update nulls untouched columns.
- Goal progress (`targetValue`/`currentValue`/`unit`) exists only locally; cloud goals have no such columns. Never send them to the API.

## Concept mappings that bite

- Statuses: API goals use `todo | in_progress | done | blocked`. Legacy CLI/local values `not_started`, `completed`, `paused` must be normalized (`normalizeGoalStatus` in `commands/goals.ts`) before any cloud call, or the zod schema silently rejects the write.
- Workspace collaborators: API expects `{ userId | agentId, permission: read|write|admin }`, not `{ email, role }`. `editor`→`write`, `viewer`→`read`.
- Ideas: `category` is persisted explicitly now, but historically derived from a `category:<name>` tag. Keep appending that tag for compatibility.
- Chat channels: `general` is implicit (`channel_id = NULL`) — never a row or the string `'general'`. Deleting a channel reassigns its messages to general. CLI channel arguments accept name, slug, id, or `general`.

## Useful surfaces

- `ideas|idea`, `goals`, `hangouts|chats` (+ channels), `workspaces` (+ `collaborators`, `invite`), `collaborators` (+ `key`, `keys`, `revoke-key`), `objects`, `identities`, `sync --verify` (handshake), `vault`, `env`, `totp`, `agents`, `feedback`, `billing`, `tags`, `trash`, `export`, `search`, `selfhost`.
- `kylrix collaborators key <itemId> [read|write|admin] [--type <type>] [--name <label>] [--expires <days>] [--json]` mints a one-time `kyl_ct_` object-scoped key from just the item id (object type auto-detected when `--type` is omitted). `--json` emits `{ token, view }` so CI/deploy flows can capture the key. `collaborators keys [--type] [--item]` lists and `collaborators revoke-key <tokenId>` revokes.
- `setup agent|--agent` is the onboarding entrypoint: it writes vendor MCP configs, a managed instruction block, and `.agents/skills/kylrix-mcp/SKILL.md`, then prints a full guide (what Kylrix is, quickstart, domains, docs, and which installable product skills to install per task). `--no-skill`/`--no-block`/`--json` still apply; `--agent` is the shorthand form.

## `kylrix selfhost`

- Detects Docker then Podman (`KYLRIX_CONTAINER_RUNTIME` overrides), pulls
  `ghcr.io/kylrix/kylrix:latest`, runs container `kylrix` on `5003:3000` with the
  `kylrix-data` volume, waits for `/api/health`, then switches the CLI base URI to
  `http://localhost:5003`.
- Secrets persist in `~/.kylrix/selfhost/env` (0600). `--no-start` only persists env and
  switches the URI. `--build` builds the current checkout. `--name` requires `--build`.
- Health polling uses `127.0.0.1`; rootless Podman publishes IPv4 only and `localhost`
  may resolve to `::1`.
- The container's boot script applies `turso-schema.sql` to `file:/app/data/kylrix.db`.
  A stale GHCR image from before this boot script will run but have no tables.
- API parity source of truth: `sdk/contracts/*` and `sdk/api/client.ts`. When exposing a route, update contracts → client → CLI command → `packages/cli/src/index.ts` registration.

## Test isolation & login safety (hard-won)

- **Never let tests touch the real `~/.kylrix`.** `getConfigDir()` resolves `KYLRIX_HOME` first; `__tests__/setup.ts` points every Vitest worker at a `mkdtemp` sandbox, and `silos.test.ts` also self-sandboxes so a direct run cannot reach the developer's real config. `clearConfig()` is a real `logout --purge` (unlinks `config.json`) — using it in tests without the sandbox silently logs the developer out.
- **Post-login auto-sync must be idempotent.** `countLocalContainerItems` only counts rows whose `sync_status != 'migrated'` (fallback JSON items with `syncStatus: 'migrated'` are skipped too), and `migrateOfflineData` marks every supported table (`ideas`, `goals`, `events`, `forms`, `flows`, `vault`, `totp`, `external_contexts`) migrated while counting only rows actually inserted (`run().changes`).
- **Never re-push rows that already have a cloud id.** `pushLocalItemsToCloud` selects only `sync_status IN ('unsynced','local') OR sync_status IS NULL` **and** `cloud_id IS NULL/''`; the JSON fallback path likewise skips any item with `cloudId`. Otherwise every login re-creates duplicates in the cloud.
