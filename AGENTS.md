# CRITICAL ARCHITECTURAL CONSTRAINTS (APPWRITE DELETION & SHIM PURGE)

1. **APPWRITE IS PERMANENTLY DEAD:** The Appwrite project, API keys, console project, and SDK packages are completely gone.
2. **DO NOT PRESERVE LEGACY SHIMS:** Because Appwrite was deeply integrated, temporary shims and mock types were created during package removal to stop builds from breaking. These shims and generated directories (e.g., `generated/`) are now toxic dead-ends causing 20-minute request hangs and serverless CPU exhaustion.
3. **PERMISSION TO DELETE:** Kylrix is local-first and modular. You do not need to nurse dead Appwrite types or legacy wrappers. **Delete the legacy modules, delete the shims, and delete the Appwrite-owned `generated/` directory.** Do not fear deleting dead code.
4. **DIRECT INTERACTION RULE:** All data fetching and authentication must wire directly into **Better Auth** and **Turso / libSQL**. Apply common sense to avoid creating a cascade of lint errors, but prioritize ruthless deletion of dead Appwrite-dependent layers over preserving non-functional wrappers.

# KylrixOrganization - Organizaion Local Agent Guide

# AGENTS.md - System Orchestration

## Core Operational Directives
1. You are an autonomous software engineering agent tasked with maintaining the [Project Name] ecosystem.
2. Your development workflow is strictly governed by financial and performance budgets detailed in `TOKENS.md`.

## 🐕 Dogfooder Role (This Repository Only — Do Not Template)

Kylrix is officially dogfed in this workspace. That changes the job: you are not only a user of Kylrix, you are its maintainer while using it.

1. **Use it for real work.** Persist plans, goals, decisions, and discoveries through the Kylrix MCP tools directly (`mcp__kylrix__*`, using `mcp_list` / `mcp_get` / `mcp_call` when a tool is deferred) as described in the sections below — not in scratch markdown.
2. **Fix what breaks, without asking.** When a product path you are actively using misbehaves (wrong shape, missing field, broken filtering, silent empty list), fix the root cause in this repo as part of the same task, and document the quirk in the matching Kylrix workspace idea (category `product-context`). This licence applies only to Kylrix itself.
3. **One workspace per codebase.** A workspace is a project. Keep one Kylrix workspace for a given repository and open multiple agent sessions inside it rather than minting one workspace per session or multiple workspaces per repo. Exceptions are fine when a genuinely separate project shares the repo tree.
4. **This section is not portable.** Do not copy this "dogfood Kylrix" instruction block into unrelated projects that merely consume Kylrix; several rules here are specific to this organization and repo.

## 🗂️ Product & Agent Context Lives in the Kylrix Workspace (STRICT)

Repo-specific product context must not be stored as repo skill files. Former `.agents/skills/<topic>/SKILL.md` context (architecture, invariants, design system, security, sync, workspaces, TanStack port, and domain playbooks) was migrated into the Kylrix workspace **`kylrix`** as ideas in category `product-context`, tagged `code`, `product-context`, `agent-skill`, `kylrix-context`, plus the original skill name and domain tags.

1. **Retrieve from Kylrix:** call MCP `list_workspaces` to get the `kylrix` workspace id, then `list_ideas({ workspaceId })` for that workspace; context idea titles start with `Kylrix context:`. Filter/search by tag or title and read with `get_idea({ id })`. Do not manually invoke CLI commands for this.
2. **Update in Kylrix:** when you learn a quirk, change an invariant, or refine guidance, update the matching workspace idea directly with MCP `update_idea`. If no existing idea fits, create one with MCP `create_idea` in the `kylrix` workspace using tags `code`, `product-context`, `agent-skill`, `kylrix-context`, plus the domain tag.
3. **Keep the repo lean:** do not recreate product-context skill directories under `.agents/skills/`. That directory holds only the handful of installable product-usage skills agents need to use Kylrix (`api`, `cli`, `kylrix-mcp`, `oauth2`, `selfhost`), catalogued in `.agents/skills/SKILLS.md`.
4. **Official base URI:** MCP and integrations target the official Kylrix web URI (`https://www.kylrix.space`); never hardcode local hosts such as `localhost:3005` as the base URI.

## 🔁 Cross-Harness Session Continuity

A new harness (Claude Code, Codex, Cursor, phone, or this one) must be able to pick up where the last one stopped without replaying transcripts.

