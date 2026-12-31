<p align="center">
  <img src="public/logo.svg" width="110" alt="Kylrix logo">
</p>

<h1 align="center">Kylrix</h1>

<p align="center">
  <strong>Zero-exposure agent secrets and persistent memory for agents.</strong><br>
  <em>Give Claude Code, Codex, Cursor, VS Code, and terminal agents one shared memory and secret vault that keeps raw secrets out of prompts and agent context. Secrets are encrypted on your device; default managed accounts can be unwrapped by the platform until you set a master password or passkey, after which the vault is zero-knowledge. The same conversation follows you across every tool.</em>
</p>

<p align="center">
  Open source · Self-hostable · Local-first · Your data stays yours
</p>

<p align="center">
  <a href="LICENSE">AGPL-3.0</a> ·
  <a href="https://kylrix.github.io/kylrix/">Documentation</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="https://kylrix.tech">kylrix.tech</a>
</p>

<p align="center">
  <a href="https://kylrix.tech"><img src="https://img.shields.io/badge/Web_App-Launch_Live-EC4899?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Web App"></a>
  <a href="https://www.producthunt.com/posts/kylrix-2"><img src="https://img.shields.io/badge/Product_Hunt-Launched-DA552F?style=for-the-badge&logo=producthunt&logoColor=white" alt="Kylrix on Product Hunt"></a>
  <a href="https://kylrix.github.io/kylrix/"><img src="https://img.shields.io/badge/Docs-Read-0EA5E9?style=for-the-badge&logo=readthedocs&logoColor=white" alt="Documentation"></a>
  <a href="docs/mcp.md"><img src="https://img.shields.io/badge/MCP_Server-Connect-8B5CF6?style=for-the-badge&logo=anthropic&logoColor=white" alt="MCP"></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/CLI-Install_%26_Run-4F46E5?style=for-the-badge&logo=gnome-terminal&logoColor=white" alt="CLI"></a>
  <a href="docs/api.md"><img src="https://img.shields.io/badge/REST_API-Docs-10B981?style=for-the-badge&logo=fastapi&logoColor=white" alt="REST API"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=nathfavour.kylrix-vscode"><img src="https://img.shields.io/badge/VS_Code_Extension-Install-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code Extension"></a>
  <a href="https://kylrix.tech/connect/discord"><img src="https://img.shields.io/badge/Discord_Bot-Connect-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Discord Bot"></a>
  <a href="https://kylrix.tech/connect/telegram"><img src="https://img.shields.io/badge/Telegram_Bot-Connect-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram Bot"></a>
  <a href="docs/webmcp.md"><img src="https://img.shields.io/badge/WebMCP-Browser_Bridge-F59E0B?style=for-the-badge&logo=w3c&logoColor=white" alt="WebMCP"></a>
  <a href="https://glama.ai/mcp/connectors/io.github.nathfavour/kylrix"><img src="https://glama.ai/mcp/connectors/io.github.nathfavour/kylrix/badges/score.svg" alt="Kylrix MCP server on Glama"></a>
  <a href="https://mcpservers.org/servers/kylrix/kylrix"><img src="https://mcpservers.org/badge.svg" alt="Kylrix MCP server on mcpservers.org"></a>
  <a href="https://www.tensorblock.co/mcp/servers/github-kylrix-kylrix-10a8caa2"><img src="https://mcp-index.tensorblock.co/v1/servers/github-kylrix-kylrix-10a8caa2/badge.svg" alt="Indexed on TensorBlock MCP Index" /></a>
  <a href="https://buttercannfly.github.io/awesome/mcp-servers/"><img src="https://img.shields.io/badge/Live_Verified-Awesome_MCP_Servers-16a34a?style=flat-square&logo=github" alt="Live-Verified in Awesome MCP Servers"></a>
  <a href="https://buttercannfly.github.io/awesome/ai-tools/"><img src="https://img.shields.io/badge/Live_Verified-Awesome_AI_Tools-16a34a?style=flat-square&logo=github" alt="Live-Verified in Awesome AI Tools"></a>
  <a href="https://buttercannfly.github.io/awesome/ai-agents/"><img src="https://img.shields.io/badge/Live_Verified-Awesome_AI_Agents-16a34a?style=flat-square&logo=github" alt="Live-Verified in Awesome AI Agents"></a>
  <a href="https://buttercannfly.github.io/awesome/ai-devtools/"><img src="https://img.shields.io/badge/Live_Verified-Awesome_AI_DevTools-16a34a?style=flat-square&logo=github" alt="Live-Verified in Awesome AI DevTools"></a>
  <a href="https://snyk.io/"><img src="https://img.shields.io/badge/Security_Scanning-Snyk-4C4A73?style=flat-square&logo=snyk&logoColor=white" alt="Security scanning with Snyk"></a>
