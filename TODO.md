# 📋 Kylrix Tactical Tasks & Core Pain Points

Targeted, high-impact technical challenges currently open in the Kylrix ecosystem.  
*No low-hanging fruit. Every task below addresses concrete architectural bottlenecks or core UX friction.*

> Full domain breakdowns and checked status live in [**`ROADMAPS/`**](ROADMAPS/README.md). This file is the short tactical list.

> 💡 **Developer Contributor Program**:
> Have a merged PR solving any item below (or any custom fix/feature) within the last 30 days to receive **Kylrix Pro free forever**. See [**`CONTRIBUTING.md`**](CONTRIBUTING.md) and [`README.md`](README.md#🎁-contributor-program) for automated verification.

---

### 0. Critical Security & Integrity (P0 — do before new features)
- [ ] **Enforce workspace membership on object lists**: `getSharedWorkspaceEntitiesSecure` / `listProjectObjectsByKindSecure` authenticate but never verify `workspace_members`; helpers in `lib/workspaces/workspace-payloads.ts` lack a membership predicate. Add the check centrally + negative tests. See `ROADMAPS/DATA_SYNC_STORAGE.md` §3.
- [ ] **Authenticate the realtime worker**: `workers/realtime/src/index.ts` accepts any room and unauthenticated POST broadcasts. Require signed, short-lived room tokens; add workspace rooms for collaborators. See `ROADMAPS/DATA_SYNC_STORAGE.md` §4.
- [ ] **Restore audit logging**: `AuditLogger.flush()` writes to a now no-op `AppwriteService.createSecurityLog`. Persist auth/vault/PAT/OAuth events to `security_logs` via Drizzle. See `ROADMAPS/AUTH_IDENTITY.md` §9.
- [ ] **Implement Sudo server enforcement**: `lib/sudo-mode.ts` is a client timestamp with no server check. Issue a short-lived server token and require it for vault writes, TOTP reveal, export, MFA disable, deletion. See `ROADMAPS/SECURITY_VAULT.md` §3.
- [ ] **Account suspension is a no-op**: `suspendAccountAndLogIpSecure` returns true without changing state. Implement status, session/PAT revocation, API rejection and audit. See `ROADMAPS/AUTH_IDENTITY.md` §8.
- [ ] **Decide managed-unlock policy**: convenience mode is default-on and server-decryptable, so “zero-knowledge” is inaccurate. Default off + opt-in disclosure, or rename the promise. Also remove the passkey `fallbackSeed` escrow and pin passkey origin to config instead of the `Host` header. See `ROADMAPS/SECURITY_VAULT.md` §2 and `ROADMAPS/AUTH_IDENTITY.md` §5.

---

### 1. Appwrite Phase-Out & Better Auth / Turso Consolidation
- [x] **Eradicate Appwrite SDKs & Legacy Adapters**:
  - `lib/appwrite/` is deleted and neither `appwrite` nor `node-appwrite` remains in `package.json`. Remaining items are naming/config residue (`context/appwrite-context.tsx`, `appwrite.config.json`), tracked below.
- [x] **Full Authentication Migration to Better Auth**:
  - Better Auth is canonical for sessions, OTP, passkeys, 2FA and OAuth; passkey login now creates signed sessions and prompts once (`4b27f86`).
- [x] **Consolidate Core Entities onto Turso (libSQL) & Drizzle**:
  - Primary CRUD routes through `lib/db` (89 tables in `turso-schema.sql`). Remaining hand-built query paths are tracked in `ROADMAPS/LOC.md` Phase 1.
- [ ] **De-Appwritize Schemas & Self-Host Compose**:
  - `docker-compose.yml` still starts Appwrite 1.9.6 + MariaDB + Redis, `selfhost/provision-schema.sh` provisions Appwrite collections, and the Dockerfile `sed`-patches a deleted `lib/appwrite/` (build-breaking). Delete `appwrite.config.json`, switch compose/provisioning to Turso, and fix the Dockerfile. See `ROADMAPS/OPERATIONS_QUALITY.md` §1-2.

---

### 2. Storage & Offline Sync Engine
- [ ] **Bi-directional CRDT Sync for Embedded SQLite**:
  - Push outbox, tombstones and LWW merge are implemented, but `crdt` plumbing is unused and pull is notes-only/full-refetch. Decide field-merge vs CRDT, add delta pulls for all entities, then change `packages/cli/src/local/sync-resolver.ts` and server sync to match.
- [ ] **Streaming Large Blob Encryption & Chunked Resumable Uploads**:
  - **File storage is currently removed**: `lib/services/storage.ts` is a throwing stub while note/editor/profile UIs still call it. First restore a provider (local volume or S3-compatible, client-side encrypted), then add chunked/resumable AES-GCM streaming for large backups.
- [ ] **Full-Text and Vector Indexing for Search**:
  - Server search is `LIKE '%…%'` with no FTS5. Semantic search exists via Cloudflare Vectorize but only indexes explicit POSTs (no write-time indexing/backfill). Add FTS5 for notes/goals/messages/threads and an embedding pipeline; offline vector search in SQLite remains a later option.

---

### 3. Autonomous Agent Runtime & Execution Sandbox
- [x] ~~**Wasmtime / QuickJS Execution Sandboxing**~~ — Removed as a false premise: flows are declarative with an allow-listed expression evaluator (`lib/flows/expression.ts`) and an internal action registry; there is no user-code `eval`/dynamic-import path and the client executor only dispatches UI actions. The real remaining work is a flow permission manifest + manifest signing (`ROADMAPS/AGENTIC_AI.md` §4).
- [ ] **Persistent Agent Execution State Recovery & Time-Travel Debugging**:
  - Implement durable snapshotting for agent tool executions in `lib/agentic/client-executor.ts` (and server runs) so stalled/failed runs can be resumed, aborted or replayed with a user-visible trace.
- [ ] **Unified Multi-Agent Communication Bus over WebSockets / SSE**:
  - Standardize duplex streaming for agent inboxes, human-in-the-loop approvals and subagent delegation. A2A has zero references today. Design signed, workspace-scoped channels before implementation.

---

### 4. Developer Tools, CLI & External Workspaces
- [ ] **Cross-Client Context Distillation Protocol (`kylrix connect`)**:
  - Build a watcher daemon in `@kylrix/cli` that detects context shifts across IDEs (Cursor, Claude Code, Antigravity) and updates synthesized project memory. Not started.
- [ ] **Shell Auto-Completion & Dynamic Workspace Context Engine**:
  - Add Bash/Zsh/Fish completions with dynamic ID/workspace/secret lookup. Static completion first; dynamic completion depends on cursor pagination (`ROADMAPS/DEVELOPER_PLATFORM.md`).
- [x] **Zero-Leak Process Wrapper (`kylrix exec`)**:
  - Implemented in `packages/cli/src/commands/exec.ts` + `envs.ts`: unlocked secrets are injected into the child process environment and are not written to disk. Remaining hardening: verify crash/core-dump behavior and document guarantees.

---

### 5. Zero-Trust Security & Vault Infrastructure
- [ ] **Argon2id Memory Hardening & Web Worker Offloading**:
  - Argon2id (64 MiB/t3/p4) is implemented via `hash-wasm`, but derivation runs on the main thread (no Worker). Move it into a dedicated Worker to avoid frame drops; keep parameters unchanged.
- [x] **Passkey-Backed MasterPass Wrapping (PRF Extension)**:
  - Implemented: PRF-derived keys unlock the vault (`lib/passkey.ts`); passkey registration stores PRF metadata and supports decrypt-only credentials. Remaining: remove the server-derivable `fallbackSeed` and pin origin/RP ID to config.
- [ ] **Encrypted Real-Time Sudo Mode Heartbeat**:
  - Sudo is currently a client-only module timestamp with no server enforcement. Implement a server-issued short-lived token bound to session + factor, rotate it, and require it for elevated actions. See `ROADMAPS/SECURITY_VAULT.md` §3.
