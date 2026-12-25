# Kylrix CLI (`@kylrix/cli`)

Official CLI, MCP stdio bridge, and local-first client for Kylrix.

## Sign in & server

- `kylrix login` signs in; `kylrix whoami` shows the active account.
- `whoami` caches the profile for 12h for offline use; `--refresh` forces a network lookup.
- The official base URI is `https://kylrix.tech`. Switch servers with `kylrix server switch <url>`.
- `kylrix setup agent` onboards an agent: writes vendor MCP configs, the canonical versioned Kylrix `AGENTS.md` block, and the `kylrix-mcp` skill. Options: `--no-skill`, `--no-block`, `--json`, or shorthand `--agent`. Agents call MCP `get_agent_guide` to refresh that block when its version changes.

## Local-first behavior

- Creates and updates write to the local cache first, then push to the cloud when authenticated.
- A failed cloud push leaves the row marked `unsynced` and prints a warning (also included in `--json` output); run `kylrix sync` to retry. Never silently discard a failed push.
- `kylrix sync` retries pending local work; `kylrix sync --verify` checks the handshake.
- `ideas list` and `goals list` accept `-w, --workspace` after the subcommand as well as globally. An explicit null workspace means personal; do not adopt personal items into a queried workspace.
- File imports: `kylrix ideas create [title]` accepts `.md/.markdown/.mdx/.txt/.text` via `--file` or a positional path (title from the first `# Heading` or YAML `title:`, frontmatter `tags`/`category` honored). `kylrix events create [title]` accepts `.ics/.ical/.ifb` files, including multiple `VEVENT`s. Path-looking positionals must exist.

## Vault-backed env files

- `kylrix env push [name] -f .env.local --names-only` creates or updates an encrypted env secret, then rewrites the file to `KEY=` placeholders plus `SECRETS_ID=<id>`. `name` defaults to the nearest `package.json` name, then the git remote, then the directory name.
- `push` refuses files whose values are all empty. Run `kylrix env pull <id>` to restore values before editing and re-pushing.
- Re-pushes are idempotent: `SECRETS_ID` in the file wins, then repository identity stored in comment lines inside the encrypted content, then the normalized item name. Repo identity comes from git's top-level path and `origin` remote (`host/owner/repo`); `upstream` and `package.json#repository` are stored as aliases.
- `env push` diffs before writing: adds missing local keys, overwrites changed values, leaves unchanged keys alone, and keeps remote-only keys unless `--prune` is explicit. The summary prints `+added ~updated =unchanged !remote-only`. `--new` forces a duplicate bundle when the repo already has one.
- `env pull` with no argument prefers the bundle tracking the current checkout's repo and writes repo identity comments into the pulled file. `env run` without `SECRETS_ID` resolves the repo's bundle. `env list` shows the repo column.
- Unmanaged shared secrets fail closed: if a bundle is sealed under another user's personal key, `push` refuses to diff it rather than overwriting ciphertext. Managed owners can share reads/writes through server-side escrow.
- `kylrix vault status` prints whether vault reads/writes use the managed keychain (no unlock) or a personal keychain (unlock required).

## Running with secrets