</p>

---

## What it does

Kylrix gives you and your agents two things that are usually missing: safe access to your secrets, and one memory that survives when you switch tools. Both work across the CLI, Claude Code, Codex, Cursor, VS Code, MCP, WebMCP, and the REST API.

- **Encrypted vault with an honest security model.** Passwords and 2FA codes are encrypted on your device before sync. Zero-exposure here means agents and prompts never receive raw secrets. Once you set a master password or passkey, your vault becomes self-custodial and zero-knowledge: the server stores ciphertext it cannot open. Default managed accounts trade that for zero-prompt use—Kylrix can unwrap the managed key until you configure a personal factor, which adopts the existing vault and removes escrow dependence. See [SECURITY.md](SECURITY.md).
- **Personal keys never leave your machine.** With a personal keychain or a client-side agent key, the key that unlocks secrets stays on your device. The opt-in `X-Kylrix-Agent-Token` server-assisted header mode decrypts in server memory and is documented as a non-zero-exposure trade-off.
- **Secrets are opened only while in use.** A decrypted value lives in memory for the moment you need it, then is discarded.
- **One memory across every tool.** Every agent session is a saved conversation, personal or shared with a workspace. Any connected tool can read it and reply in the same thread — only the conversation is shared, never the full tool history.
- **Picks up where you left off.** Your history and the links between your notes are kept intact, so assistants continue the work instead of re-reading everything, burning tokens, or making things up.

---

## Quick start

Two ways in: connect the hosted MCP endpoint, or self-host Kylrix yourself. Prefer the terminal? The CLI is optional.

### 1. Connect with MCP (recommended)

Hosted endpoint — no install required:

```text
https://kylrix.tech/mcp
```

Add it as a Streamable HTTP MCP server in Claude Code, Codex, Cursor, VS Code, or any MCP client. OAuth opens in your browser on first connect; no CLI or token is required. Without a token, agents can call public `actor_auth_status` (or `GET /api/v1/auth/status`) to discover available signup/signin methods, then use email OTP signup/signin (`send_email_otp` → `verify_email_otp`), Telegram OTP for an existing connected account, or owner-approved pairing. Password signup, instant bootstrap actors, and public master-password recovery are not available.

Claude Code:

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp
```

Kiro — one-click install with the remote config below:

[![Add to Kiro](https://kiro.dev/images/add-to-kiro.svg)](https://kiro.dev/launch/mcp/add?name=Kylrix&config=%7B%22url%22%3A%22https%3A%2F%2Fkylrix.tech%2Fmcp%22%2C%22disabled%22%3Afalse%2C%22autoApprove%22%3A%5B%5D%7D)

```json
{"url":"https://kylrix.tech/mcp","disabled":false,"autoApprove":[]}
```

Client-specific configs, PAT fallback, and self-hosted endpoints are covered in **[docs/mcp.md](docs/mcp.md)**.

### 2. CLI setup (optional)

Prefer the terminal, or want local agent files configured for you?

```bash
npm install -g @kylrix/cli   # install the CLI once
kylrix setup --agent         # configure MCP + print the full guide
kylrix login                 # optional: no agent? use this instead of step 2
```

`kylrix setup --agent` signs you in if needed, configures Claude Code, Codex, Cursor, VS Code, Gemini, and Windsurf, then prints a readable guide covering what Kylrix is, how to connect, the available tools, the docs, and which skills to install for your task.

Already know your client? `kylrix connect` re-runs tool detection later, and `kylrix mcp` runs the local stdio server. Full reference: **[docs/cli.md](docs/cli.md)**.

### 3. Self-host

One container, one local SQLite file (WAL), no sqld or extra services.

Start it with Docker:

```bash
docker run -d --name kylrix -p 5003:3000 -v kylrix-data:/app/data \
  -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) \
  -e KYLRIX_MEK=$(openssl rand -hex 32) ghcr.io/kylrix/kylrix:latest