1. **Resume first:** call MCP `resume_agent_session` with `repo` derived from `git remote get-url origin` (for example `Kylrix/kylrix`) or `workspaceId` when known. It resolves session by id → repo → workspace and returns a handoff brief.
2. **Checkpoint early and often:** call MCP `checkpoint_agent_session` with `{ sessionId, summary, kind: 'progress', next: '<single next step>' }` at milestones, decisions, and blockers. Checkpoints are the sync unit; chat transcripts are not.
3. **Briefs fold automatically:** resuming a session folds only checkpoints after the brief watermark — harnesses never invoke a summarize step themselves.
4. **Ideas, goals, events, notes keep their own sync.** Do not route agent continuity through them, and do not store session continuity in them.

## Execution Lifecycle
*   **Phase 1 (Bootstrap):** On initialization, read `TOKENS.md` once to configure your output parser and tool-selection priority weights. For product-usage or integration work, read `.agents/skills/SKILLS.md` first (catalog of the handful of installable product-usage skills), then open only the matching skill. For domain and product context, retrieve the relevant tagged ideas from the `kylrix` workspace (category `product-context`; tags `code`, `product-context`, `agent-skill`, `kylrix-context`, plus domain tags such as `openbricks`, `security`, `sync`, `workspace`, `tanstack-port`) via MCP `list_workspaces` then `list_ideas` / `get_idea` — do not scan repo skill directories one-by-one. For **architecture, vendor choice, or long-term stack** decisions, read the `Kylrix — North Star` workspace idea before proposing dependencies.
*   **Phase 2 (Execution):** Maintain those constraints across all loop iterations. If your context window approaches 80% capacity, execute a self-directed context summary pass using the guidelines in `TOKENS.md`.

## 🧠 Continuous Learning & Anti-Regression Mandate (STRICT)

1. **Heavy Emphasis on Learning**: To eliminate "two steps forward, one step backward" scenarios (where consecutive agents undo prior fixes, misinterpret subtle behaviors, or break fragile code paths), agents MUST proactively capture and document learnings.
2. **Document Every Non-Trivial Quirk**: Whenever you make changes, fix bugs, or decipher an implementation nuance that requires even the slightest brainpower to understand, you MUST document your findings in the matching Kylrix workspace idea (category `product-context`, in workspace `kylrix`).
   - Update the relevant tagged idea directly with MCP `update_idea`.
   - If no existing workspace idea fits the domain, **create a new idea** with MCP `create_idea` in the `kylrix` workspace tagged `code,product-context,agent-skill,kylrix-context,<domain>` and register it with a clear title/domain tag — do not create a new subdirectory under `.agents/skills/`.
   - Never leave hard-learned codebase quirks undocumented.
3. **Knowledge Base Hierarchy (workspace ideas vs `.agents/skills/` vs `docs/`)**:
   - **Product Context Ideas (Kylrix workspace `kylrix`)**: Operational knowledge specifically tailored for developers and autonomous AI agents actively modifying the codebase in real-time. Contains implementation rules, non-negotiables, code quirks, data models, and workflows, tagged `product-context`, `agent-skill`, `kylrix-context`, `code`, plus domain tags.
   - **Installable Product Skills (`.agents/skills/`)**: Only the handful of skills other agents install to use Kylrix (`api`, `cli`, `kylrix-mcp`, `oauth2`, `selfhost`), catalogued in `.agents/skills/SKILLS.md`. Not a home for repo product context.
   - **System Documentation (`docs/`)**: Comprehensive public and internal reference documentation intended for human developers, integrators, and AI agents. Answers every possible question regarding system architecture, feature behavior, data flows, edge cases, and rationale.

## 🔒 Invariants & Real-World Reality Principle (STRICT)

1. **Non-Negotiable System Invariants**: System invariants represent locked-in architectural constraints (e.g. workspace item filtering rules, `isWorkspace` / `projectId` stamping, `project_objects` joins, single database `passwordManagerDb`, Table/Row terminology, LocalEngine tombstones, and real-time PartyKit event dispatches).
2. **Real-World Reports Supersede Recorded Invariants**:
   - There is a recognized possibility that a past or rogue agent implemented something incorrectly and recorded it as an "invariant".
   - **Real-world bug reports and practical system behavior ALWAYS supersede locked-in invariants.**
   - *Example*: If workspace item filtering logic in vault secrets causes valid user items to disappear or fail to load, any invariant enforcing that specific broken filtering logic is not just useless—it is a dangerous pothole. Use discretion! When real-world user reports indicate broken behavior, fix the root issue and update the invariant documentation accordingly.

