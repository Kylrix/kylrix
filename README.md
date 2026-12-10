<p align="center">
  <img src="public/logo.svg" width="120" alt="Kylrix Logo">
</p>

<h1 align="center">Zero Knowledge Secrets and Persistent Memory for Agents</h1>

<p align="center">
  <strong>Give every agent a private vault and a shared memory — without ever handing over your keys or your plaintext.</strong><br>
  <em>Your secrets unlock only on your machine (Argon2id + AES-256-GCM), and one session memory follows you across Claude Code, Codex, Cursor, MCP, and the web app.</em>
</p>

<p align="center">
  Open source · Self-hostable · Local-first · Nothing readable on our servers
</p>

<p align="center">
  <a href="LICENSE">AGPL-3.0-or-later</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="https://kylrix.space">kylrix.space</a> ·
  <a href="docs/api.md">API Docs</a>
</p>

<!-- Instant Action Banners -->
<p align="center">
  <a href="https://kylrix.space" target="_blank"><img src="https://img.shields.io/badge/Web_App-Launch_Live-EC4899?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Web App" /></a>
  <a href="#-cli--local-agent-bridge-kylrixcli"><img src="https://img.shields.io/badge/CLI-Install_&_Run-4F46E5?style=for-the-badge&logo=gnome-terminal&logoColor=white" alt="CLI" /></a>
  <a href="#-mcp-server"><img src="https://img.shields.io/badge/MCP_Server-Connect-8B5CF6?style=for-the-badge&logo=anthropic&logoColor=white" alt="MCP" /></a>
  <a href="docs/api.md"><img src="https://img.shields.io/badge/REST_API-Docs-10B981?style=for-the-badge&logo=fastapi&logoColor=white" alt="REST API" /></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=nathfavour.kylrix-vscode&ssr=false#review-details" target="_blank"><img src="https://img.shields.io/badge/VS_Code_Extension-Install-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code Extension" /></a>
  <a href="https://kylrix.space/connect/discord" target="_blank"><img src="https://img.shields.io/badge/Discord_Bot-Connect-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Discord Bot" /></a>
  <a href="https://kylrix.space/connect/telegram" target="_blank"><img src="https://img.shields.io/badge/Telegram_Bot-Connect-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram Bot" /></a>
  <img src="https://img.shields.io/badge/Slack_Bot-Coming_Soon-4A154B?style=for-the-badge&logo=slack&logoColor=white" alt="Slack Bot" />
  <a href="#in-browser-agent-bridge-webmcp"><img src="https://img.shields.io/badge/WebMCP-Browser_Bridge-F59E0B?style=for-the-badge&logo=w3c&logoColor=white" alt="WebMCP" /></a>
</p>

---

## 💬 Community

