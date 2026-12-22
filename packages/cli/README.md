# `@kylrix/cli`

<p align="center">
  <strong>The official command-line interface, embedded SQLite local-first engine, Model Context Protocol (MCP) bridge, and isomorphic SDK for zero-exposure agent secrets and persistent memory for agents.</strong>
</p>

<p align="center">
  Open Source · Agent-Isolated Secrets · Persistent Agent Memory · Local-First · Self-Hostable
</p>

<p align="center">
  <a href="https://kylrix.space">kylrix.space</a> ·
  <a href="https://kylrix.space/docs/api">API Docs</a> ·
  <a href="https://github.com/Kylrix/kylrix">GitHub</a>
</p>

---

## ⚡ 30-Second Quickstart

### 1. Install Globally (Offline Local-First)

```bash
npm install -g @kylrix/cli
```

*(or via pnpm)*
```bash
pnpm add -g @kylrix/cli
```

*(Zero-install alternative: run directly with `npx @kylrix/cli <command>`)*

---

### 2. 1-Click Web Login (Cloud or Custom Base URI)

Authenticate instantly without copying or pasting tokens:

```bash
# Connect to Kylrix Cloud (default)
kylrix login

# Connect to self-hosted instance or custom backend base URI
kylrix login --url http://localhost:3005
```

The CLI displays your instant code, automatically opens the authorization page on the target server (e.g. `https://kylrix.space/login/7K9M-4W2P` or `http://localhost:3005/login/7K9M-4W2P`), and logs in immediately when approved in the browser.

---

### 3. Multi-Account Profiles & Base URI Silos

Manage multiple accounts across cloud and self-hosted instances with zero data bleed:

```bash
# List accounts partitioned under the active base URI
kylrix accounts list

# Switch active account profile seamlessly
kylrix accounts switch user@example.com

# Show currently active account profile and local silo path
kylrix accounts current

# Manage server base URIs and partitions
kylrix server list
kylrix server switch http://localhost:3005
```

---

### 4. Essential Commands

#### Persistent Memory: Ideas
```bash
# List ideas
kylrix ideas list

# Create a new idea
kylrix ideas create "Q4 System Architecture" --content "Modular agentic flow..."

# View published articles
kylrix ideas articles
```

#### Goals & Habit Milestones
```bash
# List goals
kylrix goals list

# Update goal progress
kylrix goals update <goal-id> --progress 75
```

#### Project Manifest (`kylrix.json`)
```bash
# Interactive setup: select a workspace, pick its env secret(s), and link persistent memory
kylrix init

# Link without prompts / configure explicit environments
kylrix init --secret <secret-id>
kylrix init --env prod --secret <prod-secret-id> --secret <shared-secret-id>

# Persistent memory options
kylrix init --memory-tag kylrix --memory-category product-context --session <session-id>
kylrix init --disable-memory

# Run a command using the manifest (defaults to `development`)
kylrix env run --env prod -- pnpm start
kylrix exec --env development -- pnpm dev
```

`kylrix init` creates or updates `kylrix.json` in the project root. In an interactive terminal it lets you select (or create) a workspace, discovers vault secrets categorized as `env` in that workspace, and lets you choose which one(s) belong to the project. Selected secrets are added to both `development` and `prod` by default; pass `--env <name>` to target a single environment. When no workspace is selected it reuses an existing workspace from the manifest, project name, or active workspace, and creates one when needed. All configured environments, persistent memory settings, and extra metadata are preserved across re-runs.

```json
{
  "workspaceId": "<workspace-id>",
  "workspaceName": "kylrix",
  "memory": {
    "enabled": true,
    "repo": "github.com/kylrix/kylrix",
    "tags": ["kylrix"],
    "categories": ["product-context"],
    "sessionId": "<agent-session-id>"
  },
  "env": {
    "development": { "secretId": "<secret-id>" },
    "prod": { "secretIds": ["<prod-secret-id>", "<shared-secret-id>"] }
  }
}
```

For multiple bundles, variables merge in order (later bundles override earlier keys). Set `KYLRIX_ENV` or pass `--env <name>` when a project has more than one environment. The manifest workspace also scopes CLI/MCP calls made from the project directory, and `kylrix agents resume` uses the memory repo/session defaults when present.

#### Encrypted Vault & Project `.env` (Bitwarden-Style)
```bash
# Unlock vault Master Encryption Key (MEK) for 60 mins
kylrix vault unlock

# List decrypted credentials
kylrix vault list --decrypt

# Export secret directly to project .env file
kylrix vault get <secret-id> --format env --pure > .env

# Seal vault and wipe keys from memory
kylrix vault lock
```

#### Encrypted 2FA Authenticator
```bash
# List TOTP accounts with live codes and countdown timers
kylrix totp list

# Generate current 6-digit TOTP code for scripts/pipes
kylrix totp code <account-id> --pure
```

#### Autonomous AI Agents & Execution Sessions
```bash
# List agent sessions
kylrix agents list

# Launch an autonomous agent session
kylrix agents start "Audit database migrations and schema"
```

#### Model Context Protocol (MCP) Stdio Server
Start the MCP server to bridge your workspace into Cursor, Windsurf, Claude Code, or Antigravity:
```bash
kylrix mcp
```

MCP `get_agent_guide` is served locally in every auth mode and tells agents the workspace-per-repo convention, when to update ideas/goals/checkpoints, and the exact `AGENTS.md` block to keep in sync.

With `KYLRIX_AGENT_KEY` set (or `--agent-token`), the local bridge runs in client-side decryption mode and decrypts granted vault/authenticator reads client-side:
```bash
KYLRIX_AGENT_KEY="kyl_aet_..." kylrix mcp
```