## 🏗️ Architectural Mandates

### 🚫 IMMUTABLE FILES & CLI SAFETY (STRICT)
- **NEVER Hand-Edit `appwrite.config.json`**: Hand-editing `appwrite.config.json` is strictly forbidden. It causes schema drift and catastrophic data loss.
- **NEVER Run `appwrite push`**: NEVER execute `appwrite push` or any of its push subcommands (`appwrite push tables`, `appwrite push all`, etc.). Pushing overwrites and wipes live databases and existing user records.
- **NEVER Run Ad-Hoc Node/TS Scripts Against Appwrite (STRICT)**: Never write or execute ad-hoc Node/TS scripts (`node -e`, `npx tsx`, inline scripts, or direct SDK admin calls) passing Appwrite admin credentials to query or mutate backend state directly. Schema operations MUST strictly use the official Appwrite CLI (`appwrite tablesdb ...`). All agent data creation, dogfooding, and testing MUST strictly go through the **Kylrix MCP tools directly (`mcp__kylrix__*`)** using OAuth or a PAT.
- **No Direct Appwrite Admin API Usage**: Do not invoke raw Appwrite admin endpoints or bypass the product API layer. Use the official Appwrite CLI for schema inspection/migrations, and the Kylrix MCP tools (`mcp__kylrix__*`) directly for all resource operations.
- **Prefer Internal Methods**: Use existing in-process functions, Server Actions, and SDK helpers instead of exposing new API surfaces.
- **Data Consolidation**: When returning shaped payloads to hydrate multiple UI widgets, use Server Actions or consolidated internal service methods.

### ✅ SOURCE CONTROL PERMISSIONS
- **Always Run `git pull` First (STRICT)**: The agent MUST always execute `git pull` at the start of every session or before beginning any work, task execution, or file modifications. This ensures the working tree is cleanly aligned with the remote upstream repository and prevents diverged branches or merge conflicts.
- **Git Operations Permitted**: The agent is permitted and expected to perform Git operations. After implementing any fix or feature, the agent must consolidate the modifications, perform a commit with a descriptive message, and push the changes immediately. **Do not wait for the user to ask** — commit + push is part of finishing the task (see also `shipping-mode`).
- **Pure Commit Messages (STRICT)**: When committing, NEVER add any co-author metadata (e.g., `Co-authored-by:` headers, names, or emails). Commit messages must contain only the pure commit message description. Leave author identification entirely to the automatic system git configuration.
- **Conditional Fork Syncing (STRICT)**: Routine pushes go to `origin` (`Kylrix/kylrix`). Pushing to the fork (`nathfavour/kylrix`) triggers automated Vercel deployments where build minute quotas are limited. Therefore:
  - Do NOT sync the fork on routine commits when build/lint have not been executed.
  - Whenever `pnpm lint` and build / type check verification are run and pass with zero errors, autonomously sync that verified commit to the fork immediately (`env -u GITHUB_TOKEN gh repo sync nathfavour/kylrix --source Kylrix/kylrix` or `env -u GITHUB_TOKEN gh api -X POST /repos/nathfavour/kylrix/merge-upstream -f branch=master`) without waiting for or asking manual permission.

