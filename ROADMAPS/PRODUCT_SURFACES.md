# Product Surfaces

> Scope: notes, goals, events, forms, vault UI, workspaces, collaboration, social/chat, billing, account, marketing, mobile.
> Status: `[x]` shipped · `[ ]` open. Security mechanics live in `AUTH_IDENTITY.md` / `SECURITY_VAULT.md`; automation/agents in `AGENTIC_AI.md`.

## 1. Notes & knowledge base

- [x] **List + detail** — `/app` ideas list (`context/NotesContext.tsx`, `lib/notes/load-local-notes.ts`), detail at `/idea/[id]` with owner/editor/viewer/guest/public roles, tags, pins, trash, workspace filtering.
- [x] **Editor** — markdown + WYSIWYG (`components/editor/KylrixWYSIWYGEditor.tsx`, CodeMirror deps), note sidebar.
- [x] **Sharing/publishing** — `ShareNoteDrawer`, `lib/share/*`, public `/idea/[id]`, paywall `ShareLockButton`.
- [x] **Threads/comments/reactions** — unified `threads/thread_messages/thread_reactions`; legacy `Comments.tsx` only on public/published notes. Reaction detail drawer in chat.
- [ ] **P1 — Version history.** No revision table in `turso-schema.sql` and no history UI; “Restore” in the note sidebar only restores scroll position. Add append-only revisions (author, timestamp, diff/snapshot) with restore, quota, and retention.
- [ ] **P1 — File attachments are broken.** The editor/sidebar call `StorageService.uploadFile`, a stub that throws after bucket removal. Until a storage provider lands (`DATA_SYNC_STORAGE.md` §6), disable the attach affordance or use a local-only object URL with a clear “not synced” state.
- [ ] **P2 — Backlinks/graph.** Crosslink tags exist; a navigable backlink panel or graph is not implemented.
- [ ] **P2 — Offline conflict UI** when two devices edit the same note (depends on the conflict decision).

## 2. Goals & tasks

- [x] **Goals** — `/goals`, `/goal/[id]`, `TaskList`/`TaskDetails` with status, priority, due date, milestones/subtask progress, purge.
- [x] **Reminders** — deadline reminder scheduling via the scheduler (`lib/scheduler/reminders.ts`), deep links, Telegram/email notifications.
- [ ] **P1 — Recurring goals/habits** — no recurrence for tasks; events have an RRULE field. Decide if habits are in scope.
- [ ] **P2 — Bulk operations** (move status, assign workspace) from the list.

## 3. Events

- [x] **List + detail** — `/events`, card grid, `EventDetails` with guests, ICS export, visibility, stored recurrence rule.
- [ ] **P1 — Calendar view.** There is no month/week/day calendar; users cannot see time layout. This is the main missing event surface.
- [ ] **P1 — Recurrence materialization.** RRULE is stored but no expansion/instance editing is evident; verify and document.
- [ ] **P2 — External calendar sync** (CalDAV/Google) — not present.

## 4. Forms

- [x] **Builder + responses** — `/forms`, `/forms/[formId]` (schema/responses/preview tabs), public `/form/[id]` submission, ghost fields (`lib/forms/ghost-fields.ts`), response workflow drawer.
- [x] **Access control** — `assertFormSubmissionAccess` is the one place with explicit membership checks.
- [ ] **P1 — Form analytics/export** of responses (CSV) and per-question summaries.
- [ ] **P2 — Conditional logic/validation rules** beyond ghost fields.

## 5. Vault UI (credentials + TOTP)

- [x] **Credential management** — `/vault/(protected)` dialogs/details, folders, search/filter, secure Server Actions.
- [x] **TOTP** — `/vault/totp`, generation with `lib/totp-util.ts`, Sudo gating in the UI, encrypted seeds.
- [x] **MasterPass/passkey setup** — setup drawer, enclave, reset/change flows.
- [ ] **P0/P1 — Server-side authorization.** The UI gates are not the security boundary; Sudo and workspace membership must be enforced server-side (`SECURITY_VAULT.md` §3-4). Do not treat these checkboxes as proof of security.
- [ ] **P1 — Import from other managers** (1Password/Bitwarden CSV) — no importer exists.
- [ ] **P2 — Password health** (reused/weak/breached) — not implemented; would require breach-range lookups with privacy care.

## 6. Workspaces, teams & collaboration

- [x] **Workspaces** — `projects` table + `project_objects` joins, `/workspace/[id]`, `WorkspaceContext`, `/workspaces` redirects.
- [x] **Members & invites** — invite codes (`joinWorkspaceByInviteCodeSecure`), `ProjectInviteDrawer`, Teams settings tab.
- [x] **Universal collaborators** — `lib/services/resource-collaboration.ts`, `CollaboratorsButton`, viewer/editor/admin with pending-vs-accepted enforcement; applies to notes, goals, events, forms, vault, flows, workspaces.
- [x] **Workspace switching** — sidebar menu, `useWorkspaceFilteredItems`; personal workspace fully manageable.
- [ ] **P0 — Read authorization gap.** Listing workspace objects does not verify membership server-side (`DATA_SYNC_STORAGE.md` §3). Fix before promoting collaboration.
- [ ] **P1 — Roles/permissions matrix.** Document what each role can do per entity and test it; custom roles are not supported.
- [ ] **P2 — Workspace settings** (default visibility, deletion/transfer, audit view).

## 7. Social, chat & inbox