- Load values **only** through the wrapper: `kylrix env run -- pnpm dev` or `kylrix exec -- pnpm dev`. Both resolve the target from the positional id, else the nearest `kylrix.json` environment (created by `kylrix init`, default `development`, override with `--env`/`KYLRIX_ENV`), else `SECRETS_ID` in the process env, else `.env.local`, else `.env`, else the repo's vault bundle; they decrypt in CLI memory, inject into the child environment, and drop references on exit.
- `kylrix env run` and `kylrix exec` are the only sanctioned agent paths for running an app with secrets. Never `env pull` into a file during agent work, never echo secret values, and never run `vault get --decrypt` to inspect them.
- `env run`/`exec` spawn the child without a POSIX shell on Linux/macOS (a shell is used only on Windows for `.cmd` shims).
- Vault-session mode routes plaintext through the server for the managed keychain. The agent-enclave path (`KYLRIX_AGENT_KEY` or `--agent-token` with `kylrix exec`, `kylrix env run`, `kylrix agents connect`, or `kylrix mcp`) decrypts per-granted-row client-side and is the strictly zero-exposure agent transport; the underlying vault is only server-blind once the user configures a personal master password or passkey (managed accounts stay server-unwrappable until then).
- Agent key precedence is `--agent-token`, then an agent key passed via `--token`, then `KYLRIX_AGENT_KEY`; `KYLRIX_TOKEN` is never treated as an agent key. Prefer the environment variable so the key does not land in shell history. `exec` expands env bundles raw and injects other credentials as `KYLRIX_SECRET_<NAME>_{USERNAME,PASSWORD,URL}`, removes the key variables from the child environment, and clears injected values on exit.
- `kylrix mcp` serves `get_agent_guide` locally for every auth mode and advertises the guide in MCP `initialize` instructions. With an agent key it runs in zero-knowledge private mode: `list_vault_items`, `get_vault_item`, `list_authenticators`, and `get_authenticator` fetch sealed ciphertext and decrypt granted rows locally; all other tools forward to hosted MCP with the key's bearer credential.

## Concept mappings

- Goal statuses accepted by the API: `todo | in_progress | done | blocked`. Legacy local values (`not_started`, `completed`, `paused`) are normalized before cloud calls.
- Workspace collaborators use `{ userId | agentId, permission: read|write|admin }` in the API, not `{ email, role }`. `editor` maps to `write`, `viewer` to `read`.
- Ideas: `category` is explicit; a `category:<name>` tag is also appended for compatibility.
- Chat channels: `general` is implicit (no row and not the literal string `'general'`). Deleting a channel reassigns its messages to general. CLI channel arguments accept name, slug, id, or `general`; when replying, pass the source message `channelId` or `--reply-to <messageId>` so the reply stays in that channel (omit `--channel` only for general).

## Useful command surfaces

- `ideas|idea`, `goals`, `hangouts|chats` (+ channels), `workspaces` (+ `collaborators`, `invite`, `invites`), `collaborators` (+ `key`, `keys`, `revoke-key`), `objects`, `identities`, `sync --verify`, `vault`, `env`, `totp`, `agents`, `feedback`, `billing`, `tags`, `trash`, `export`, `search`, `selfhost`.
- `kylrix workspaces update-collaborator <workspaceId> <userId>`: change an existing collaborator’s `--permission read|write|admin` and `--keychain`/`--no-keychain` access.
- `kylrix workspaces invites <list|create|update|revoke> <workspaceId>`: `create` reuses an active link with the exact `scope` + `keychainScope` combo unless `--no-reuse` is passed; links default to valid forever and validity is adjustable with `--expires-at` / `--expires-in-days` / `--forever`; `list` includes tracked viewers/joins per link.
- `kylrix collaborators key <itemId> [read|write|admin] [--type <type>] [--name <label>] [--expires <days>] [--json]` mints a one-time object-scoped key (`--json` emits `{ token, view }`). `collaborators keys [--type] [--item]` lists them; `collaborators revoke-key <tokenId>` revokes one.

## `kylrix selfhost`

- Detects Docker then Podman (`KYLRIX_CONTAINER_RUNTIME=docker|podman` overrides), pulls `ghcr.io/kylrix/kylrix:latest`, runs container `kylrix` on `5003:3000` with the `kylrix-data` volume, waits for `/api/health`, then switches the CLI base URI to `http://localhost:5003`.
- Secrets persist in `~/.kylrix/selfhost/env` (0600). `--no-start` only persists env and switches the URI; `--build` builds the current checkout; `--name` requires `--build`.
- Health polling uses `127.0.0.1` because rootless Podman may publish IPv4 only while `localhost` resolves to `::1`.
- The container boot applies the schema to `file:/app/data/kylrix.db` in the `kylrix-data` volume.
