---
name: billing
description: BlockBee Pro/Teams crypto checkout, subscription ledgers, discount coupons, and $KYLRIX token minting ledger.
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
- **No premature FREE**: surfaces that display the plan (`ConnectTopbar` profile card, `UnifiedProfileView`, `ProfileSidebar`, `TeamsTab`, `BillingDrawer`) must use `useSubscription().isLoading` and render a neutral "Resolving…" placeholder instead of "FREE PLAN" while entitlement resolves.
- **Contributor activity panel**: `getContributorOverviewAction()` (`lib/actions/contributor-overview.ts`, 5-min cache) resolves the linked GitHub account, returns the latest merged PR (fallback: latest commit) plus grace expiry (`subscription.metadata.expiresAt` or `contributorLastCheckedAt + 30d`). Wording stays gentle ("Refreshes in Nd"), never "you have until…".
