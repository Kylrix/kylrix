# Kylrix CLI (`@kylrix/cli`)

The official command-line interface, local-first SQLite engine, native MCP bridge, and TypeScript SDK for **Kylrix** — zero-exposure agent secrets and persistent memory for terminal agents.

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

### 2. Run Directly from Terminal

**1-Click Web Authorization (Cloud or Custom Base URI):**
```bash
# Cloud login
kylrix login

# Self-hosted or custom backend base URI
kylrix login --url http://localhost:3005
```

**Manage Accounts & Backend Base URIs:**
```bash
# List accounts on active server
kylrix accounts list

# Switch between accounts seamlessly
kylrix accounts switch user@example.com

# Switch backend base URI / partition
kylrix server list
kylrix server switch http://localhost:3005
```

**Create a persistent-memory idea:**
```bash
kylrix ideas create "Launch Kylrix v1"
```

**List ideas:**
```bash
kylrix ideas list
```

**Start stdio MCP Server for AI coding agents (Cursor / Claude / Windsurf):**
```bash
kylrix mcp
```

*(Zero-install alternative: run with `npx @kylrix/cli <command>`)*

The local MCP server advertises and serves `get_agent_guide` in every auth mode (including client-side agent-key mode), so connected agents can refresh the managed `AGENTS.md` block whenever the guide version changes.

---

## 🛡️ Architecture & Key Features

### 1. Partitioned Silos & True Local-First (Embedded SQLite)
* **Base URI Partitioning**: Local databases and configuration are strictly partitioned by backend base URI. Kylrix Cloud is isolated under the `default` partition (`~/.kylrix/silos/default/`), while self-hosted instances (`http://localhost:3005`, `https://selfhost.company.internal`) are partitioned into their own directory silos (`~/.kylrix/silos/<partitionKey>/`).
* **Multi-Account Silos**: Within each base URI partition, accounts are isolated into separate silos (`~/.kylrix/silos/<partitionKey>/<userId>/`). Switching accounts (`kylrix accounts switch <email>`) immediately routes local storage to that user's silo without data bleed.
* **Zero Login Required**: Offline local-first state runs out of the `anonymous` silo (`~/.kylrix/silos/default/anonymous/local.db`) without creating an account.
* **Sync When Ready**: Once authenticated (`kylrix login`), running **`kylrix sync`** synchronizes your silo's local records up to the active cloud or self-hosted workspace.

### 2. 1-Click Web Login & Pairing
* Running `kylrix login` (or `kylrix login --url <url>`) initiates RFC 8628 pairing and opens `/login/7K9M-4W2P` in your browser on the target server.
* Clicking **"Authorize"** in the web workspace logs your CLI session in instantly with zero manual token copying, registering the account in the server's partition.

### 3. Bitwarden-Style Encrypted Vault & 2FA TOTP
* **`kylrix vault unlock`**: Prompts for your Master Password (or accepts `--password`), derives your Master Encryption Key (MEK), and holds a transient session.
* **`kylrix vault list --decrypt` / `get <id> --pure > .env`**: Seamlessly decrypts secrets and exports project environment variables.
* **`kylrix vault lock`**: Immediately wipes keys from memory.
* **`kylrix totp list` / `code <id>`**: Generates real-time 6-digit TOTP verification codes with countdowns.

### 4. Model Context Protocol (MCP) Stdio Server
Bridge your persistent memory and zero-exposure agent secrets into Cursor, Windsurf, or Claude Code:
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

Set `KYLRIX_AGENT_KEY` (or pass `--agent-token`) to run the local bridge in **client-side decryption mode**: `list_vault_items`, `get_vault_item`, `list_authenticators`, and `get_authenticator` fetch only sealed ciphertext and decrypt granted rows client-side, while all other tools forward to the hosted MCP endpoint with the bearer part of the key. Secret values and unlock material never leave the device.

### 5. Client-Side Secret Injection (`exec`, `env run`, `agents connect`)
```bash
# Inject a granted secret bundle into a child process with client-side decryption
export KYLRIX_AGENT_KEY="kyl_aet_..."
kylrix exec -- pnpm dev
kylrix env run --env prod -- pnpm start

# Start an agent tool with the key inherited by its child process
kylrix agents connect --cursor
kylrix agents connect --check --json

# Same key for the local stdio MCP server
kylrix mcp
```
- Precedence is `--agent-token`, then an agent key passed via `--token`, then `KYLRIX_AGENT_KEY`. `KYLRIX_TOKEN` is never treated as an agent key. Prefer the environment variable over flags so the key does not end up in shell history.
- `exec` and `env run` open the agent enclave, unlock only the DEKs granted to the key, decrypt sealed vault/TOTP rows in memory, close the enclave, and spawn the child with injected variables. The key variables are removed from the child environment and injected values are cleared on exit.
- Env bundles expand raw dotenv variables; other credentials inject `KYLRIX_SECRET_<NAME>_{USERNAME,PASSWORD,URL}` (numeric suffixes avoid collisions).
- Managed accounts remain server-unwrappable until a personal master password/passkey is configured. The AET path ensures agent-side secret reads stay client-side; the vault itself is only server-blind under a personal keychain.