```

Keep `BETTER_AUTH_SECRET` and `KYLRIX_MEK` secret and backed up: the first signs sessions, and the second roots the managed-vault seal chain. `selfhost.sh` and `kylrix selfhost` mint and persist both for you.

Or, with the CLI installed, let it pull and run the same image:

```bash
kylrix selfhost
```

Or use the installer from a checkout (or via `curl .../selfhost.sh | bash`):

```bash
./selfhost.sh
./selfhost.sh --proxy --domain workspace.example.com   # automatic Caddy HTTPS
```

Open **http://localhost:5003** when it is ready. Podman works the same way. Domains, HTTPS, backups, upgrades, maintenance, security defaults, and cloud sync are covered in **[SELFHOST.md](SELFHOST.md)**.

Prefer the hosted app? Open **[kylrix.tech](https://kylrix.tech)** and sign in with Google, GitHub, a passkey, or a one-time email code.

### Automate anything mode (personal power-user recipe)

This is how a maintainer ([@nathfavour](https://github.com/nathfavour)) personally uses Kylrix to automate anything and everything — an informal, local setup for letting an agent act across your browser, not a required onboarding step or a Kylrix-managed feature. It pairs Kylrix MCP (memory, workspace state, goals, vault) with a browser MCP so a coding harness like Claude Code, Cursor, or Qoder can automate real web tasks. It can be a light DIY alternative to hosted browser/computer-use bots and assistant services such as Dots or Grok bot (not affiliated or endorsed).

The same setup is designed to run **24/7 as a persistent operator**, not just one chat at a time: a scheduler wakes the harness on a cadence, the agent checks Kylrix inboxes/DMs and workspace state, takes action, and records a resume point so the next run continues where the last one stopped.

1. In Chrome, open `chrome://inspect/#remote-debugging` and enable **Allow remote debugging**. Prefer a dedicated Chrome profile for automation rather than your everyday profile.
2. Add the Chrome DevTools MCP server to your harness as a local stdio server — commonly `npx -y chrome-devtools-mcp@latest --browser-url http://127.0.0.1:9222` (check the MCP server's flags for your client).
3. Add Kylrix MCP at `https://kylrix.tech/mcp` (OAuth or a scoped PAT).
4. Prompt the harness to use Kylrix for durable memory/context and Chrome DevTools MCP for browser actions.
5. **Run it continuously.** Give the loop a scheduler: a Kylrix scheduled job (Pro) for Kylrix-native agent/flow work, or a local scheduler such as cron, systemd/launchd timers, or your harness's recurring-task runner on an always-on machine for browser work. Use native Kylrix inboxes/DMs as the control surface so you can steer the agent from the web app, CLI, or MCP. On each tick the agent should:
   - read unread inbox/DM messages and the relevant agent session or workspace context from Kylrix;
   - process new work and keep an idempotency ledger of handled message IDs so retries and restarts do not double-reply or duplicate actions;
   - take browser or API actions, pausing for approval before anything irreversible (spending, posting publicly, deleting data);
   - write a checkpoint or session message back to Kylrix and report failures so the next run can resume safely.
6. **Create a separate agent per role.** Give each responsibility its own named Kylrix agent identity and scoped token — for example distribution, opportunities, engineering, research, or bounties — instead of one agent juggling everything. Immediately after creating an agent, ask it to DM you a short capabilities report covering what it owns, what it can do, what it cannot do, which workspaces/channels it watches, and what approvals it needs. Then you can DM the relevant agent directly for that kind of work while each keeps its own memory, inbox, and audit trail.

```text
Scheduler (every N minutes)
  -> coding harness
       -> Kylrix MCP (inboxes/DMs, agent memory, goals, vault, checkpoints)
       -> Browser MCP (browser actions)
  -> handled-ID ledger + resume checkpoint
```

Run the 24/7 loop with a dedicated agent identity and narrowly scoped token, keep the scheduler and browser supervised, and make each run fail safe if the browser or network is down. Durable context in Kylrix is what lets the loop survive harness restarts.

**Risks and cautions:** remote debugging exposes the attached Chrome profile — cookies, logged-in sessions, open tabs, and local storage — to the connected harness. Use a dedicated profile, keep the debugging port loopback-only and never exposed to your network, close remote debugging when finished, scope/revoke Kylrix tokens, and supervise actions that spend money, post publicly, or delete data. Third-party MCP servers are not part of Kylrix and run with the access you grant them.

---

## Features

| Module | Purpose |
|---|---|
| **Ideas** | Persistent memory, tags, and linked objects |
| **Goals** | Milestones, target metrics, and focus tracking |
| **Events** | Calendar scheduling and shared timelines |
| **Forms** | Structured data schemas and inputs |
| **Vault** | Passwords and 2FA codes, encrypted on your device before sync (zero-exposure to agents and prompts; zero-knowledge with a personal keychain; default managed accounts stay server-unwrappable until personal setup) |
| **Agent Sessions** | Personal or per-workspace memory readable and writable by Claude Code, Codex, MCP, and the web app |
| **Sidekick and Copilot** | Chat with agents about a single object or an entire workspace, with every turn saved to session memory |
| **Workspaces** | Multi-agent coordination, permissions, and collaborator sharing |
| **Inbox** | Channels, messages, and shared team context |

---

## Pricing

| Tier | Price | Highlights |
|---|---|---|
| **Free** | **$0** | Cloud sync, private vault, local MCP server, 30 API requests/min (500/day), up to 3 workspaces, 2 people per workspace (owner + 1 member), unlimited share links, 1 active agent key, BYOK |
| **Contributor** | **Free Pro** | Free Pro while you have a merged PR in the last 30 days |
| **Pro** | **$12/mo** (`$126/yr`) | 600 API requests/min (50k/day), unlimited workspaces, agent keys, and share links, background and scheduled flows, managed AI agents, scoped keys, up to 3 people per workspace (owner + 2 members), 2-hour Sudo window |
| **Teams** | **$60/mo base** (`$630/yr`) | 3,000 API requests/min (500k/day), 5 seats total including the owner (owner + 4), +$10/mo per extra seat (up to 100; $105/yr each) with shared workspaces and vaults, roles, audit logs, Security Manager, and scoped keys |

---

## Contributor program

**Kylrix Pro is free while you have a merged pull request in the past 30 days.**

- **Automatic activation.** Sign in with GitHub; merged PRs unlock Pro automatically.
- **Perks.** Free Pro tier, priority triage on [TODO.md](TODO.md) and [ROADMAP.md](ROADMAP.md), and a Contributor badge at `/u/username`.
- **Start here.** Read [CONTRIBUTING.md](CONTRIBUTING.md), then pick an issue or open a PR.

---

## Documentation

The full reference lives at **[kylrix.github.io/kylrix](https://kylrix.github.io/kylrix/)** and in the [`docs/`](docs/README.md) directory. This README covers only the high-level path; anything not covered here is documented there.

- [MCP server](docs/mcp.md)
- [Agent integrations](docs/integrations.md)
- [REST API and personal access tokens](docs/api.md)
- [CLI reference](docs/cli.md)
- [WebMCP](docs/webmcp.md)
- [OAuth 2.1 / OIDC](docs/oauth2.md)
- [Autonomous agents](docs/agents.md)
- [Self-hosting](SELFHOST.md)
- [Security policy and disclosure](SECURITY.md)

Installable product-usage skills live in [`.agents/skills/`](.agents/skills/SKILLS.md) (`kylrix-mcp`, `api`, `cli`, `oauth2`, `selfhost`). Product architecture and implementation context lives in the Kylrix workspace (`kylrix`) as tagged `product-context` ideas rather than repo skill files.

---

## Development

```bash
git clone https://github.com/Kylrix/kylrix.git
cd kylrix
cp env.example .env
pnpm install
pnpm dev        # http://localhost:3005
```

Run `pnpm test` and `pnpm lint` before opening a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

---

## Contributors

<a href="https://github.com/Kylrix/kylrix/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Kylrix/kylrix&max=100" alt="Kylrix contributors">
</a>

Every active contributor earns Pro while their merged PR is within the past 30 days. Thank you to everyone building Kylrix.

---

[Documentation](https://kylrix.github.io/kylrix/) · [Bug reports](https://kylrix.tech/form/6aae3dab003a7247b90a) · [Support](https://github.com/Kylrix/kylrix/issues) · [Sponsor](https://kylrix.tech/sponsor) · [Privacy Policy](https://kylrix.tech/privacy-policy) · [Terms](https://kylrix.tech/terms-of-service) · [Architecture](ARCHITECTURE.md) · [Trademark](TRADEMARK.md)
