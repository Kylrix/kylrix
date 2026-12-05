# Code-Size Reduction (`LOC.md`)

> Goal: remove architectural duplication, not features. Measured, not aspirational.
> Baseline updated 2026-12-05; the previous "~240,000 LOC across 2,200+ files" is stale.

## Baseline (measured)

```
Product TS/TSX (non-test, app/components/context/hooks/lib/packages)
  889 files · 216,604 LOC
    components  229 files · 80,999
    lib         418 files · 85,998
    app         124 files · 24,967
    context      36 files · 10,254
    packages     71 files · 13,186
    hooks        11 files ·  1,200
Tests            94 files in these dirs · ~10,500 LOC (125 test files repo-wide)
Total            983 files · ~227,100 LOC
```

The 2,200-file figure included generated and deleted Appwrite trees. There is no separate `generated/` directory any more.

## What is actually duplicated today

| Vector | Evidence | Realistic reduction |
| :--- | :--- | :--- |
| Multi-transport operation logic | `lib/api/resources.ts` 4,853 lines, `lib/mcp/dispatch.ts` 465, Discord route 3,422, Telegram webhook 1,383, plus Server Actions | 20–35k |
| Mega-files | `resources.ts`, `app/api/discord/route.ts`, `ChatWindow.tsx` 2,897, `ConnectTopbar.tsx` 2,789 | 5–10k (mostly movement, some deletion) |
| Per-entity sync flush handlers | `flushNotePending`, `flushGoalPending`, `flushCredentialPending`, `flushTotpPending`, `flushEventPending`, `flushFormPending` in `lib/services/sync-engine.ts` | 3–6k |
| Per-entity UI hydration | `NotesContext` / `TaskContext` / `EventsContext` repeat pending/diff/guest-key logic | 8–15k |
| Manual DTO converters and `any` envelopes | ~3,730 `any`; worst in `resources.ts` (221), `turso-ops.ts` (126), `lib/data/index.ts` (116) | 5–12k |
| Legacy naming/shim residue | `context/appwrite-context.tsx`, `appwriteAccountId` migration shims, three MCP entrypoints, re-export shims | 1–3k |

**Realistic landing zone:** 150k after Phases 1–2, 120k after Phase 3–4, stretch 100k only if DTO generation and transport consolidation both finish. The old plan's "-140k in five phases" assumed deleting Appwrite layers that are already gone; those lines no longer exist to delete.

---

## Phase 1 — Finish Appwrite eviction & consolidate the DB layer

- [x] **Delete `lib/appwrite/`.** Directory is absent; no `appwrite`/`node-appwrite` dependency remains in `package.json`.
- [x] **Remove Appwrite fallbacks from `secure-ops/projects.ts`.** No Appwrite references remain there.
- [ ] **Partial — Drizzle repository adoption.** `lib/db/repository.ts` (1,056 lines) is Drizzle-based and live, but `lib/api/resources.ts` and `lib/actions/turso-ops.ts` still contain hand-built query paths. Convert resource by resource.
- [ ] **Delete `appwrite.config.json`** (447 KB) and the Appwrite compose/provision path — see `OPERATIONS_QUALITY.md` P0.
- [ ] **Rename `context/appwrite-context.tsx`** and its 8 consumers to a neutral vault context; remove dead `syncTier*FromAppwrite*` shims once migration data is confirmed unused.
- **Exit gate:** `rg -i appwrite` only matches historical migration columns/comments, compose is Turso-only, Docker build passes.

## Phase 2 — Unified tool dispatch & thin transports

- [x] **Registry exists.** `lib/tools/registry.ts` holds 56 ecosystem tool definitions with domain/action metadata, executed by UI and agent paths.
- [ ] **Upgrade to the contracted `SystemTool`.** Registry currently uses loose `Record<string, any>` parameters and `{success,data,error}` results — no Zod input/output schemas, no typed invocation context. This is the prerequisite for generation.
- [ ] **Convert `ApiResources` into tools** (or tools that call the same primitives), then make REST/MCP/bots thin adapters. Start with notes, goals, events, forms, vault-read, workspaces.
- [ ] **Generate MCP tools from the registry** instead of `lib/mcp/tool-catalog.ts` hand-maintenance; closes parity gaps by construction.
- [ ] **One error envelope + middleware pipeline** for auth, entitlement, rate limit, audit, realtime broadcast (see `FUNCTIONAL_MODULARITY.md` Items 1 and 4).
- **Exit gate:** adding a resource requires one tool definition; no new per-transport handler code.

## Phase 3 — Generic local-first entity store

- [ ] **`createEntityStore<T>`** covering LocalEngine hydration (guest + user keys), dirty checks, `autonomicSyncEngine.isPending`, optimistic update and workspace binding.
- [ ] **Migrate `NotesContext`, `TaskContext`, `EventsContext`** first; target ≤150 lines each.
- [ ] **Delete duplicated guest/prefix key handling** after migration.
- **Exit gate:** three entities on the generic store with identical sync behavior and tests.

## Phase 4 — Sync engine adapters

- [ ] **`SyncAdapter<T>` registry** in `lib/services/sync-engine.ts`.
- [ ] Replace the six `flush*Pending` functions with registrations; keep retry/backoff and tombstone semantics unchanged.
- [ ] **Failure-injection tests** for each adapter (timeout, conflict, deleted row).
- **Exit gate:** adding an entity requires one adapter registration, no switch statement edit.

## Phase 5 — Schema-derived validation

- [ ] **Add `drizzle-zod`** (not currently a dependency) and generate insert/update schemas from `lib/db/schema.ts` (89 canonical Turso tables).
- [ ] Replace duplicate validators in `lib/validations/` and hand-written DTO interfaces; keep API output shapes stable (or version them).
- [ ] **Feed the OpenAPI spec** from these schemas so REST and MCP cannot drift.
- **Exit gate:** one source of truth for column types; OpenAPI generated.

---

## Trajectory (estimates, re-measure each phase)

| Milestone | Est. non-test LOC | Cumulative |
| :--- | ---: | ---: |
| Baseline (measured) | 216,600 | — |
| Phase 1 complete | ~214,000 | −2,600 |
| Phase 2 complete | ~185,000 | −31,600 |
| Phase 3 complete | ~172,000 | −44,600 |
| Phase 4 complete | ~166,000 | −50,600 |
| Phase 5 + cleanup | ~150,000 | −66,600 |
| Stretch (not promised) | ~120,000 | −96,600 |

The honest target is ~150k without feature loss. Anything below that requires removing product surface or generating large UI layers; do not fake it with `any` or deleted tests.

## Guardrails

1. **Zero feature regression.** Every capability in `PRODUCT_SURFACES.md` must still work.
2. **Local-first survivability.** Offline reads/writes and tombstones unchanged.
3. **No `any` laundering.** Reduction must come from generics and deletion, not casts.
4. **Measure, don't estimate.** Add a repeatable LOC script so each phase is verified the same way (current numbers were measured with `find`/`wc`).