---

## 📋 Command Catalog

### Authentication & Multi-Account
| Command | Description |
|---|---|
| `kylrix login` | 1-Click web login & browser pairing (`--url <url>`, `--token <token>`) |
| `kylrix pair` | Authenticate with RFC 8628 code (`--url <url>`) |
| `kylrix whoami` (alias `me`) | Display active identity, email, base URI, partition, and silo path |
| `kylrix logout` | Remove stored local authentication tokens (`--all`, `--purge`) |
| `kylrix accounts list` (alias `ls`) | List accounts under current base URI (`--all` across all servers) |
| `kylrix accounts switch <id/email>` | Switch active account profile for the current base URI |
| `kylrix accounts current` | Show currently active account profile |
| `kylrix accounts remove <id/email>` | Remove an account profile from local config |
| `kylrix server list` (alias `ls`) | List configured backend base URIs, partitions, and account counts |
| `kylrix server switch <url>` | Switch active backend base URI |
| `kylrix server current` | Print currently active base URI and partition |
| `kylrix server add <url>` | Register a backend base URI |
| `kylrix server remove <url>` | Remove a backend base URI |
| `kylrix settings` | View account configuration and limits |
| `kylrix admin status` | Verify admin access, token scopes, and Edge Shield health |
| `kylrix admin stats` | Platform users, content, revenue, and health metrics |
| `kylrix admin users` | List users (`--search`, `--verified`, `--limit`) |
| `kylrix admin coupons [create|revoke|delete]` | List, create (open or `--users` targeted), revoke, or delete coupons |
| `kylrix admin billing` | Billing summary and recent transactions |
| `kylrix admin seal` | Seal-key status and managed-user counts |
| `kylrix admin emails` | Legacy: send a transactional template to verified users (`--ids`, `--template`) |
| `kylrix admin email` | Email studio: list templates |
| `kylrix admin email create\|update\|delete` | Create, update, or delete templates (`--name`, `--subject`, `--body`/`--file`, sender fields) |
| `kylrix admin email recipients` | List curated recipients with resolved usernames (`--search`, `--include-unverified`, `--limit`, `--offset`) |
| `kylrix admin email loops` | Show Loops status, mailing lists, and custom properties |
| `kylrix admin email list-create <name>` | Create a Loops mailing list (`--description`, `--public`) |
| `kylrix admin email prepare-campaign <templateId>` | Sync selected recipients to a Loops mailing list and prepare a draft campaign; never sends (`--list` required, `--ids`, `--all`, `--exclude`, `--name`, `--search`, `--include-unverified`) |
| `kylrix admin email sync-contacts` | Upsert selected recipients as Loops contacts without sending (`--ids`, `--all`, `--exclude`, `--list`, `--search`) |
| `kylrix admin email sync-campaign <templateId>` | Create/update a Loops Draft campaign (never sends; `--list`, `--name`) |
| `kylrix admin email render-campaign <templateId>` | Render the synced draft to final HTML (`--username`) |
| `kylrix admin email preview-campaign <templateId>` | Send a Loops test preview (`--emails`, up to 5 addresses) |
| `kylrix admin export` | Generate a platform export (`--kind`, `--format`, `--out`, mode 0600) |
| `kylrix admin document` | Generate a compliance document (`--kind`, `--transaction`, `--out`) |
| `kylrix admin ai` | Aggregate-only operations briefing |
| `kylrix admin audit` | Read platform audit logs |

