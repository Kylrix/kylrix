---
name: guardrails
description: Core architectural guardrails, routing policies, shipping velocity, and code hygiene for Kylrix. Read before making architecture, route, or app modifications.
---

# Kylrix Guardrails & System Directives

## 1. Architectural Mandates
- **Single Database**: All tables exist in \`passwordManagerDb\`. Never introduce other database IDs.
- **Terminology Mandate**: Use **"Table"** (never Collection) and **"Row"** (never Document) in all code, comments, logs, and internal documentation.
- **Canonical App Directory**: All work happens in \`kylrix/\`. Root folders outside \`kylrix/\` are reference or tooling.
- **Package Manager**: Strictly use \`pnpm\`. Never use npm or yarn.
- **No Direct Appwrite Admin API Usage**: Do not invoke raw Appwrite admin endpoints or bypass the product API layer. Use the official Appwrite CLI for schema inspection/migrations, and the Kylrix HTTP API (\`/api/v1\`) for all resource operations.
- **No New In-App HTTP APIs**: Do not create new \`app/api/*\` endpoints for product UI flows. Use Server Actions or internal service methods. Exception: public developer API surface \`app/api/v1/*\`.
- **Data Access Pattern**: New domain code uses \`@/lib/data\` (\`systemTables\`, \`q.*\`) rather than direct SDK instantiation in services.

## 2. Routing & Navigation Policy
- **Workflow Engine**: Located at \`/flows\` (never \`/flow\`).
- **Workspaces**: Main UI is \`/app\` with sharing at \`/workspace/[id]\`. Never use \`/workspaces\` routes.
- **Same-Tab Navigation**: All intra-app routing uses standard Next.js \`<Link>\` or \`router.push\` within the same tab. Avoid unexpected window/tab popping.
- **Canonical Domain**: Enforce \`https://www.kylrix.space\` for outbound share links, emails, and OAuth redirects.

## 3. Shipping & Development Discipline
- **Surgical Execution**: Prioritize direct, high-precision code modifications. Skip build/lint/test cycles unless explicitly instructed.
- **Run Nothing Means Nothing**: Build, lint, type-check, test, and dev-server commands are strictly opt-in. When the user says to run nothing, make the requested edits and stop — do not invoke any verification commands for that request.
- **Zero Speculation**: When fixing a specific error, fix only that error and stop. Do not refactor adjacent files without prompt request.
- **Strict Scope Enforcement**: Do not edit files outside the user request.
- **Dead Code Cleanup**: Use Knip for locating unused exports/files. Do not leave stray files or commented blocks.

## 4. Product Vocabulary (frontend rebrand, backend legacy — do not confuse)
- **User-facing names**: Ideas (never notes), Forms, Goals (never tasks), Events, Secrets + auth codes (never passwords/TOTP), Workspaces (never projects), Inbox (full name "agent inbox", but it is for everyone — never "chat"/"messages" in UI), Flows (`/flows`).
- **Backend keeps legacy names on purpose**: tables/columns/event ids still say `notes`, `projects`, `tasks`, `passwords`, `totp`, `calls`, `messages`. Keep those ids in code; translate only user-visible UI, emails, and Telegram text. Do not rename tables for terminology alone.
- **Calls are gone from the frontend**: do not add call UI or call notifications; Inbox replaces them.
- **Kylrix ledger/wallet stays** (in-app credits, referral tokens, future systems): keep token-transfer notifications; do not scrap the ledger.
- **Encrypted vs open inbox**: encrypted inbox content must never appear in email/Telegram previews (we hold no keys) — say "Encrypted" and link to the app; unencrypted inbox may include a preview.

## 5. Read Amplification (server actions)
- Every server action invocation is its own POST (`POST /<current route>` in dev logs); React `cache()` only dedupes inside one request. Several components mounting the same safe read will re-query the DB N times.
- Use `createReadCache()` from `lib/server/read-cache.ts` for hot reads: short TTL for data that changes rarely (`getUserSettingsTurso` 15s, keychain/pins/profile/logs 20–60s) and `ttlMs = 0` for single-flight only (keeps existing `resourceCache`/React-cache semantics, e.g. `listGoalsTurso`, `listEventsTurso`).
- Always invalidate the matching prefix from the write path (`upsertKeychainTurso`, `upsertUserSettingsTurso`, `pin/unpinResourceSecure`, `updateProfileSecure`). Never cache mutation results or auth-critical reads (passkey verification, sudo, secrets decryption).
- `LocalEngine` is imported dynamically on the client; HMR can return a partial namespace. Always guard `typeof LocalEngine.cacheSet === 'function'` and catch the import promise (`lib/identity-cache.ts`).
