# Kylrix Ecosystem Documentation

Documentation for terminal developers, integrators, and autonomous agents working with Kylrix — zero-exposure agent secrets and persistent memory for agents.

**Start here:** [**Connect an agent over MCP in 60 seconds →**](./mcp.md)

---

## 📚 System Architecture & Core Technical Specs

| Section | Description | Link |
|---|---|---|
| **System Architecture** | High-level topology, local-first substrate, hybrid execution model | [architecture.md](./architecture.md) |
| **Database & Persistence** | Turso SQLite schema, Drizzle ORM, `resolveAllUserIds`, repository pattern | [database.md](./database.md) |
| **Security & Vault Modes** | Client-side encryption modes (personal-key zero-knowledge vs default managed unlock; zero-exposure scoped to agent/prompt isolation), MasterPass Argon2id, AET, 2FA/Passkeys, disclosure policy ([SECURITY.md](../SECURITY.md)) | [security-and-vault.md](./security-and-vault.md) |
| **Sync Engine & Realtime** | `autonomicSyncEngine`, queue flushes, PartyKit WebSockets, tombstones | [sync-and-realtime.md](./sync-and-realtime.md) |
| **Billing & Subscriptions** | Normalized HTTP/MCP payment lifecycle, BlockBee/Bachs/Kelviq/stub providers, signed webhooks, coupons, entitlements | [billing.md](./billing.md) |
| **Packages & TypeScript SDK** | `@kylrix/cli` terminal tool, VS Code extension, `@kylrix/sdk` contracts | [packages-and-sdk.md](./packages-and-sdk.md) |
| **Frontend UI & Design System** | OpenBricks design, desktop drawer suppression rules, guest local fallbacks | [frontend-ui.md](./frontend-ui.md) |

---

## 🔌 API Protocols & Agent Integrations

| Section | Description | Link |
|---|---|---|
| **Workspaces Architecture** | Personal vs Concrete workspaces, `project_objects` join mapping, edge cases | [workspaces.md](./workspaces.md) |
| **Model Context Protocol (MCP)** | Hosted Streamable HTTP endpoint for Cursor, Claude Code, Codex, and agents | [mcp.md](./mcp.md) |
| **Agent Integrations** | Copy-paste prompts, MCP + REST setup, verification checklist, and the personal "Automate anything mode" browser recipe | [integrations.md](./integrations.md) |
| **HTTP REST API** | PATs, scopes, REST endpoints summary | [api.md](./api.md) |
| **WebMCP (W3C Standard)** | Browser-native tool exposition via `navigator.modelContext` | [webmcp.md](./webmcp.md) |
| **CLI & Stdio MCP Bridge** | Local-first SQLite store, 1-click pairing, `kylrix exec` RAM zeroing | [cli.md](./cli.md) |
| **Sign in with Kylrix (OAuth 2.1)** | OIDC, PKCE flow, token endpoints | [oauth2.md](./oauth2.md) |
| **Autonomous Agents** | Auth discovery, email/Telegram OTP, OAuth/pairing, recovery, key modes, authorization keys, HTTP/MCP payments | [agents.md](./agents.md) |
| **Markdown Pipeline** | Marked custom extensions, KaTeX math, charts, quote cards | [markdown.md](./markdown.md) |
| **Pairing Protocol** | Device authentication, cryptographically secure pairing codes | [PAIRING_PROTOCOL.md](./PAIRING_PROTOCOL.md) |
| **Self-Hosting** | Docker deployment, custom base URIs, environment setup | [SELFHOST.md](../SELFHOST.md) |

---

## 📚 Documentation vs. Agent Context

- **System Documentation (`docs/`)**: Complete technical documentation answering all questions about system architecture, data models, edge cases, security, feature behavior, and API integrations. Intended for human developers, external integrators, and AI agents alike.
- **Product & Agent Context (Kylrix workspace `kylrix`)**: Operational guides for agents modifying the codebase in real time — non-negotiables, code quirks, implementation rules, invariants, and modification playbooks. Migrated out of the repo into tagged ideas (category `product-context`; tags `code`, `product-context`, `agent-skill`, `kylrix-context`, plus domain tags). Retrieve with `kylrix ws switch kylrix && kylrix ideas list --all` or MCP `list_ideas`; update the matching idea directly.
- **Installable Product Skills (`.agents/skills/`)**: Only the handful of skills external agents install to use Kylrix (`kylrix-mcp`, `api`, `cli`, `oauth2`, `selfhost`), catalogued in [`.agents/skills/SKILLS.md`](../.agents/skills/SKILLS.md).

---

## Installable Product Skills

```bash
npx skills add kylrix/kylrix --skill kylrix-mcp --skill api --skill cli
```

Optional integrators: add `--skill oauth2 --skill selfhost`.

---

## Production Endpoints

- **Web app**: [https://kylrix.tech](https://kylrix.tech)
- **REST API**: `https://kylrix.tech/api/v1`
- **MCP**: `https://kylrix.tech/mcp` (alias `https://kylrix.tech/api/v1/mcp`)
- **OAuth discovery**: `https://kylrix.tech/.well-known/openid-configuration`

Self-hosted deployments: substitute your own host — see [SELFHOST.md](../SELFHOST.md).