### Workspace Management
| Command | Description |
|---|---|
| `kylrix workspaces list` | List all accessible workspaces |
| `kylrix workspaces get <id>` | View workspace details |
| `kylrix workspaces create <name>` | Create a new workspace |
| `kylrix workspaces switch <id>` (alias `use`) | Set active default workspace for all commands |
| `kylrix workspaces current` | Print currently active workspace |
| `kylrix workspaces clear` | Reset back to Personal Virtual Workspace |
| `kylrix workspaces delete <id>` | Delete a workspace |
| `kylrix workspaces update-collaborator <id> <userId>` | Adjust an existing collaborator’s permission (`--permission read|write|admin`) and keychain access (`--keychain`/`--no-keychain`) |
| `kylrix workspaces invites list <id>` | List default and scoped invite links with expiry and tracked viewers/joins |
| `kylrix workspaces invites create <id>` | Get or mint a link for `--scope` + `--keychain`/`--no-keychain` (reuses exact active matches unless `--no-reuse`) |
| `kylrix workspaces invites update <id> <inviteId>` | Adjust scope, keychain access, label, or validity (`--expires-at`, `--expires-in-days`, `--forever`) |
| `kylrix workspaces invites revoke <id> <inviteId>` | Revoke a scoped invite link immediately |

### Ideas & Articles
| Command | Description |
|---|---|
| `kylrix ideas list` | List your ideas |
| `kylrix ideas get <id>` | View idea content |
| `kylrix ideas create <title>` | Create a new idea (`--content`, `--category`, `--tags`) |
| `kylrix ideas update <id>` | Update idea title or content |
| `kylrix ideas delete <id>` | Soft-delete an idea to trash |
| `kylrix ideas articles` | Filter long-form published articles |

### Goals & Milestones
| Command | Description |
|---|---|
| `kylrix goals list` | List goals and progress (`--status`) |
| `kylrix goals get <id>` | Inspect goal milestones and target |
| `kylrix goals create <title>` | Create a goal (`--target`, `--unit`) |
| `kylrix goals update <id>` | Update progress (`--progress 75`) or status |
| `kylrix goals delete <id>` | Delete a goal |

### Encrypted Vault & Secrets
| Command | Description |
|---|---|
| `kylrix vault unlock` | Unlock Master Encryption Key (MEK) |
| `kylrix vault lock` | Seal vault and wipe keys from memory |
| `kylrix vault status` | Check if vault is locked or unlocked |
| `kylrix vault list` | List credentials (`--decrypt` to unseal) |
| `kylrix vault get <id>` | View secret (`--format env --pure` for dotenv) |
| `kylrix vault create <name>` | Add secret or import `--env-file .env` |
| `kylrix vault delete <id>` | Delete a secret |

### 2FA TOTP Authenticator
| Command | Description |
|---|---|
| `kylrix totp list` | List accounts with live 6-digit codes |
| `kylrix totp code <id>` | Output raw 6-digit code for pipes/clipboard |
| `kylrix totp create <name>` | Add TOTP secret key (`--secret <base32>`) |
| `kylrix totp delete <id>` | Remove TOTP seed |

### AI Agents & Search
| Command | Description |
|---|---|
| `kylrix agents list` | List autonomous agent execution sessions |
| `kylrix agents get <id>` | View agent execution logs and transcript |
| `kylrix agents start <title>` | Launch autonomous agent session (`--prompt`) |
| `kylrix search <query>` | Global search across ideas, goals, events, secrets |
| `kylrix share <kind> <id>` | Generate shareable link |

### Calendar, Forms, Flows & Hangouts
| Command | Description |
|---|---|
| `kylrix events list/create/delete` | Calendar events and schedules |
| `kylrix forms list/get/create/delete` | Interactive forms |
| `kylrix flows list/get/create/update/delete` | Workflow automation pipelines |
| `kylrix flows templates/primitives` | Browse executable flow recipes and action/trigger ids |
| `kylrix flows draft <prompt>` | Draft a flow from plain language (`--save` to create it) |
| `kylrix flows run/runs/install/uninstall` | Run a flow, list runs, install, or remove an installation |
| `kylrix hangouts list/messages/send` | Real-time discussions and messages |
| `kylrix threads list/messages/send` | Discussion threads on workspace objects |
| `kylrix tags list/create/delete` | Tagging system |
| `kylrix trash list/restore/purge` | Soft-deleted item recovery |

### Sync & Self-Update
| Command | Description |
|---|---|
| `kylrix sync` | Synchronize local SQLite records to Kylrix Cloud |
| `kylrix update` (alias `upgrade`) | Auto-upgrade CLI to latest published version |

---

## 💻 Programmatic SDK Usage

```typescript
import { createKylrixClient } from '@kylrix/cli';

const client = createKylrixClient({
  baseUrl: 'https://kylrix.tech',
  token: 'pat_...',
});

// Search across workspace
const results = await client.search.query('architecture');

// Create goal
const goal = await client.goals.create({
  title: 'Ship v1.0.0 CLI',
  targetValue: 100,
  unit: '%',
});
```

---

## 📜 License

AGPL-3.0-only © Kylrix
