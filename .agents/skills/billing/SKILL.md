---
name: billing
description: BlockBee crypto checkout, Kelviq card subscriptions for Pro/Teams, subscription ledgers, discount coupons, and $KYLRIX token minting ledger.
---

# Billing, Subscriptions & Token Ledger

## 1. BlockBee Hosted Checkout
- Crypto-native billing via BlockBee for Pro and Teams tiers (no invasive corporate merchant processors).
- Server Actions handle checkout sessions, webhook IPN fulfillment, and subscription ledger renewals.

## 2. $KYLRIX Token Ledger
- Append-only internal ledger tracking micro-denomination token distributions, activity rewards, and minting rules.

## 3. Coupon Redemption & DateTime Storage Quirk (Do Not Regress)
- `subscriptions.current_period_end` is stored as an ISO-8601 **TEXT** value (Appwrite-style datetime), not epoch seconds. The Drizzle column must stay `text('current_period_end')` (see `lib/db/schema.ts` and `turso-schema.sql`).
- Do not declare it `integer(..., { mode: 'timestamp' })`: the Appwrite-compat adapter (`TursoDatabaseAdapter.createRow`) passes ISO strings straight from billing/coupon code, and Drizzle's timestamp mapper calls `value.getTime()` → `TypeError: a.getTime is not a function`, which surfaces to users as "Pass unavailable" on `/billing/coupon/[id]`.
- Legacy subscription rows already contain ISO text; timestamp-mode mapping also turns them into `Invalid Date`, silently breaking Pro entitlement checks. Keep reads/writes as strings and parse with `new Date(...)` at the edges.

## 4. Plan Resolution Single Source of Truth
- **Canonical tier module** is `lib/subscription/tier-resolution.ts`. Use `billingTierLabel()`, `billingTierHasPaidAccess()`, and `resolveBillingTierFromSubscriptionRow()`. Never re-derive tier lists or labels in UI/actions.
- **Canonical server resolver** is `getVerifiedProEntitlementForUser()` in `lib/services/internal/subscription-entitlement.ts`. Order: `user.is_contributor` → subscription rows → GitHub contributor self-heal (max once per day) → signed prefs. `verifyProEntitlementAction` must trust it and not add ad-hoc tier overrides.
- **Contributor grants** are written as `tier: 'pro'` with `metadata.contributorGrant: true`, so subscription-row resolution must map that metadata back to `CONTRIBUTOR`. Do not surface it as PRO or FREE.
- **Grant expiry lives in two places**: paid rows use `current_period_end`; contributor grants use `metadata.expiresAt`. `resolveSubscriptionRowExpiry()` takes the later value, and every contributor grant write must also set `current_period_end` to the 30-day window. An expired `current_period_end` must never hide a future `metadata.expiresAt`.
- **Every subscription writer must persist `current_period_start` / `current_period_end`** (BlockBee IPN, Bachs webhook, coupon claim, admin grant). Rows with a missing period end are treated as non-expiring, so silently omitting it grants unrecoverable access rather than FREE.
- **Every `applyProSubscriptionWindowToPrefs` call must pass the target `userId`**, otherwise `subscriptionSig` is omitted and the signed-prefs fallback can never verify.
- **`BillingStatusRecord.isPro` is an alias of `active`**; the CLI prints it. Never remove it without updating `packages/cli/src/commands/billing.ts`.
- **Hydrate contract**: `BillingCacheService.hydrate()` must return `[balance, wallets, entitlement]` in that order. `SubscriptionContext` destructures all three; a 1-element array throws and leaves the billing drawer stuck on FREE (a real regression that shipped once).
- **Per-user caches**: entitlement memory cache and in-flight request must be keyed by `userId`, otherwise switching accounts briefly reuses the previous account's tier.
- **No premature FREE**: surfaces that display the plan (`ConnectTopbar` profile card, `UnifiedProfileView`, `ProfileSidebar`, `AuditLogsTab`, `BillingDrawer`) must use `useSubscription().isLoading` and render a neutral "Resolving…" placeholder instead of "FREE PLAN" while entitlement resolves.
- **Contributor activity panel**: `getContributorOverviewAction()` (`lib/actions/contributor-overview.ts`, 5-min cache) resolves the linked GitHub account, returns the latest merged PR (fallback: latest commit) plus grace expiry (`subscription.metadata.expiresAt` or `contributorLastCheckedAt + 30d`). Wording stays gentle ("Refreshes in Nd"), never "you have until…".