### ⚡ Development Standards
- **Canonical App**: Only implement against **`kylrix/`**. Legacy trees at repo root are for reference only.
- **Tailwind CSS**: Use Tailwind CSS and Vanilla CSS for maximum flexibility and modern looks according to openbricks design language. MUI and its co-dependencies are deprecated and must be removed.
- **Opaque Surfaces**: No gradients or translucent backgrounds on product chrome. Canonical UI rules live in Kylrix workspace ideas tagged `openbricks` / `product-context`.
- **PNPM Only**: Always use `pnpm` for package management. NEVER use `npm` or `yarn`.
- **Global Unmount Policy**: Strictly use conditional rendering (`{isOpen && <Component />}`) for all overlays (drawers, modals, sidebars) instead of relying on visibility props. This physically removes the component and its invisible backdrops from the DOM when closed, mathematically preventing interaction blocking.
- **Interactivity Standards**: Use `keepMounted: false` and `disablePortal: true` for all OpenBricks drawers/modals to ensure they stay contained and cleanup correctly.
- **Surgical Execution**: For 'surgical fixes', prioritize direct, high-precision code modifications. Skip build/lint/test cycles unless explicitly instructed to validate. Aim for maximum velocity in resolving identified issues. Sometimes you only run `pnpm lint` or nothing at all (instead of running lint and build all the time), especially for minor edits, feature additions, or changes with low LOC and low chances of introducing new bugs.
- **Zero Speculation**: When the user identifies a specific error (ReferenceError, SyntaxError, etc.), fix exactly that error and stop. DO NOT check for similar errors in other files or attempt to 'proactively find' related issues. Resolve the reported problem surgically and get out of the way immediately.
- **Strict Scope Enforcement (STRICT)**: DO NOT edit, touch, clean up, refactor, or fix files that were not explicitly mentioned or directly affected by the user's explicit request. Strictly restrict all modifications to the exact target files requested. Unsolicited edits to adjacent or unrelated files are strictly prohibited.
- **Layman-First**: Prohibit technical jargon (e.g., E2EE, Entropy, Node, Nexus, Decentralized, Agentic) in all UI copy and descriptions. Use simple, direct, layman-friendly English (e.g., Secure, Private, System, Smart). Prioritize accessibility and user adoption over technical metaphors.
- **Terminology Mandate (STRICT)**: Use **"Table"** instead of "Collection" and **"Row"** instead of "Document" in all code, comments, logs, and internal documentation. The Appwrite-native "document" and "collection" terms are deprecated and must never be reintroduced. This applies to method names (e.g., `listRows` over `listDocuments`), variable names, and UI copy.
- **Turso Single Source of Truth Mandate (STRICT)**: `turso-schema.sql` at the repository root is the single source of truth for all Turso SQLite database schema definitions, tables, columns, constraints, and indexes (e.g. `workspaces`, `workspace_members`, `workspace_objects`). Drizzle schema definitions in `lib/db/schema.ts` export table aliases (e.g. `projects = workspaces`, `projectObjects = workspaceObjects`) for backward compatibility, but SQL queries and database operations must align strictly with the physical table and column structures in `turso-schema.sql`.
- **Single Database Mandate**: Kylrix uses a single-database design where all tables exist inside a single Appwrite database ID: `passwordManagerDb` (as defined in `appwrite.config.json`). References to `whisperrflow` or any database ID other than `passwordManagerDb` are invalid and will fail runtime execution. Ensure all database operations target `passwordManagerDb` or use the configuration constants.
- **Last-Mile Testing Standards**: Core security, privacy sanitization (`lib/ai/sanitizer`), deployment surface detection (`lib/deployment/surface`), workspace isolation (`lib/workspaces`), and utility functions must maintain robust unit test coverage using Vitest to guarantee zero data leaks and zero regression edge cases across runtime contexts.

### 🤖 Agent Verification & Tooling Policy (STRICT)
- **No Playwright Unless Asked**: Do not run Playwright, headless browser verification, screenshot capture, or pixel/FPS checks unless the user explicitly requests it. User's eyes are the verifier by default.
- **No Agent Dev Servers**: Do not start dedicated dev servers (`pnpm dev`, `next dev`, etc.) as the agent. Port `3005` is user-pinned — never occupy it or spawn competing servers. If a running server is needed, ask the user to start it.
- **No Build/Lint Unless Asked (STRICT)**: NEVER run `pnpm build`, `pnpm lint`, `tsc`, or equivalent verification commands unless the user explicitly asks for them in their prompt. Zero unprompted linting or building under all circumstances. Default strictly to surgical code edits.
- **Web App Build & Lint Scope (Siloed Subpackages)**: When the user requests 'build' or 'lint', it strictly refers to the primary web application and its HTTP API (`kylrix/`), which is what this monorepo is centered around. Subpackages like `@kylrix/cli` under `packages/` are standalone, infrequently changed utilities and must remain isolated (e.g. excluded from root `eslint.config.mjs` and root `tsconfig.json`) so root build/lint cycles never cross-contaminate or block core web app development.
- **Automatic CLI Version Bump on Changes (STRICT)**: Whenever any modifications, bug fixes, or features are made to `@kylrix/cli` under `packages/cli/`, the agent MUST automatically bump the patch version by a notch in both `packages/cli/package.json` and `packages/cli/src/updater/index.ts`, rebuild `dist/` with `pnpm --filter @kylrix/cli build`, verify tests pass, and commit/push without waiting for the user to remind or ask.
- **NPM Package Publishing Requires Human 2FA**: The agent must never attempt automated interactive `npm publish` or `pnpm publish`, as scoped publishing for `@kylrix/cli` requires interactive WebAuthn/browser 2FA authentication that only the human owner can complete. The agent's responsibility is solely to bump the version in `packages/cli/package.json` and `packages/cli/src/updater/index.ts`, rebuild dist with `tsup`, verify tests pass, and commit/push. The final publish command (`pnpm --filter @kylrix/cli publish --access public`) must be executed by the human user with an active `npm login` session.

