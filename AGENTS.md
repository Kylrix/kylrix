# AGENTS.md

Instructions for agents and humans building Kylrix. Keep this file short; deeper context lives outside the repo.

## Project context lives in Kylrix (dogfooding)

- Detailed product context, architecture rationale, quirks, bug history, and active work live in the **`kylrix` workspace** in Kylrix (`6a56931700162d00af2f`) — the project organizes its own open-source work inside the product itself (ideas, goals, agent sessions, MCP).
- Read the relevant `product-context` ideas before large changes. Access via hosted MCP `https://kylrix.tech/mcp` (preferred) or the `kylrix` CLI/MCP bridge.
- **Contributors should request access to that workspace** if they need the full context. A self-serve access-request flow (form/flow pipeline, built on Kylrix) is being worked on; ask a maintainer in the meantime.
- When facts change, **update the relevant Kylrix idea directly** instead of adding new repo skill files for product context. Workspace notes can lag the code; the live code and `ARCHITECTURE.md` win.

## Sources of truth

- `ARCHITECTURE.md` — current stack and runtime; per-domain guides in `docs/`.
- **Pricing** — `apps/web/src/components/landing/PricingSection.tsx` (and `/pricing` copy) + `apps/web/src/server/billing/pricing-math.ts` are canonical (Pro `$12/mo` / `$126/yr`; Teams `$60/mo` base for 5 seats incl. owner, `+$10/mo` extra seat up to 100, `$630/yr` base + `$105/yr` extra seat; yearly bills 10.5 months). Keep README, ARCHITECTURE, docs, and public/OG copy aligned; do not reintroduce legacy `$10`/`$50` pricing.
- **Plan limits and rate limits** — `apps/web/src/server/billing/entitlements.ts` and `apps/web/src/server/rate-limits.ts` are canonical (Free: 3 workspaces, 2 people/workspace, 1 active agent key, 30 req/min, 500/day; Pro: 600/min, 50k/day, unlimited workspaces/agent keys/share links, 3 people/workspace; Teams: 3,000/min, 500k/day, paid seats; Contributor = Pro while a merged PR is within 30 days). Update docs/copy to match code.
- `turso-schema.sql` — canonical schema. Drizzle in `apps/web/src/server/db/schema.ts` must mirror live tables exactly; Drizzle `select()` breaks on missing or undeclared columns. A new table needs DDL + Drizzle + (when read before migration) a lazy idempotent `CREATE TABLE IF NOT EXISTS`; mutate schema additively.
- Repo layout: `apps/web` (TanStack Start + Vite + React 19 + TS + Tailwind/OpenBricks), `packages/{cli,protocol,sdk,vscode}`. Strictly `pnpm` (never npm/yarn), Node 22.

## Non-negotiables