## 5. Metered AI vs Plan Gates (v0.48)
- Ecosystem AI/agentic is available on every plan and metered by `compute_balances`: paid (ledger/staff) seeds `tier='pro'` with 100,000 tokens; free seeds `tier='free'` with 10,000. BYOK calls bypass metering and the plan check entirely.
- Do NOT reintroduce a hard `AI_REQUIRES_PRO` block in `lib/actions/ai.ts` / `lib/actions/agentic.ts` or a client gate in `lib/agentic/access.ts`.
- **Plan surface (2026-12-12)**: workspaces (personal & agentic) and collaboration are unlimited on every tier — do not restore the FREE gate in `createProjectSecure`/`createWorkspace`, collaborator seat caps (`maxExternalCollaboratorsForTier`), or `maxCollaboratorsPerResource`. Differentiators are request volume (`PLAN_LIMITS` in `lib/entitlements/limits.ts`) and online in-app AI agent access; pricing copy in `lib/config/pricing-plans*.ts` must not advertise workspace/collaborator limits.
- Unmetered direct-LLM surfaces (`executeSidekickAction`'s `generateLLMCompletion`) stay Pro-gated; only metered paths are open to free accounts.

## 6. Kelviq Card Subscriptions (Pro/Teams)
- Provider: `@kelviq/node-sdk`, server client in `lib/billing/kelviq/client.ts` (`KELVIQ_SERVER_API_KEY` + `environmentFromEnv(KELVIQ_ENV)`). `KELVIQ_CLIENT_API_KEY` is public checkout config only.
- Adapter: `lib/billing/providers/kelviq.ts` (method `CARD`). Registry prefers Kelviq over Bachs whenever `KELVIQ_SERVER_API_KEY` is set. Bachs remains a fallback.
- Plan mapping (`lib/billing/kelviq/plans.ts`): app `PRO_MONTH|PRO_YEAR|TEAMS_MONTH|TEAMS_YEAR` → Kelviq `pro|teams` + `MONTHLY|YEARLY`. Kelviq has no 2–11 month periods; card checkouts clamp to 1 or 12 months. Crypto keeps arbitrary prepaid months.
- `customerId` is always the signed-in user id read server-side. Never accept it from a request body. Gift fulfilment keeps the payer on the checkout but writes the subscription row to `metadata.giftRecipientId`.
- Webhook route is `app/api/webhooks/kelviq/route.ts` (the path configured in `KELVIQ_WEBHOOK_URL`). It must read `await request.text()` raw, call `validateEvent(rawBody, headers, KELVIQ_WEBHOOK_SECRET)`, return **403** on `WebhookVerificationError`, and dedupe by event id in `billing_webhook_logs` (provider `kelviq`).
- Fulfilment: `checkout.completed` writes/extends the `subscriptions` row, syncs prefs/profiles, invalidates the entitlement cache, marks the pending `billing_transactions` row completed, and notifies. `subscription.created/updated/plan_changed` sync status/period; `subscription.cancelled` expires at `end_date`. `invoice.payment_failed` only logs — keep access while Kelviq retries.
- Periods come from Kelviq `billing_period_start_time` / `billing_period_end_time` (snake_case in webhooks, camelCase in SDK models). Both aliases are read; a missing end date must never create a non-expiring row.
- Customer portal: `GET /api/kelviq/portal` → `portal.createSession({customerId})`, redirect to `${customerPortalUrl}?token=...`. A 400 means the customer record has no email: create it once with `customers.create` and retry.
- Sponsorships stay crypto-only. `SponsorPanel` renders the Card tile disabled with "Crypto is the only supported method for sponsors", and `createSponsorshipCheckoutAction` rejects `CARD` server-side even if a client sends it.
- Entitlement helper `kelviqHasFeature(customerId, featureId)` fails closed. Published `pro`/`teams` plans declare no feature flags today, so it returns false until features are added in Kelviq.

## 7. Free/Pro/Teams Limits, Flat Teams Pricing & Audit Logs (2026-12-12)
- `PLAN_LIMITS` (single source): FREE **30/min, 500/day**, PRO 600/min, 50k/day, TEAMS 3,000/min, 500k/day. Any copy quoting 5/min or 50/day is stale.
- **Teams is flat $50/month for the whole team — never per-seat.** Say "unlimited seats & collaborators" explicitly in pricing copy (`lib/config/pricing-plans*.ts`, `app/pricing/page.tsx`, `LandingPage`, `BillingDrawer`). `subscriptions.seats` still exists but is not a pricing lever.
- 429 bodies now carry `limit`, `window`, `remaining`, `scope`, `reset_at`, `reset_at_iso`, `retry_after_sec`, `upgrade_url`, and a plain-language `hint`. Keep them — a 429 must read as a quota, not a bug.
- `GET /api/v1/me` quotas include `api: { tier, perMinute, perDay, remainingMinute, remainingDay, reset*Epoch, warning }`; `warning` flips to `near_minute_limit`/`near_day_limit` at ≤20%.
- Team audit trail: `team_audit_logs` (DDL in `turso-schema.sql`, runtime `ensureTeamAuditSchema()` in `lib/services/internal/team-audit.ts`). Readers: admins (all) or active TEAMS/ORG/LIFETIME users (own workspaces + own account events) via `listTeamAuditEvents`. UI: `components/admin/AuditLogPanel.tsx` in Settings→Admin→Audit Log and Settings→Teams.
- Recorded actions today: `workspace.created|deleted`, `collaborator.invited|removed|joined|declined`, `pat.created|revoked`, `masterpass.rotated`, `rate_limit.hit`. Recording is best-effort and strips secret-shaped keys/metadata.
- Abuse rails (not plan quotas): per-IP `/api/v1` shield 1,000/min, workspace creation 200/day (`KYLRIX_WORKSPACE_CREATE_DAILY_CAP`), PAT creation 100/day (`KYLRIX_PAT_CREATE_DAILY_CAP`). Fail open if the counting query errors.
- **Usage meter (Settings → Developers)**: `getMyApiUsageAction()` (`lib/actions/api-usage.ts`) is a read-only snapshot of the caller's `api_user_rate_state` row — it must never increment counters. Stale `minuteKey`/`hourKey` values mean "0 used", reset epochs use the same UTC minute/day math as `rollAndBump`. Meter bars turn amber at ≥80% and the countdown ticks client-side.
- **Caps are enforced in SQL, not the adapter**: `bumpCounter` runs a conditional `UPDATE ... SET col = col + 1 WHERE col < max`. `TursoDatabaseAdapter.incrementRowColumn` ignores its `max` argument, so relying on it silently allowed unlimited daily requests. Keep the conditional update; it is also race-safe across serverless instances. Never re-add `incrementRowColumn` for quota counters.
- `plan.changed` is recorded (best-effort) from Kelviq `checkout.completed` fulfilment, after the subscription row and signed prefs are written.