- [x] **Profiles** — `/u/[username]`, follow lists, user search, profile editor with client-side image compression (upload target currently broken).
- [x] **Chats/messages** — `ChatWindow`, DM/group/channel creation, voice notes, reactions.
- [x] **Inbox** — `HangoutsDrawer` tabs (all/direct/group/thread), `inbox_channels` schema, implicit `general` channel, workspace inbox `ws-<id>`, local chat cache, realtime fan-out.
- [ ] **P0/P1 — Realtime is unauthenticated and user-room-only.** Collaborators do not receive each other’s events; anyone can join a room ID (`DATA_SYNC_STORAGE.md` §4).
- [ ] **P2 — Voice/video calls.** No WebRTC implementation; `lib/webrtc/` is a misnamed RxDB folder and `call_signals` is unused. Either build calls or remove the claim/table.
- [ ] **P2 — Presence/typing** (privacy-gated) — not implemented.

## 8. Billing & subscriptions

- [x] **Plans & pricing** — FREE/PRO/TEAMS (`lib/config/pricing-plans.ts`), `/pricing`.
- [x] **Checkout** — BlockBee crypto + Bachs card (`lib/billing/providers/*`, `/billing/checkout`), webhooks with signature verification and atomic fulfillment.
- [x] **Coupons** — `/billing/coupon/[id]`, claim action, admin coupon UI (fixed duration sync).
- [x] **Entitlements** — central tier resolution (`lib/subscription/tier-resolution.ts`), feature gates, contributor grant windows, upgrade prompts.
- [x] **Gifting** — gift recipient lookup and `giftDetails` in checkout.
- [ ] **P0 — Self-service management is missing.** No cancel/downgrade path, no invoice/receipt model, no refunds (policy page only). Shipping paid tiers without cancellation is a customer-protection and chargeback risk. Add: cancel-at-period-end, immediate cancel with proration policy, invoice list/download, refund request flow (manual review is fine).
- [ ] **P1 — Dunning/failed-payment handling** for card renewals; crypto is push-only.
- [ ] **P1 — Tax/VAT fields** on invoices where required.
- [ ] **P2 — Usage meters** (storage/AI credits) displayed alongside plan limits.

## 9. Account, onboarding & settings

- [x] **Settings** — tabs: General, Security/2FA, Identities, Workspace, Teams, Agents, Developers, Billing, Admin.
- [x] **Account health** — masterpass/passkey/identity readiness drawers (`SetupContext`, `AccountHealthDrawers`).
- [ ] **P1 — Guided onboarding.** No product tour/first-run checklist beyond security setup; new users land in an empty app shell.
- [ ] **P1 — Account deletion/export.** Export exists; deletion should require Sudo, offer export, and purge keys/PATs/storage (see `SECURITY_VAULT.md` §8).
- [ ] **P2 — Notification preferences** UI (email/Telegram per event type) — partially in settings; verify coverage.

## 10. Marketing, docs & public pages

- [x] **Legal** — privacy, terms, refund policy pages.
- [x] **Pricing/sponsor** — `/pricing`, `/sponsor`.
- [ ] **P0/P1 — No public landing page.** Root `app/page.tsx` redirects to `/app`; there is no marketing home explaining the product. For a paid product this is a conversion and credibility gap. Build a static landing page with pricing, security posture (honest per `SECURITY_VAULT.md` §2), and sign-in CTA.
- [ ] **P1 — In-app docs.** `/docs` redirects to GitHub for five slugs. Render docs in-app or embed the OpenAPI/MCP references (`DEVELOPER_PLATFORM.md` §8).
- [ ] **P2 — Changelog/status page** and public roadmap link.

## 11. Mobile, PWA, accessibility

- [x] **Responsive shell** — bottom nav, safe-area CSS, drawers on mobile vs right sidebars on desktop (OpenBricks).
- [ ] **P1 — Installable PWA.** No manifest; `public/sw.js` is a session/MEK worker that clears caches, not an offline shell (`OPERATIONS_QUALITY.md` §7).
- [ ] **P2 — Accessibility pass** — aria attributes exist but no systematic audit, skip links or focus-return tests.
- [ ] **P3 — Native wrappers** — not in scope until PWA is solid.

## 12. Dead/legacy surfaces to remove or finish

- [x] **`/connect` retired** — redirects to `/app` (`proxy.ts`).
- [x] **P1 — Delete orphan shells** — removed `app/(app)/connect/chats/loading.tsx` and `connect/page.module.css`. `ConnectTopbar` stays global (still mounted by `GlobalShell`); the live `connect/discord`, `connect/telegram`, and `connect/hangouts/invite/[id]` subroutes remain.
- [ ] **P1 — Rename Appwrite aliases** — `context/appwrite-context.tsx`, `app/(app)/vault/appwrite-provider.tsx`, `lib/appwrite.ts`, root config.
- [ ] **P2 — `lib/workflow-engine.ts`** is legacy-shaped but still used for flow types; migrate before deleting.
- [ ] **P2 — Orphans** — `lib/connect/feed-settings.ts` (still read by `ConnectTopbar`/`ContextIntelligenceContext`), `components/social/` (single drawer), duplicated `app/(app)/app/(app)/...` route tree (verify it is intentional before touching).

## 13. Sequencing

1. **P0:** billing cancellation/receipts/refunds; workspace membership authorization; realtime auth; fix or hide attachments.
2. **P1:** landing page; note versions; event calendar; in-app docs; onboarding; delete dead shells.
3. **P2:** calls/presence, imports, password health, PWA/a11y, graph/backlinks.