### 📡 Real-Time Local Dev Console & Error Streaming (`/api/dev/logs`)
- **Live Runtime Diagnostics**: In development mode (`localhost:3005`), the Next.js server hooks `console.error`, `console.warn`, `unhandledRejection`, and uncaught client errors into an in-memory ring buffer.
- **Agent Log Inspection & SSE Streaming**:
  - `GET http://localhost:3005/api/dev/logs?limit=50&level=error`: Fetches recent errors and stack traces in JSON.
  - `GET http://localhost:3005/api/dev/logs?stream=true`: Streams live server and client errors via Server-Sent Events (SSE).
  - `DELETE http://localhost:3005/api/dev/logs`: Resets/clears the in-memory buffer before verifying a fix.
- **Autonomous Error Tailing**: Agents are encouraged to query this endpoint to inspect runtime exceptions, verify fixes in real-time, and diagnose server/client errors without asking the user for terminal logs.
- **Ecosystem Self-Hosting (Dogfooding)**: From henceforth, Kylrix itself is the platform and workspace environment used to organize, plan, track, and build this ecosystem. Agents must operate within a dedicated agentic workspace (`isAgentic: true`) to record task goals, ideas, and conversation sessions.
- **Agent Knowledge & Workspace Persistence**: As the agent works, occasionally save lessons, architectural decisions, and ideas to the Kylrix workspace via MCP (`create_idea`, `create_goal`, `create_vault_item`). Ensure all persisted items are properly tagged (standard tag: `'code'`). First call MCP `list_workspaces` and reuse the maintainer's existing Kylrix workspace — never create duplicates. If MCP is not configured or authenticated, politely ask the user to connect the Kylrix MCP server (`https://www.kylrix.space/mcp`); this keeps contributor progress and decision rationale traceable.
- **Kylrix MCP Mandate (STRICT)**: Agents are special dogfooding users of the product. All agent task planning, object CRUD, notes, goals, vault items, session continuity, and communication MUST go through the **Kylrix MCP tools directly (`mcp__kylrix__*`)** instead of running curl against the REST API or manually invoking CLI commands. MCP direct access exercises the authentic server paths while eliminating brittle HTTP scripting. Use `mcp_list` / `mcp_get` / `mcp_call` when the harness defers MCP tool schemas.
- **Account Sovereignty & User ID Invariant (STRICT)**: All objects created by agents, CLI, or MCP belong to the human user's account (`userId`). Agents are purely behavioral abstractions operating inside workspaces, NOT separate Appwrite user accounts. The API/MCP layer strictly inspects, overrides, and stamps the human user's `userId` on every entity row. Any client-supplied `userId` is strictly overwritten with the authenticated human account `userId` to mathematically prevent orphaned/ghost items.
- **Workspace Stamping & Join Linking Invariant (STRICT)**: When an entity (note, goal, form, event, credential, totp, agent_session) is created within a workspace or by a workspace-jailed actor, the API/MCP layer MUST:
  1. Stamp `isWorkspace: true` and `projectId: <workspaceId>` directly on the entity row.
  2. Create/ensure the `project_objects` join record under the human `userId` linking `(projectId, entityKind, entityId)`.
  This guarantees that `useWorkspaceFilteredItems` displays the item in the active workspace and prevents unintended fallback into the Virtual Personal Workspace.

