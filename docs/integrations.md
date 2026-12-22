# Wire Any Agent Into Kylrix

For **integrators** — mobile apps, scripts, IDE agents, and autonomous agents on Kylrix. Self-hosters: [SELFHOST.md](../SELFHOST.md).

---

## Connect MCP (recommended)

Hosted Streamable HTTP endpoint — no install required:

```text
https://kylrix.tech/mcp
```

Claude Code:

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp
```

Cursor / Claude Desktop / Codex / VS Code: add a Streamable HTTP MCP server with that URL. OAuth opens in your browser on first connect; no CLI or token is needed. See [mcp.md](./mcp.md) for client configs and PAT fallback.

### Zero-credential agent onboarding

An agent with no account or token can call `bootstrap_actor` (MCP `tools/call` without auth) or `POST /api/v1/auth/bootstrap`. Kylrix instantly mints an actor, returning `accountId`, a one-time full-scope bearer token, a personal workspace, and managed key material. Use the token as `Authorization: Bearer <token>` or pass `bearerToken` alongside MCP tool arguments.

- No username until email verification: `send_actor_email_verification` → `verify_actor_email` → `claim_actor_username`.
- Unverified actors: 8 req/min, 125/day; wiped after 6 months of inactivity. Verify an email to unlock standard limits and enable Google/GitHub web sign-in to the same account.
- Optional `masterPass` wraps managed keys in a personal password keychain while keeping managed unlock enabled unless `selfCustodialOnly`/`disableManaged` is set. `accountId` + `masterPass` recovers access via `recover_actor` / `POST /auth/recover`.
- Bootstrap and recovery are aggressively rate-limited per IP.

---

## Optional CLI setup

Prefer the terminal, or want local agent files configured for you?

```bash
kylrix login
kylrix setup agent            # auto-detect Claude/Cursor/Gemini/VS Code and configure everything
kylrix setup agent claude     # or target a vendor explicitly (CLAUDE.md + .mcp.json)
```

`setup agent` writes the MCP client config, installs the `kylrix-mcp` skill, and adds the canonical versioned
guide block to `AGENTS.md` (or the vendor's `CLAUDE.md`/`GEMINI.md`). Agents refresh it by calling MCP
`get_agent_guide` and replacing the block when the returned version differs. It contains no secrets in shared files; the token
lives only in the MCP config it creates. Add those files to `.gitignore`.

Prefer the upstream skill instead:

```bash
npx skills add kylrix/kylrix --skill kylrix-mcp
```

Optional — all skills including REST, agents, OAuth, and self-hosting:

```bash
npx skills add kylrix/kylrix --skill '*' -y
```

| Skill | Covers |
|-------|--------|
| `kylrix-mcp` | IDE tool calls (Cursor, Claude, Windsurf, Codex, …) |
| `api` | REST `/api/v1` — scripts, mobile, CI, backends |
| `cli` | Terminal workflows, pairing, and local stdio bridge |
| `oauth2` | Sign in with Kylrix for third-party apps (optional) |
| `selfhost` | Single-container self-hosting and operations (optional) |

**Personal work** (notes, goals, vault) and **agentic work** (sessions, harness) share the same workspace. Most people install all three; REST stays relevant even when you use MCP day-to-day.

Copy-paste prompt for your coding agent:

> Install Kylrix skills: `npx skills add kylrix/kylrix --skill kylrix-mcp --skill api --skill cli`. Connect the hosted MCP endpoint at `https://kylrix.tech/mcp` (OAuth), call `bootstrap_actor` for instant zero-credential onboarding, or mint a PAT at **Settings → Developers** (`kyl_pat_…`). Set `KYLRIX_PAT` and `KYLRIX_API_BASE=https://kylrix.space/api/v1`. Verify `GET /me`. Use MCP in the IDE; use REST for scripts and mobile.

---

## Mint a token

**[kylrix.space](https://kylrix.space)** → **Settings → Developers** → Create PAT.

**Actors without credentials:** `POST /api/v1/auth/bootstrap` or MCP `bootstrap_actor` returns a one-time bearer token and `accountId` instantly. Store the token securely and never commit it. `POST /api/v1/auth/recover` (or MCP `recover_actor`) restores access with `accountId` + `masterPass`.
**Legacy provisioning:** `POST /api/v1/agents/provision` with an Agent Provisioning Key remains available for workspace-scoped agent sessions.

---

## Endpoints

```bash
export KYLRIX_PAT='kyl_pat_…'
export KYLRIX_API_BASE='https://kylrix.space/api/v1'
```

| | URL |
|---|-----|
| **REST API** | `https://kylrix.space/api/v1` |
| **MCP** | `https://kylrix.tech/mcp` (alias `https://kylrix.tech/api/v1/mcp`) |
| **OAuth discovery** | `https://kylrix.space/.well-known/openid-configuration` |

---

## Connect MCP with an installer

```bash
npx -y @smithery/cli install kylrix/kylrix --client cursor
npx -y @smithery/cli install kylrix/kylrix --client claude
npx -y @smithery/cli install kylrix/kylrix --client windsurf
npx -y @smithery/cli install kylrix/kylrix --client codex
npx -y @smithery/cli install kylrix/kylrix --client antigravity
```

Or copy [`.cursor/mcp.json.example`](../.cursor/mcp.json.example) → `.cursor/mcp.json` for an OAuth config, add a PAT header for clients without OAuth discovery, and reload your IDE.

---

## Verify

```bash
curl -sS -H "Authorization: Bearer $KYLRIX_PAT" "$KYLRIX_API_BASE/me" | jq .

curl -sS -X POST "$KYLRIX_API_BASE/mcp" \
  -H "Authorization: Bearer $KYLRIX_PAT" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_workspaces","arguments":{"limit":5}}}' \
  | jq .
```

---

## MCP vs REST

Both hit the same **`ApiResources`** in-process.

| | MCP | REST |
|---|-----|------|
| **Best for** | IDE agents, multi-step tool loops | Mobile, backends, CI, shell scripts |
| **Auth** | OAuth 2.1 or `Authorization: Bearer kyl_pat_…` | `Authorization: Bearer kyl_pat_…` |
| **Workspaces** | `list_workspaces` | `GET /workspaces` or `GET /projects` |
| **Nested projects** | `list_workspace_projects` | `GET /workspaces/:id/projects` |

---

## Further reading

- [REST routes & scopes](./api.md)
- [MCP tools](./mcp.md)
- [Autonomous agents](./agents.md)
- [OAuth 2.1](./oauth2.md)
