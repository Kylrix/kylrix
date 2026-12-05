# Kylrix Roadmaps

Execution roadmaps split by domain. Each file uses the same convention:

- `[x]` — shipped and verified in the repository (evidence path or commit noted).
- `[ ]` — open. Partial work stays open and states the remaining gap.
- `P0` blocking a release · `P1` next · `P2` planned · `P3` exploratory.

Snapshots are dated; re-verify before treating `[x]` as current.

## Current snapshot (2026-12-05)

| Metric | Value |
| :--- | :--- |
| Branch | `master` @ `4b27f86` |
| Product TS/TSX (non-test) | 889 files · ~216,600 LOC |
| Test files | 125 repo-wide (94 inside the canonical app/component/lib dirs) |
| Total incl. tests | 983 files · ~227,100 LOC in the canonical dirs |
| Largest areas | `components` ~81k · `lib` ~86k · `app` ~25k · `packages` ~13k |
| Stack | Next.js 16.5 (Turbopack), React 19, Better Auth, Turso/libSQL + Drizzle, RxDB/Dexie, PartyKit |
| Declared dead | Appwrite runtime (AGENTS.md) — yet compose/config remnants remain; see `OPERATIONS_QUALITY.md` |

## Index

| File | Domain | Headline reality |
| :--- | :--- | :--- |
| [AUTH_IDENTITY.md](./AUTH_IDENTITY.md) | Auth, sessions, passkeys, OAuth/OIDC, identity | Better Auth is canonical; passkey single-ceremony login shipped; organization scoping still pending. |
| [SECURITY_VAULT.md](./SECURITY_VAULT.md) | Vault crypto, MasterPass, Sudo, MFA, secret hygiene | Argon2id + AES-GCM and deterministic vault workflows shipped; HSM/PRF/exec injection pending. |
| [DATA_SYNC_STORAGE.md](./DATA_SYNC_STORAGE.md) | Turso/Drizzle, LocalEngine, sync, realtime, storage, search, export | Local-first + Turso + tombstones shipped; CRDT, vector search, chunked blobs pending. |
| [PRODUCT_SURFACES.md](./PRODUCT_SURFACES.md) | Notes, goals, events, forms, workspaces, inbox, collaboration, billing | Broad feature set shipped; polish, gaps and entitlement edges remain. |
| [AGENTIC_AI.md](./AGENTIC_AI.md) | Kylie/Sidekick, patching, runtime, flows | Agent UI, patching engine and live flows shipped; sandbox, durable replay, agent mesh pending. |
| [DEVELOPER_PLATFORM.md](./DEVELOPER_PLATFORM.md) | REST v1, MCP, OAuth provider, CLI, VS Code, bots, scheduler | All surfaces exist; parity is maintained by hand and needs a shared dispatcher. |
| [OPERATIONS_QUALITY.md](./OPERATIONS_QUALITY.md) | Build, CI, self-host, tests, perf, observability | Broken Docker build and non-gating CI are the top release risks. |
| [LOC.md](./LOC.md) | Code-size reduction | Baseline corrected from 240k/2.2k to ~217k/889; Phase 1 is mostly done, Phases 2-5 open. |
| [FUNCTIONAL_MODULARITY.md](./FUNCTIONAL_MODULARITY.md) | Universal tool dispatch | Still the target architecture; almost all phases open. |

## Long-horizon vision

[`../ROADMAP.md`](../ROADMAP.md) keeps the five decade-scale pillars (vendor independence, local inference, agent mesh, HSM, CRDT/DID). This directory is the executable breakdown; the root file should only hold direction, not duplicate status.

## How to keep this honest

1. When shipping, flip the matching `[x]` here in the same PR and cite the file/commit.
2. When an item becomes irrelevant, delete it — do not leave "done enough" checkboxes.
3. Prefer measured claims (LOC, test count, route list) over adjectives.
4. Any "invariant" contradicted by a real bug report loses; update the roadmap and the skill doc together.