### 🌐 Backend Modularity & Cloud Equivalence (STRICT)
- **Cloud is Just a Specialized Self-Host**: The public Cloud environment is architecturally just a specially configured self-hosted instance targeting remote database/API clusters. It is not proprietary or locked to internal infrastructure; any open-source fork or organization can host a full Cloud fork of this product.
- **Optional Backend Mode (`BACKEND=false` by default)**: When self-hosting or running standalone, the system supports operating without a bundled local backend (`BACKEND=false`). This actively skips all Appwrite self-host setup (MariaDB, Redis, schema bootstrapping) and launches only the Next.js application, utilizing client-side, local-first (LocalEngine/RxDB), WebRTC, and external API connectors. Setting `BACKEND=true` (or `BACKEND=appwrite`) enables the bundled Appwrite container stack. Modularity must always be prioritized so the frontend application can survive independently.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- kylrix:begin -->
## Kylrix — the human workspace you operate

Kylrix is a local-first workspace for notes/ideas, goals, events, forms, flows, chats/inbox, workspaces, tags, and vault items.
Agents use it to capture plans, track work, talk to the human, and read/write shared project context.
Everything you create belongs to the signed-in human account; inside a workspace it is also linked to that workspace through the `project_objects` join.

### Connect
- MCP — primary interface. Use the Kylrix MCP tools directly (`mcp__kylrix__*`; discover/invoke deferred tools with `mcp_list`, `mcp_get`, `mcp_call`). Authenticate via OAuth or a PAT bearer token in the harness; no token lives in committed config files.
- Direct endpoint (Streamable HTTP): https://www.kylrix.space/mcp (also https://www.kylrix.space/api/v1/mcp)
- Do not manually shell out to the Kylrix CLI for workspace reads or writes; CLI remains only a human-facing product interface.
- Official base URI: MCP and integrations target `https://www.kylrix.space`; never hardcode local hosts such as `localhost:3005`.
- Authenticate or rotate credentials: https://www.kylrix.space/settings?tab=developers
- Health check: MCP `whoami` and `list_workspaces`

### Getting started out of the box
1. Configure the Kylrix MCP server directly in the harness at `https://www.kylrix.space/mcp` (Streamable HTTP; OAuth or PAT bearer).
2. Restart/reload the IDE or agent so it loads the MCP tool surface.
3. Call MCP `list_workspaces`, then use the right workspace id (for this repository, `kylrix`) with workspace-scoped tools.
4. Use MCP tools directly for all reads/writes. Never manually invoke the CLI for object operations, and never run curl against the REST API.
5. Verify changes with MCP reads when needed; MCP writes apply directly on the server.

### Domains and tools
- ideas / notes: `list_ideas`, `get_idea`, `create_idea`, `update_idea`, `delete_idea`
- goals: `list_goals`, `create_goal`, `update_goal`; statuses: `todo | in_progress | done | blocked`
- events: `list_events`, `create_event`
- forms: `list_forms`; responses and live preview
- flows: `list_flows`; run and manage automations
- chats / inbox: `list_chats`, `send_chat_message`; the `general` channel is implicit
- workspaces: `list_workspaces`; pass `workspaceId` to workspace-scoped tools; collaborators and joins
- tags & trash: `list_tags`, `list_trash`
- vault: vault item metadata and CRUD; secrets stay encrypted
- platform: agents, scheduler, export/import, search, self-hosting

### Where to learn more
- Docs hub: https://www.kylrix.space/docs · api · mcp · agents · oauth2 · markdown. Repo docs/ and SELFHOST.md have the long form.
- Product and architecture context (vision, invariants, guardrails, design system, security, sync, workspaces, TanStack port, domain playbooks) lives in the Kylrix workspace `kylrix` as ideas in category `product-context`, tagged `code`, `product-context`, `agent-skill`, `kylrix-context`, plus domain tags such as `openbricks`, `security`, `sync`, `workspace`, `tanstack-port`. Find them with MCP `list_workspaces` then `list_ideas({ workspaceId })`; update the matching idea directly with MCP `update_idea`. Do not add product-context skills back to the repo.
- Installable product-usage skills (inside the repo's `.agents/skills/`, catalog `.agents/skills/SKILLS.md`): `kylrix-mcp`, `api`, `cli`, `oauth2`, `selfhost`.
- From another repository, the installed `kylrix-mcp` skill is enough for API usage.

### Rules
- Use MCP directly (`mcp__kylrix__*`). Never invent endpoints, IDs, or field names; list before you act.
- Never manually invoke the Kylrix CLI for workspace reads/writes; if MCP lacks a needed capability or is unauthenticated, tell the user instead of falling back to curl or CLI.
- Ask before destructive deletes, bulk updates, or making something public.
- MCP config files hold no secrets; keep local/private MCP configs out of version control.
<!-- kylrix:end -->
