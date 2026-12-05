# 🎯 Kylrix Roadmap

High-level engineering vision and the five decade-scale pillars, with status reconciled against the code on 2026-12-05. Executable detail lives in [`ROADMAPS/`](./ROADMAPS/README.md); tactical issues in [`TODO.md`](TODO.md). Contributor rewards: [`CONTRIBUTING.md`](CONTRIBUTING.md).

Legend: `[x]` shipped and verified · `[ ]` open (partial work named).

**Current reality:** Better Auth + Turso are canonical, passkey sign-in is fixed (`4b27f86`), and most product surfaces exist. The top release risks are not vision items — they are P0 gaps: workspace object reads lack membership checks, the realtime worker is unauthenticated, audit logging writes to a dead stub, Sudo is client-only, billing has no cancellation/receipts, file storage was removed while the UI still calls it, and the Docker build still patches a deleted `lib/appwrite/` directory. See `ROADMAPS/OPERATIONS_QUALITY.md` and `ROADMAPS/SECURITY_VAULT.md` before starting new pillars.

---

## 🚀 Pillar 1: Appwrite Phase-Out & Pure Better Auth / Turso Transition

- [x] **Zero-Appwrite runtime** — no `appwrite`/`node-appwrite` dependency, `lib/appwrite/` deleted, primary CRUD on Drizzle/Turso. Passkey/auth sessions are Better Auth.
- [ ] **Final residue removal** — delete `appwrite.config.json`, rename `context/appwrite-context.tsx` and remaining `appwriteAccountId` migration shims, and remove the Appwrite compose/provision path. The Dockerfile currently `sed`-patches a deleted directory and breaks builds.
- [ ] **First-Class Better Auth Architecture** — sessions/OTP/passkeys/2FA/OAuth are on Better Auth; still open: organization/workspace scoping via Better Auth plugins, email verification policy, server-side MFA enablement, and OAuth client scope policy.
- [x] **Canonical Turso (libSQL) Relational Layer** — 89 tables in `turso-schema.sql`, Drizzle definitions and repository in `lib/db`; CLI and app share libSQL.
- [ ] **Migration tooling & drift checks** — no `./drizzle` migrations or version table; `form_responses` is missing from `lib/db/schema.ts`. Add generated migrations, a startup preflight, and Appwrite→Turso importer hardening.

---

## 🏛️ Pillar 2: Anti-Fragile Zero-Vendor Architecture

- [ ] **Multi-Model Local Inference** — no Ollama/llama.cpp/vLLM integration. First step: localhost Ollama with a “never fall back to cloud” private-workspace switch.
- [ ] **Multi-Engine Storage Agnosticism** — Drizzle is SQLite/libSQL-only; embedded SQLite works, Postgres does not. Treat as a dialect-abstraction project, not a config flag.
- [ ] **Portable Crypto Primitives** — Argon2id ships via WASM (`hash-wasm`), AES-256-GCM uses WebCrypto, Ed25519 identity keys use `@noble`, and OAuth JWKS is EdDSA via Better Auth. Open: Worker offloading for Argon2, versioned envelopes, and a post-quantum migration plan.

---

## 🤖 Pillar 3: Autonomous Agent Mesh & Sovereign Workspaces

- [x] **Agent foundations** — Kylie/Sidekick runtime, workspace-scoped sessions, 56-tool registry, BYOK, sealed agent reads, WebMCP, durable scheduler jobs.
- [ ] **Decentralized Agent Mesh** — no WebRTC/libp2p or A2A messaging. Flows are declarative and the client executor only dispatches UI actions; there is no user-code sandbox to build yet.
- [ ] **Object-Level Capability Grants (O-Caps)** — agents receive workspace-level access today; no per-object ephemeral grants.
- [ ] **Self-Synthesizing Cross-Tool Memory** — no context distillation from IDEs/CLI/agents.

---

## 🔐 Pillar 4: Zero-Leak Project Environments & Keychains

- [x] **Vault primitives** — Argon2id + AES-GCM, passkey PRF unlock, MasterPass setup/reset, deterministic vault workflows, encrypted keychain.
- [x] **Ephemeral secret injection** — `kylrix exec` injects unlocked env vars into a child process without writing them to disk.
- [ ] **Zero-knowledge by default** — managed convenience unlock is default-on and server-decryptable; decide default-off + disclosure or stop calling the product zero-knowledge. Remove the passkey fallback seed.
- [ ] **HSM / Secure Enclave / TPM2** — not implemented; start with WebAuthn/YubiKey hmac-secret.
- [ ] **Secret leak sentinel** — no scan of outgoing agent/tool output against active secret hashes before remote inference.

---

## 🌐 Pillar 5: Decentralized Real-Time Sync & Sovereign Identity

- [x] **Sovereign passkey identity** — passkeys sign in and unlock the vault; no third-party OAuth dependency required.
- [x] **Local-first sync** — LocalEngine/RxDB outbox, retries, tombstones, notes replication.
- [ ] **CRDT for relational state** — `crdt` columns/helpers exist but no write path uses them; pull is notes-only and conflicts are last-write-wins. Decide merge semantics before claiming CRDT.
- [ ] **Decentralized Identifiers (DID)** — not started; passkey accounts are the current sovereign primitive.
- [ ] **Authorized realtime** — the realtime worker is unauthenticated and user-room-only; add signed room tokens and workspace rooms before building collaborative presence.

---

## How this file stays honest

1. Detailed status, evidence and sequencing live in `ROADMAPS/<domain>.md`; this file only summarizes direction.
2. Check off an item only when its `ROADMAPS` counterpart is verified in code.
3. Delete vision items that no longer fit; do not carry dead pillars for appearance.
