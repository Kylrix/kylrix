# Agentic AI & Flows

> Scope: Kylie/Sidekick agents, tool execution, patching, sessions, flows/plugins, scheduler, WebMCP, agent identity.
> Status: `[x]` shipped · `[ ]` open.

## 1. Agent surfaces

- [x] **Kylie topbar agent** — full-screen `AgenticPanelContent` with session drawer.
- [x] **Sidekick drawer** — global `kylrix:open-sidekick` event with object context; hydrated instantly from `SidekickHistoryBridge`.
- [x] **Workspace-scoped sessions** — `agentic_sessions` keyed by workspace/project; switching workspace resets to the matching session or empty state.
- [x] **Agentic workspace isolation** — agents run in an agentic workspace with jailing (`lib/workspaces/jailing.ts`).
- [x] **Schema-assisted editing** — `generateObjectAssistSchemaAction` for ideas, goals, events, forms, secrets, TOTPs.
- [x] **Safe error surfaces** — AI actions wrap errors with `getAgenticUserMessage`, never leaking provider stack traces.

## 2. Patching & execution

- [x] **Patching engine** — anchor-based surgical edits (`before/after/target/replacement`) instead of re-emitting whole documents (`lib/agentic/patching-engine.ts`).
- [x] **Tool registry** — 56 ecosystem tools (`lib/tools/registry.ts`) plus 23 agentic tools (`sdk/contracts/agentic.ts`); feature gating in `lib/tools/gate.ts`.
- [x] **Client executor** — `lib/agentic/client-executor.ts` dispatches UI actions, routes and toasts in the browser.
- [ ] **P1 — Clarify what the executor is.** It is a UI action dispatcher, not a sandbox; it cannot run shell/FS/network code, which is fine. Document the boundary so “sandbox” work is not built for a threat that does not exist.
- [ ] **P1 — Durable run state.** No snapshot/replay; a failed or reloaded run cannot resume mid-step. Persist step state (input, tool, result, approval) per session with resume/abort, and expose a trace to the user (`TODO.md`).
- [ ] **P2 — Human-in-the-loop approvals** for destructive tools (delete, share, vault write): pause the run, request Sudo/approval, then continue.
- [ ] **P2 — Tool output secret sentinel** before any remote model call (`SECURITY_VAULT.md` §5).
- [ ] **P2 — Budgeting** — per-run token/tool-call/time caps with user-visible usage (`compute_balances` exists; enforcement is unclear).

## 3. Model providers

- [x] **Cloud providers via AI SDK** — provider abstraction (`lib/agentic/llm-provider.ts`, `runtime.ts`), BYOK keys (`agent_byok_keys`).
- [ ] **P2 — Local inference.** Ollama/llama.cpp/vLLM integration is a vision item (`ROADMAP.md` Pillar 2). Start with Ollama over localhost + an explicit “no cloud fallback” switch for private workspaces.
- [ ] **P2 — Semantic routing** between local and remote models with a hard rule: vault/private context never leaves the device.
- [ ] **P3 — Context caching** to reduce token cost on repeated workspace context.

## 4. Flows / plugins

- [x] **Manifest + marketplace** — `/flows` catalog and installed views, `/flow/[id]`, `lib/flows/manifest.ts`, install/bindings.
- [x] **Triggers + actions** — event triggers, scoped bindings, schedules (`lib/flows/schedule.ts`), PII handling (`pii.ts`), client and server runtimes (`runtime.ts`, `runtime-server.ts`).
- [x] **Declarative, non-eval execution** — conditions use a side-effect-free expression evaluator with an allow-list and forbidden-token check (`lib/flows/expression.ts`); actions are an internal registry. There is **no** `eval`/`new Function`/user-code path. (The old TODO calling for a QuickJS sandbox was based on a false premise and has been removed.)
- [ ] **P1 — Trust model for installed flows.** Define what a manifest may request (read/write per entity, notify, external HTTP), show permissions at install, and enforce at runtime. Without this, marketplace installs are opaque.
- [ ] **P1 — Manifest signing/integrity** for marketplace distribution (author key, content hash), plus revocation of a bad version.
- [ ] **P1 — Outbound HTTP action policy** — if/when flows can call the network, require an allow-list and SSRF protection; today keep network actions out of the registry.
- [ ] **P2 — Flow run history/observability** — last run, duration, error, affected objects; tie into scheduler job history.
- [ ] **P2 — Test harness** for flow definitions (given event + object, assert actions/conditions).

## 5. Scheduler

- [x] **Durable jobs** — SQL leases, retries/backoff, intervals, builtin `agent.run`, `notify.email`, `notify.telegram`, `notify.user`, `flow.run`; goal-deadline reminders; tick drivers (Cloudflare worker + GitHub Actions cron).
- [ ] **P1 — User-visible job history** and a retry/cancel UI; logs alone are not enough.
- [ ] **P2 — Per-workspace concurrency limits** to stop one tenant starving the tick.
- [ ] **P2 — Missed-run semantics** (catch-up vs skip) documented per job type.

## 6. WebMCP

- [x] **In-page tool surface** — `lib/webmcp/{registry,tools,polyfill}.ts` (~20 tools), `WebMcpContext`, inspector drawer, dev-only agent route. Tools match agent actions and respect the same workspace context.
- [ ] **P1 — Auth/permission review.** Confirm browser-exposed tools cannot be invoked by arbitrary page scripts without user intent; require explicit enablement per origin.
- [ ] **P2 — Parity with MCP catalog** once the shared dispatcher lands (`FUNCTIONAL_MODULARITY.md`).

## 7. Agent identity & keys

- [x] **Provisioning** — agent provisioning keys (`kyl_apk_`), AET envelopes, per-agent MEK derivation (`lib/security/zero-knowledge.ts`), identity endpoints.
- [x] **Sealed agent reads** — `?sealed=1` prevents agents from receiving plaintext workspace secrets by default.
- [ ] **P1 — Object capabilities (O-Caps).** Agents get workspace-level grants today; no per-object ephemeral capability. This is a prerequisite for safely delegating a single note/credential (`ROADMAP.md` Pillar 3).
- [ ] **P2 — Key rotation/revocation UX** for agent keys, with last-used and scope display.
- [ ] **P2 — Cross-agent messaging bus (A2A)** — zero references in repo; design with signed messages and workspace-scoped channels before implementation.

## 8. Long-horizon (vision, not near-term)

- [ ] **P3 — Agent mesh over WebRTC/libp2p** across IDEs/machines.
- [ ] **P3 — Self-synthesizing cross-tool memory** (directory context distillation from Cursor/Claude/CLI).
- [ ] **P3 — Cryptographic O-Cap delegation chains** for subagents.

Keep these in `ROADMAP.md` only; do not schedule them until the shared dispatcher and O-Cap primitives exist.

## 9. Sequencing

1. **P1:** durable run state + approvals; flow permission manifest + signing; scheduler job history; executor boundary docs.
2. **P2:** local inference switch; O-Cap grants; WebMCP enablement review; secret sentinel; flow run history.
3. **P3:** mesh, A2A, memory distillation.