- **Local-first.** UI paints and edits from LocalEngine/RxDB immediately; the server is a durable replica. Never put structured app data in `localStorage`.
- **One writer.** Object creates/updates go through the local stores + `apps/web/src/lib/local-first/sync.ts` queue, not direct server functions from components. Keep optimistic IDs (`data.id`) stable. Partial updates patch only provided fields; metadata JSON merges, never replaces.
- **Queue correctness.** Pending entries are keyed `kind:id`; any store whose IndexedDB keyPath is not `id` must pass a matching `keyOf` to `createLocalStore`. Never let an empty remote page wipe non-empty local rows; preserve pending local edits over remote; tombstones stop deleted rows resurrecting.
- **Shell-first.** Client route loaders and detail views never await auth/network/server actions; render from shell/cache synchronously and revalidate in the background. Don't call a server action on drawer/detail open when a list/cache row exists. Bound all list reads with `LIMIT`.
- **DB hygiene.** No interactive SQL transactions for batch upserts — upsert row-by-row. No per-keystroke flush; keep the sync engine's debounce/retry constants. Fix root causes; never swallow errors or return phantom success rows.
- **Workspaces.** Membership requires both entity fields (`workspaceId`/`projectId`, `isWorkspace`; normalize camelCase + snake_case) and an idempotent `workspace_objects` join row. `personal|inbox|default` are non-workspace scopes. TOTP/flows/agent sessions may carry workspace in joins/metadata. Moves go through `apps/web/src/lib/local-first/move.ts` → queued `server/move.ts`; keep joins, caches, metadata, and workspace tags in sync.
- **Ownership.** Every object belongs to the signed-in human `userId`; agents never create separate ghost accounts.
- **Client/server boundary.** Client code must never import/use `lib/db`/libSQL or node builtins. Use server functions/actions from narrow leaf modules and lazy imports; keep server-only code off the client graph. `routeTree.gen.ts` is generated — never hand-edit it; regenerate after adding/removing routes.
- **UI = OpenBricks.** Opaque surfaces only (`#161412` shell, `#000` cards, white-alpha borders), pure white text (no muted text opacity), official fonts Satoshi/Clash Display/JetBrains Mono. Desktop details use the native right sidebar below the topbar that pushes content (not an overlay modal); mobile uses bottom sheets/fullscreen. Settings edits open a sidebar/drawer, never inline inputs. Vault unlock is on-demand via the sudo drawer, never a persistent locked banner. Use container queries in the rail; prefer `--ob-*` tokens and keep dark values frozen.
- **Security.** Vault encryption is client-side, but only **personal keychain** accounts (master password/passkey) are zero-exposure: their MEK is wrapped only by the user's factor and never leaves the device. Default accounts use lazy managed provisioning—a random MEK sealed under a chain rooted in `KYLRIX_MEK` that the server can unwrap for zero-prompt use until the user configures a personal factor (personal setup adopts the existing MEK and removes escrow dependence). Never describe managed accounts or opt-in `X-Kylrix-Agent-Token` server-decrypt requests as server-blind/zero-exposure. Default AET agent envelopes stay client-side; header mode decrypts in server memory per request (https/loopback only) and headers must never be logged. Secrets decrypt only in memory; never log, print, or commit secrets, env files, or pulled vault payloads. Protect `KYLRIX_MEK` and `BETTER_AUTH_SECRET`, enforce PAT/agent scopes, and keep sensitive fields redacted in audits/logs. See `SECURITY.md`.
- **Vocabulary.** User-facing: Ideas (not notes), Goals (not tasks), Secrets / Auth codes (not passwords/TOTP), Workspaces (not projects), Flows, Agent Inbox. Backend legacy names remain (`notes`, `projects`, `tasks`, `passwords`, `totp`); translate only user-facing copy. Use "Table"/"Row", not collection/document.
- **Reality wins.** A real user bug report supersedes any documented invariant — fix the root cause, then update the Kylrix idea.

## Shipping & collaboration

- **Commit and push every discrete fix/update immediately** to the current branch — small, focused commits with clear messages so history shows exactly when each feature landed. Do not leave changes uncommitted waiting to be asked. No co-author or bot signatures.
- **Verification is opt-in.** Don't run `pnpm build`, `pnpm lint`, tests, or dev servers unless the user explicitly asks. When asked, fix until `pnpm lint` and `pnpm build` pass with zero errors before pushing.
- Pushing `run` triggers `.github/workflows/deploy-cloudflare.yml` only when repo variable `SUCCESSFUL_BUILD == 'true'`. Keep `SUCCESSFUL_BUILD` off (`false`) by default. Only toggle it on (`true`) if `pnpm lint` and `pnpm build` were actually run and both succeeded in the same verification pass—and only after an explicit verification request. If either fails or was not run, leave/set it to `false`. Never deploy manually unless asked.
- Stay surgical: fix the requested root cause, don't refactor unrelated code or add unasked features, and remove dead files/code.
- `CONTRIBUTING.md` covers PRs and the contributor Pro program. Report and track work in Kylrix (goals/ideas/agent sessions) so open-source work stays dogfooded on the product.