### Join the Community
[![Join Discord](https://img.shields.io/badge/Discord-Join%20Community-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/YjF5yCBCmx)

Connect with contributors, get support, and share autonomous agent workflows.

### ❤️ Sponsor
Keep Kylrix independent — [sponsor the project](https://kylrix.space/sponsor) to fund hosting, security work, and new releases.

---

## 🔐 Zero-Knowledge Secrets & Persistent Agent Memory

Kylrix gives autonomous agents two things they normally lack: scoped access to your secrets and one memory that survives across tools. Both work across CLI, Claude Code, Codex, Cursor, VS Code, REST API, MCP, and WebMCP:

- **Dual-Wrapped AET Enclave Tokens**: Client-side DEK wrapping where the unwrap key stays on your local machine (`kyl_aet_<id>.etk_<secret>`). The server stores only the sealed envelope and never sees the unwrap secret or Master Encryption Key.
- **Transient Memory Decryption**: Secrets and 2FA credentials decrypt strictly in volatile process RAM during runtime execution and are zero-cleared immediately upon completion.
- **Agent Sessions as Shared Memory**: Every session is a durable thread — infinite per workspace, personal when unlinked — with its conversation hinged to it. Sessions default to an **All** view so switching workspaces can never make one look lost. External agents read the same session and reply in-thread; only session info and messages cross the boundary, never full tool transcripts.
- **Algorithmic Context Memory**: Lossless, deterministic session memory and cross-object relationships without LLM summarization latency, hallucinations, or token burn.

### Quick Start Examples

#### Claude Code / Cursor
```bash
export KYLRIX_AGENT_KEY="kyl_aet_a1b2c3d4_XXXX.etk_7f8a9b..."
kylrix agents connect --claude-code   # or --cursor, or --check to verify only
```

#### Shared session memory (any agent, any language)
```bash
# List sessions: scope=workspace | personal | all
curl "https://kylrix.space/api/v1/agents/sessions?scope=all" \
  -H "Authorization: Bearer kyl_pat_..."

# Read the conversation, then reply in-thread
curl "https://kylrix.space/api/v1/agents/sessions/<id>/messages" \
  -H "Authorization: Bearer kyl_pat_..."

curl -X POST "https://kylrix.space/api/v1/agents/sessions/<id>/messages" \
  -H "Authorization: Bearer kyl_pat_..." \
  -H "Content-Type: application/json" \
  -d '{"content":"Picked this up in Codex — feature is scoped.","source":"codex"}'
```

MCP clients get the same via `list_agent_sessions`, `list_agent_session_messages`, and `post_agent_session_message`.

#### CLI Exec
Inject granted secrets transiently into a child process without leaving traces on disk:
```bash
kylrix exec --token kyl_aet_... -- "npm start"   # a specific item: kylrix exec <id> -- npm start
```

#### WebMCP & REST API
```bash
curl -X GET "https://kylrix.space/api/v1/vault/secret-id" \
  -H "X-Kylrix-Agent-Token: kyl_aet_..."
```

---

## ⚡ Quick Connect

| Surface | Action / Command |
|---|---|
| **🌐 Web App** | [Launch kylrix.space](https://kylrix.space) |
| **💻 CLI Tool** | `npm i -g @kylrix/cli` |
| **🔌 MCP Server** | `npx -y @smithery/cli install kylrix/kylrix` |
| **⚡ Local MCP** | `kylrix mcp` |
| **📡 REST API** | [API Reference (`docs/api.md`)](docs/api.md) |
| **🧩 VS Code Extension** | [Install VS Code Extension](https://marketplace.visualstudio.com/items?itemName=nathfavour.kylrix-vscode&ssr=false#review-details) |
| **👾 Discord Bot** | [Connect Discord](https://kylrix.space/connect/discord) |
| **✈️ Telegram Bot** | [Connect Telegram](https://kylrix.space/connect/telegram) |
| **💬 Slack Bot** | *Coming Soon* |
| **🌐 WebMCP** | [WebMCP Documentation](docs/webmcp.md) |
| **🐳 Docker** | `docker run -d --name kylrix -p 5003:3000 -v kylrix-data:/app/data -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) ghcr.io/kylrix/kylrix:latest` |

---

## 🎁 Contributor Program

**Kylrix Pro is free forever for anyone with a merged pull request in the past 30 days.**

- **Automatic Activation**: Sign in with GitHub. Merged PRs unlock Pro automatically.
- **Perks**: Free Pro tier, high-priority triage on [`TODO.md`](TODO.md) / [`ROADMAP.md`](ROADMAP.md), and Contributor badge (`/u/username`).
- **Start Here**: Read [**`CONTRIBUTING.md`**](CONTRIBUTING.md) and pick an issue or open a PR.

---

## ⚡ CLI & Local Agent Bridge (`@kylrix/cli`)

Install once for sovereign offline local-first execution (embedded SQLite):

```bash
npm install -g @kylrix/cli
```

### Essential Commands

Start local stdio MCP server for Cursor / Claude Code / Windsurf:
```bash
kylrix mcp
```

Unlock zero-knowledge vault & inject secrets safely:
```bash
kylrix vault unlock
```

```bash
kylrix vault get <secret-id> --pure > .env
```

Auto-connect IDE agents:
```bash
kylrix connect
```

```bash
kylrix connect --client claude --directory ./my-project
```

Create sovereign local memory (embedded SQLite):
```bash
kylrix ideas create "Auth refactor design" --content "Zero-cloud agent memory"
```

```bash
kylrix goals create "Ship agent v1" --target 100 --unit %
```

Local agent execution session:
```bash
kylrix agents start "Audit auth flow" --prompt "Inspect login handlers"
```

Sync local offline SQLite silo to cloud or self-hosted server:
```bash
kylrix sync
```

```bash
kylrix login --url http://localhost:5003
```

> 📖 See [**`docs/cli.md`**](docs/cli.md) for full CLI docs.

---

## 🔌 MCP Server

Connect IDE agents (Cursor, Claude Code, Windsurf) in 1 click:

```bash
npx -y @smithery/cli install kylrix/kylrix
```

Or install skills directly:

```bash
npx skills add kylrix/kylrix --skill mcp --skill api --skill agents
```

### In-Browser Agent Bridge (WebMCP)

Expose workspace memory directly to browser-driven AI agents (ChatGPT, Chrome AI) via `navigator.modelContext`:

```javascript
await navigator.modelContext.executeTool('kylrix_create_idea', { title: 'Agent Idea', content: 'In-browser modelContext', tags: ['webmcp'] });
```

Wiring reference: [docs/webmcp.md](docs/webmcp.md)

---

## 🐳 Self-Host

One command, one container, local SQLite — no extra services:

```bash
docker run -d --name kylrix -p 5003:3000 -v kylrix-data:/app/data \
  -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) ghcr.io/kylrix/kylrix:latest
```

Podman works too — substitute `podman` for `docker`; `kylrix selfhost` auto-detects either runtime.

Or install with the guided one-liner (pulls the image, mints `.env`, waits for health):

```bash
curl -fsSL https://raw.githubusercontent.com/Kylrix/kylrix/master/selfhost.sh | bash
```

Or with the CLI:

```bash
kylrix selfhost
```

> 📖 See [**`SELFHOST.md`**](SELFHOST.md) for domains, backups, and upgrades.

---

## 🛠️ Develop

Clone & setup:
```bash
git clone https://github.com/Kylrix/kylrix.git
```

```bash
cd kylrix
```

```bash
cp env.sample .env
```

Install Ota execution contract:
```bash
curl -fsSL https://dist.ota.run/install.sh | sh
```

Run development server:
```bash
ota doctor
```

```bash
ota up --workflow dev
```

Run lint, tests & verification:
```bash
ota up --workflow verify
```

---

## 📦 Features at a Glance

| Module | Purpose |
|---|---|
| **Ideas** | Persistent memory, tags, linked objects |
| **Goals** | Milestones, target metrics & focus tracking |
| **Events** | Calendar scheduling and shared timelines |
| **Forms** | Structured data schemas & inputs |
| **Vault** | Client-encrypted zero-knowledge credentials (Argon2id + AES-256-GCM) |
| **Agent Sessions** | Infinite per-workspace or personal memory, with conversations readable and writable by Claude Code, Codex, MCP, and the web app |
| **Sidekick & Copilot** | Chat with agents about a single object or a whole workspace, with every turn saved to session memory |
| **Workspaces** | Multi-agent coordination, permissions & collaborator sharing |
| **Inbox** | Channels, messages, and shared team context |

---

## 💳 Pricing

| Tier | Price | Highlights |
|---|---|---|
| **Free** | **$0** | Universal cloud sync, zero-knowledge vault, local MCP server, personal workspace only, unlimited ideas, goals & agent sessions |
| **Contributor** | **Free Pro** | Automatically unlocked with any merged PR in the last 30 days |
| **Pro** | **$10/mo** | 10× API speed, unlimited workspaces & agent keys, AI Sidekick, 2-hour Sudo window |
| **Teams** | **$50/mo** | Everything in Pro plus projects, team roles, shared vaults, audit logs, group hangouts, and higher API limits |

---

[Bug Reports](https://kylrix.space/form/6aae3dab003a7247b90a) · [Architecture](ARCHITECTURE.md) · [Trademark](TRADEMARK.md)