---

## 🛡️ Architecture & Partitioned Silos

### 1. True Local-First with Embedded SQLite
* **Zero Login Required**: You can start creating ideas, goals, encrypted secrets, TOTP codes, and calendar events immediately offline without creating an account.
* **Base URI Partitioning**: All state is strictly partitioned first by backend base URI. Kylrix Cloud is isolated under the `default` partition (`~/.kylrix/silos/default/`), while self-hosted instances (`http://localhost:3005`) are partitioned into their own directory trees (`~/.kylrix/silos/<partitionKey>/`).
* **Account-Level Silos**: Within each base URI partition, accounts are isolated into separate silos (`~/.kylrix/silos/<partitionKey>/<userId>/`). Switching accounts (`kylrix accounts switch <email>`) immediately routes local storage to that user's silo without data bleed.
* **Offline Anonymous Silo**: Unauthenticated work is safely preserved in `~/.kylrix/silos/default/anonymous/local.db`.
* **Sync When Ready**: Once you authenticate (`kylrix login`), running **`kylrix sync`** pushes local SQLite records to your cloud or self-hosted workspace.

### 2. Bitwarden-Style Vault Security Model
1. **`kylrix vault unlock`**: Prompts for your Master Password (or accepts `--password`), derives/unwraps your Master Encryption Key (MEK), and initiates a temporary session (default 60 mins).
2. **Seamless Decryption**: Commands like `kylrix vault list --decrypt`, `kylrix vault get <id>`, and `kylrix totp code <id>` use the active session key automatically.
3. **`kylrix vault lock`**: Immediately wipes all in-memory keys and session tokens.
4. **`kylrix vault status`**: Shows whether the vault is locked/unlocked and remaining session minutes.

Personal keychain unlocks are self-custodial and zero-knowledge: your MEK never leaves the device. Accounts relying on the default managed keychain can be unwrapped by Kylrix until you set a personal master password or passkey, which adopts the existing vault; see [`SECURITY.md`](../../SECURITY.md).

---

## 🤖 Model Context Protocol (MCP) Integration

Plug your zero-exposure agent secrets and persistent agent memory into Cursor, Windsurf, Claude Code, or Antigravity via stdio:

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "kylrix": {
      "command": "npx",
      "args": ["-y", "@kylrix/cli", "mcp"],
      "env": {
        "KYLRIX_API_KEY": "pat_..."
      }
    }
  }
}
```

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "kylrix": {
      "command": "npx",
      "args": ["-y", "@kylrix/cli", "mcp"]
    }
  }
}
```

---

## 📋 Complete CLI Commands Reference

| Category | Commands | Description |
|---|---|---|
| **Auth** | `login`, `pair`, `whoami`, `logout` | 1-Click web pairing (`--url <url>`), token check, logout |
| **Accounts** | `accounts list`, `switch`, `current`, `remove` | Multi-account profiles and switching under base URI silos |
| **Servers** | `server list`, `switch`, `current`, `add`, `remove` | Backend base URIs, partitions, and self-hosted instances |
| **Project Manifest** | `init`, `env run --env <name>`, `exec --env <name>` | Create/read `kylrix.json`, link workspaces, and load single or multiple secret bundles per environment |
| **Workspaces** | `workspaces list`, `get`, `create`, `delete`, `switch`, `current`, `clear`, `invites list/create/update/revoke` | Multi-workspace management, active scope switching, and invite links with reuse, validity, and viewer tracking |
| **Ideas & Articles** | `ideas list`, `get`, `create`, `update`, `delete`, `articles` | Your ideas, brainstorms, and long-form articles |
| **Goals** | `goals list`, `get`, `create`, `update`, `delete` | Objective and habit milestone tracking |
| **Vault & Secrets** | `vault unlock`, `lock`, `status`, `list`, `get`, `create`, `delete` | Client-encrypted credentials and project `.env` files |
| **2FA TOTP** | `totp list`, `code`, `create`, `delete` | Real-time 6-digit TOTP verification code generation |
| **AI Agents** | `agents list`, `get`, `start`, `delete` | Autonomous agent execution sessions and logs |
| **Search** | `search <query>` | Global search across ideas, goals, events, forms, flows, secrets |
| **Share** | `share <kind> <id>` | Generate shareable link respecting account subscription tier |
| **Calendar** | `events list`, `create`, `delete` | Calendar events and scheduled tasks |
| **Forms & Flows** | `forms list/get/create`, `flows list/get/create` | Interactive forms and automated workflow pipelines |
| **Discussions** | `hangouts list/messages/send`, `threads list/messages/send` | Real-time chats, threads, and unified commenting |
| **Billing** | `billing status`, `coins`, `checkout`, `coupon` | Pro upgrades, on-chain crypto checkout, promo coupons |
| **Admin** | `admin` | Server status and admin privilege verification |
| **Trash** | `trash list`, `restore`, `purge` | Soft-deleted item inspection, recovery, and purge |
| **Sync** | `sync` | Push local-first records to active workspace |
| **Update** | `update` (alias `upgrade`) | Automatically self-update CLI to the latest version |
| **MCP** | `mcp` | Start Model Context Protocol stdio server bridge |

---

## 💻 Isomorphic SDK Usage

```typescript
import { createKylrixClient } from 'kylrix';

const client = createKylrixClient({
  baseUrl: 'https://kylrix.space', // or custom self-hosted base URI
  token: 'pat_...',
});

// Search across workspace
const results = await client.search.query('infrastructure');

// Create goal
const goal = await client.goals.create({
  title: 'Achieve 100% test coverage',
  targetValue: 100,
});
```

---

## 📜 License

AGPL-3.0-only © Kylrix
