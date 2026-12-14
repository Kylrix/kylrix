# Kylrix Agent Skills Catalog

**Read this file first.** Then open only the one skill that matches your domain task. Do not scan skills one-by-one.

Hard policy also lives in repo-root `AGENTS.md` (Table/Row terms, single DB `passwordManagerDb`, no new in-app `app/api` routes, pnpm only, `/flows` + `/workspace/[id]` share routing — never `/workspaces`).

*Consolidated catalog covers 24 core skills (streamlined from 100+ to prevent model hallucination).*

---

## 1. Core Architecture & System Directives

| Skill | Description |
|---|---|
| `kylrix` | **North Star:** Anti-fragility, vendor independence, decade survivability, bare-metal end state. Read before major architecture, backend, or dependency decisions. |
| `guardrails` | Enforces Kylrix architecture rules, routing (`/flows`, `/workspace/[id]`), shipping velocity, same-tab navigation, and dead-code hygiene. |
| `invariants` | Non-negotiable architectural constraints, workspace data rules, fragile filtering logic, and real-world bug override rules. |
| `system.ops` | Hexagonal DI registry, Server SDK actions, query expression mappers, build error fixes, chat relay, and join gating. |
| `why` | Architectural rationale library: zero-trust invariants, data sovereignty, E2EE vs UX balance, passkeys, crypto checkout, and Telegram notification bridges. |

---

## 2. Design System & UI

| Skill | Description |
|---|---|
| `openbricks` | **Canonical** OpenBricks design system: opaque ash surfaces (`#161412`), pitch-black cards (`#000000`), pure white text (`#FFFFFF`), mobile drawers vs desktop right sidebars, and plan upgrade patterns. |

---

## 3. Security, Vault & Cryptography

| Skill | Description |
|---|---|
| `security` | Complete zero-knowledge security architecture: Argon2id key stretching, MasterPass, AES-256-GCM encryption, RAM ephemeral unlock sessions, Sudo Mode, MFA verification, and RLS bypass. |
| `passkeys` | Passkey auth + vault decryption: dual keychain/Better Auth storage, signed session cookies, single-ceremony login strategy, challenge burning, sign-in-only rules. |
| `agentid` | Sign in with AgentID (AgentMail): env-gated genericOAuth, `client_secret_basic`, `/agentid` initiate route, agent-account detection, and the billing block for agent accounts. |
| `multi-account` | Better Auth multi-session: `_multi-` cookie mechanics, passkey/manual session mirroring, account switcher surfaces, and full-reload state reset rules. |

---

## 4. Data, Local-First Sync & Storage

| Skill | Description |
|---|---|
| `sync` | Canonical offline-first sync engine: RxDB/IndexedDB substrate (LocalEngine), autonomic sync queue, local-copy merge reconciliation, and read-through caching. |
| `user-sync` | Cross-device user config/state (`user_sync_state`): active workspace, open object/navigation, sidebar memory, agentic session, typed drafts, search history, live preferences. |
| `storage` | No file uploads/storage buckets/avatars exist. Rules for keeping attachments and voice notes removed; object linking and data import are the only allowed file-like flows. |
| `data-transfer` | Universal export/import format (`kylrix-export` v1), category-selective export, opportunistic client-side decryption, encrypted round-trip import, markdown + dependency-free ZIP import, API/MCP export surface. |

---

## 5. Backend & Self-Hosting

| Skill | Description |
|---|---|
| `selfhost` | Single-container self-hosting on local SQLite/libSQL, `kylrix selfhost`, `NAME` rebranding, paid cloud sync, and GHCR publishing. |
| `scheduler` | Durable scheduled tool/agent jobs: SQL lease, retries/backoff, recurrence, Cloudflare Worker + GitHub Actions tick drivers, and MCP/registry surfaces. |

---

## 6. APIs, Protocols & Developer Platform

| Skill | Description |
|---|---|
| `api` | Kylrix HTTP API (`/api/v1`), Personal Access Tokens (PATs), rate limiting, developer scopes, and programmatic resource CRUD. |
| `mcp` | Model Context Protocol (MCP) server: Stateless JSON-RPC over Streamable HTTP for AI tools, Claude Code, Cursor, and autonomous agents. |
| `oauth2` | Sign in with Kylrix OAuth 2.1 / OIDC identity provider, authorization code flow with PKCE, and consent token exchange. |
| `tanstack-port` | TanStack Start parity port (`tanstack/`): route-tree regeneration, MCP/OAuth aliases, Discord link storage and ephemerality, Vectorize REST, schema tri-write rule. |
| `cli` | `@kylrix/cli` command surface, local-first merge rules, goal status/workspace permission mappings, dogfooding workflow, and version-bump shipping rules. |
| `vscode` | VS Code extension surface parity: command map, local-first views, cloud-backed workspace/chat/billing commands, packaging, and manifest wiring. |

---

## 7. Product Domains & Entities

| Skill | Description |
|---|---|
| `note` | Ideas SDK (notes table), private/shared/public partitioning, crosslinks tagging relations, and shared caching. |
| `share` | Public share/publish flags: per-table storage map, metadata merges, list cache invalidation, and ShareLockButton state. |
| `threads` | Unified plaintext discussions, comments, thread messages, and reactions across notes, goals, workspaces, and objects. |
| `comments` | Public per-object comments on shared items, `comments_enabled` default-on flag, and guest comment moderation. |
| `identity` | Username storage (`user.username` vs `profiles.username`), self-excluding availability checks, no fabricated `_v`/`_key` handles, self-heal of corrupted profiles, and `/u/<username>` profile links (never `/connect/u/*`). |
| `inbox` | Inboxes (conversations) + channels: implicit `general` (NULL `channel_id`), per-channel local caching, workspace inbox `ws-<workspaceId>`, membership, and realtime fan-out. |
| `workspace` | Workspaces UI over `projects` table, `project_objects` join mapping, workspace filtering, and workflow engine. |
| `flows` | Live flow/plugin system: manifests, triggers, action registry, scoped bindings, client + server runtimes, UI slots, marketplace, and MCP management tools. |
| `billing` | BlockBee crypto checkout, Kelviq card subscriptions for Pro/Teams, subscription ledger, coupons, and $KYLRIX token ledger minting. |
| `notifications` | Email + Telegram delivery pipeline, Maileroo sending-key vs account-key trap, queue semantics, and inline-send debugging. |
| `collaboration` | Universal resource sharing (notes, goals, events, forms, vault, flows, workspaces) via the polymorphic `collaborators` table; invite/accept/remove pipeline, inbox notifications, REST + MCP surfaces. |
| `forms` | Form detail drawer + responses + live preview: no server actions on the open path, authenticated submissions GET, `status`-only read/flag state, inline `PublicFormClient preview` rendering, and preview submit guards. |

---

## 8. Agentic AI & Governance

| Skill | Description |
|---|---|
| `agents` | Autonomous AI agents, zero-trust provisioning keys, client-side MEK derivation, and sovereign multi-chain identity. |
| `agentic.runtime` | In-app agent runtime: agentic sessions + session messages (shared memory for web, Claude Code, Codex, MCP), agent drawers, tools registry, execution sandboxing, and Vercel AI SDK integration. |
| `ota` | Ota governance framework, contracts (`ota.yaml`), doctor verification, and run workflows. |
| `vercel` | Safe Vercel CLI workflows, production/preview deployment guidelines, environment variable rules, and function/DB region alignment. |
