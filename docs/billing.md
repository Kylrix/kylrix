# Billing, Subscriptions & Entitlements Architecture

This document describes the billing architecture, normalized payment lifecycle over HTTP/MCP, provider adapters (BlockBee crypto, Bachs/Kelviq card, and stub), signed webhook authority, coupons, fulfillment, and entitlement resolution.

---

## 💳 Normalized payment lifecycle

Kylrix wraps payment providers in a platform-owned state machine (`apps/web/src/server/billing/payment-state.ts`) so humans and agents can start, follow, recover, and complete upgrades without losing track of provider flows.

**Statuses:** `awaiting_payment → confirming → completed | underpaid | expired | failed | cancelled`

Every payment intent returned by the API/MCP includes:

- `status`, `paymentId`, `ledgerId`, `plan`, `planId`, `months`, `seats`, `amountUsd`, `amountRemainingUsd`, `paidAmountUsd`, `currency`
- `provider`, `providerAdapterId`, `method` (`CRYPTO` or `CARD`)
- `hostedUrl` / `url` and human/agent `instructions`
- `nextAction`: `{ code, message, url, instructions, pollAfterMs, statusUrl, refreshUrl, cancelUrl, resumeUrl }`
- `expiresAt`, `pollAfterMs`, `providerState`, lifecycle timestamps, and resume linkage (`resumedByPaymentId`, `resumedFromPaymentId`)

Polling guidance is built in: 5s while `awaiting_payment`, 3s while `confirming`, and 0 for terminal states.

### HTTP endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/billing/status` | Subscription tier, limits, coupon state, and normalized payment summaries |
| POST | `/api/v1/billing/checkout` | Start a Pro/Teams card or crypto checkout; returns full normalized payment intent and next action |
| GET | `/api/v1/billing/payments` | List recent payments (`status`, `limit` filters) |
| GET | `/api/v1/billing/payments/:id` | Get one payment with lifecycle fields and guidance |
| POST | `/api/v1/billing/payments/:id/refresh` | Ask the provider for out-of-band status; never fulfills by itself |
| POST | `/api/v1/billing/payments/:id/cancel` | Cancel locally (metadata only); signed webhooks remain authoritative |
| POST | `/api/v1/billing/payments/:id/resume` | Reopen awaiting/confirming checkout, or start a fresh checkout for expired/cancelled/failed/underpaid |
| GET | `/api/v1/billing/coins` | Supported crypto coins |
| POST | `/api/v1/billing/claim` | Apply a coupon/gift pass |

Signed provider webhooks arrive under `/api/v1/billing/webhook/*`.

### MCP tools

- `get_billing_status`, `create_billing_checkout`, `claim_billing_coupon`
- `list_billing_payments`, `get_billing_payment`, `refresh_billing_payment`, `cancel_billing_payment`, `resume_billing_payment`

### Authority and idempotency

- **Signed provider webhooks are authoritative** and idempotent. There is no client “mark paid” endpoint or tool.
- The ledger SQL `status` stays permissive (`pending`) until completion/processing lock so a late paid webhook can still acquire the IPN lock even if the local lifecycle was cancelled or expired. Normalized status lives in encrypted metadata JSON and completion is immutable to non-completed patches.
- `refresh` may report provider-paid as `confirming`, but only the signed webhook completes fulfillment. Completion merges normalized metadata (preserving hosted URLs and checkout fields) instead of replacing it.
- `cancel` updates local lifecycle metadata only; a late completed signed webhook overrides cancellation and fulfills.
- `resume` reopens awaiting/confirming payments with the existing checkout; for expired, cancelled, failed, or underpaid payments it reconstructs the stored plan/method/months/seats/coupon and starts a fresh checkout.
- Coupon redemption remains atomic and preserved; fully discounted passes activate immediately via `/billing/claim` or `claim_billing_coupon`.
- Paid checkout requires a verified real email (not the unverified placeholder address).

### Providers

- **BlockBee** (`apps/web/src/server/billing/blockbee*.ts`, `providers/blockbee.ts`): crypto hosted checkout; HMAC-signed webhook verification; checkout-state lookup for refresh.
- **Bachs** (`apps/web/src/server/billing/bachs.ts`): card hosted checkout and checkout-state lookup.
- **Kelviq** (`apps/web/src/server/billing/kelviq.ts`): card adapter with limited transaction verification.
- **Stub** (`apps/web/src/server/billing/stub.ts`): local/test provider.

Fulfillment (`fulfillment.ts`), pending checkout lookup (`pending.ts`), and checkout orchestration (`checkout-actions.ts`) share the normalized state helpers so every path returns consistent lifecycle fields.

---

## 🎖️ Subscription tiers & pricing

Canonical pricing lives in `apps/web/src/components/landing/PricingSection.tsx` and `apps/web/src/server/billing/pricing-math.ts`:

- **Pro:** `$12/mo` or `$126/yr` (yearly bills 10.5 months).
- **Teams:** `$60/mo` base for 5 seats total including the owner, `+$10/mo` per extra seat up to 100; `$630/yr` base and `$105/yr` per extra seat.

Tier resolution (`getUserSubscriptionTier` / `getVerifiedProEntitlementForUser`):

| Tier | Description | Pro Perks? |
|---|---|---|
| `FREE` | Standard free tier | No |
| `CONTRIBUTOR` | Merged open-source PR within 30 days | Yes |
| `PRO` | Individual paid subscription | Yes |
| `TEAMS` | Team subscription with paid seats | Yes |
| `ORG` | Organization | Yes |
| `LIFETIME` | Lifetime access | Yes |

Contributor grants are stored on subscription metadata and self-heal from linked GitHub accounts at most once per day.

---

## 🏷️ Coupons

Coupon resolution and redemption operate on Turso SQLite as the primary datasource (`coupons.server.ts`, `checkout-actions.ts`, `claimCouponForUser`):

1. Admin-minted coupons are queried from Turso.
2. Redemption checks `redemptionCount < redemptionLimit` and expiration.
3. Claim atomically increments `redemptionCount` so redemption state stays consistent across sessions.
4. Fully discounted passes may activate immediately; other discounts apply when starting checkout.

---

## 🔐 Entitlement policy

- Entitlements are defined canonically in `apps/web/src/server/billing/entitlements.ts` and rate limits in `apps/web/src/server/rate-limits.ts`.
- Free: 3 workspaces, 2 people/workspace, 1 active agent key, 30 req/min, 500/day. Pro: 600/min, 50k/day, unlimited workspaces/agent keys/share links, 3 people/workspace. Teams: 3,000/min, 500k/day, paid seats. Contributor mirrors Pro while a merged PR is within 30 days.
- Subscription mutations invalidate `invalidateEntitlementCache(userId)` so UI and API see new entitlements without reload.
- UI surfaces use `billingTierLabel` / `billingTierHasPaidAccess` rather than hardcoding tier lists.
