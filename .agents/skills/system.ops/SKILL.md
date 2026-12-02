---
name: system.ops
description: System operations, dependency injection registry, Server SDK actions, query mappers, dead code cleanup, build troubleshooting, and relay sync.
---

# System Operations & Engineering Architecture

## 1. Hexagonal Dependency Injection Registry
- Dynamic DI registry with port/adapter decoupling for database, storage, and authentication services.
- Allows seamless switching between local, mock, and production backends during testing.

## 2. Server SDK Actions vs Admin SDK
- Server Actions encapsulate privileged business logic and TablesDB mutations safely.
- Query expressions map cleanly to underlying database drivers.

## 3. Build Troubleshooting & Code Hygiene
- Surgical fixes for Next.js App Router and TypeScript build issues.
- Knip-driven dead code elimination to keep repository footprint minimal.
- Chat relay sync and join request gating for community features.

## 4. Client Component Data Access Rule
- Any module imported by a `'use client'` component must never execute `db` queries in the browser. `lib/db` builds a libSQL client from `process.env.TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`, which are unavailable client-side, so every query fails.
- Wrap CRUD in a `'use server'` action (e.g. `lib/actions/secure-ops/*`, `lib/actions/turso-ops.ts`, `lib/actions/client-ops.ts` wrappers) and branch in shared services with `if (typeof window !== 'undefined')`.
- Server modules are safe to import lazily (`await import('@/lib/actions/...')`) from client code; top-level `lib/db` imports are not.
- Example fixed this way: `lib/services/forms.ts` submission CRUD (`submitForm`/`listSubmissions`/`updateSubmission`/`deleteSubmission`) now routes through `submitPublicFormData`, `listFormSubmissions`, `updateFormSubmission`, `deleteFormSubmission`.
- Audit suspects: `lib/services/{users,social,threads,chat,agentic,agent-identity,wallets,pats,workflows}.ts` still import `db` directly; check every call site in `components/` and `app/` before relying on them client-side.

## 5. Known No-Op Shim Traps (As Of Fix Pass)
- `lib/data` exports legacy Appwrite-style shims: `tablesDB.createRow/updateRow/deleteRow/listRows`, `storage.*`, `users.get`, and `account.get()` originally returned empty/null on both client and server. Never call these for real CRUD.
- `account.get()` is now real: it fetches `/api/auth/get-session`, seeds `kylrix_user_snapshot`, and `AuthContext.refreshUser` keeps the snapshot in sync. Use `getCurrentUserSnapshot()` for synchronous identity.
- `getSettings/updateSettings/createSettings` now persist via `user_settings.preferences` under a `webSettings` key (shared with user prefs without clobbering).
- `listActivityLogs` now delegates to `listAccountLogsSecure`.
- `getAllTags` delegates to `listTagsSecure` in the browser.
- Services converted to `typeof window` branching + secure actions: forms, chat, threads, users, social, agentic, agent-identity, wallets, workspace hydration.
- Still-stubbed low-priority actions: `getProfilePicturePreviewSecure`, `getGlobalProfileStatusSecure`, `getSweptConfigSecure`, `attachObjectSecure`, `detachObjectByRelationSecure`, `getObjectsByParentSecure`.
