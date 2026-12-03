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
