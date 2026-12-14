import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { at as eq, m as coupons, t as db } from "./client-BTpqLAng.js";
import { t as activatePaidSubscription } from "./fulfillment-D7Nqxb75.js";
// src/server/billing/pricing.ts
var MAX_PLAN_SCAN = 12;
function parseEnvInt(value, fallback) {
	const parsed = Number.parseInt(String(value ?? "").trim(), 10);
	return Number.isFinite(parsed) ? parsed : fallback;
}
var cachedPlans = null;
function readPlanCount() {
	const explicit = parseEnvInt(process.env.PRICING_PLAN_COUNT, 0);
	if (explicit > 0) return Math.min(explicit, MAX_PLAN_SCAN);
	let detected = 0;
	for (let i = 1; i <= MAX_PLAN_SCAN; i++) {
		if (!(process.env[`PRICING_PLAN_${i}_NAME`] ?? process.env[`PRICING_PLAN_${i}_PRICE_USD`] ?? process.env[`PRICING_PLAN_${i}_FEATURES`])) break;
		detected = i;
	}
	return detected;
}
function defaultPlans() {
	return [
		{
			index: 1,
			name: "Free",
			description: "Universal cloud sync and the full private vault.",
			priceUsd: 0,
			ledgerKey: "FREE"
		},
		{
			index: 2,
			name: "Pro",
			description: "20x API speed, in-app AI agents and unlimited agent keys.",
			priceUsd: 10,
			ledgerKey: "PRO"
		},
		{
			index: 3,
			name: "Teams",
			description: "Flat $50/mo for the whole team — unlimited seats.",
			priceUsd: 50,
			ledgerKey: "TEAMS"
		}
	];
}
function getPricingPlans() {
	if (cachedPlans) return cachedPlans;
	const count = readPlanCount();
	if (count === 0) {
		cachedPlans = defaultPlans();
		return cachedPlans;
	}
	const plans = [];
	for (let i = 1; i <= count; i++) plans.push({
		index: i,
		name: process.env[`PRICING_PLAN_${i}_NAME`]?.trim() || `Plan ${i}`,
		description: process.env[`PRICING_PLAN_${i}_DESCRIPTION`]?.trim() || "",
		priceUsd: parseEnvInt(process.env[`PRICING_PLAN_${i}_PRICE_USD`], 0),
		ledgerKey: (process.env[`PRICING_PLAN_${i}_LEDGER`]?.trim() || `PLAN${i}`).toUpperCase()
	});
	cachedPlans = plans;
	return plans;
}
function getPricingPlanByLedger(ledgerKey) {
	const key = String(ledgerKey || "").trim().toUpperCase();
	return getPricingPlans().find((plan) => plan.ledgerKey === key);
}
/**
* Accepts `PRO`, `PRO_MONTH`, `PRO_YEAR`, `TEAMS`, ... and resolves the
* priced ledger. Free and unknown ledgers return null — they cannot check out.
*/
function resolveCheckoutPlan(planId) {
	const raw = String(planId || "").trim().toUpperCase().replace(/_MONTH$/, "").replace(/_YEAR$/, "");
	if (!raw) return null;
	const plan = getPricingPlanByLedger(raw);
	if (!plan || plan.priceUsd <= 0) return null;
	return {
		planId,
		ledgerKey: plan.ledgerKey,
		priceUsd: plan.priceUsd
	};
}
/** Months implied by a plan id suffix when the caller omits an explicit count. */
function monthsFromPlanId(planId) {
	return String(planId || "").trim().toUpperCase().includes("_YEAR") ? 12 : 1;
}
function monthlyPrice(tier) {
	const plan = resolveCheckoutPlan(tier);
	return plan ? plan.priceUsd : 0;
}
var CARD_YEARLY_MONTHS_CHARGED = 10.5;
function calculateTotalSubscriptionPrice(tier, months, method = "CRYPTO") {
	const monthly = monthlyPrice(tier);
	if (months >= 12) {
		const years = Math.floor(months / 12);
		const remainingMonths = months % 12;
		const total = years * (method === "CARD" ? CARD_YEARLY_MONTHS_CHARGED : 10) * monthly + remainingMonths * monthly;
		return Math.round(total * 100) / 100;
	}
	return Math.round(monthly * Math.max(1, months) * 100) / 100;
}
// src/server/billing/coupons.ts
function parseMetadata(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
function nestedGift(metadata) {
	const gift = metadata.gift;
	return gift && typeof gift === "object" ? gift : {};
}
function positiveInt(value, fallback) {
	const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
	return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
async function validateCouponForUser(userId, couponId) {
	const id = couponId.trim();
	if (!id) return {
		ok: false,
		error: "No pass code specified."
	};
	const row = (await db.select().from(coupons).where(eq(coupons.id, id)).limit(1)).at(0);
	if (!row) return {
		ok: false,
		error: "Coupon not found"
	};
	const metadata = parseMetadata(row.metadata);
	const gift = nestedGift(metadata);
	const claimedBy = String(metadata.claimedBy ?? "").trim();
	const claimState = String(metadata.claimState ?? "").trim();
	const alreadyClaimed = claimedBy === userId && (claimState === "applied" || Boolean(metadata.appliedAt));
	const status = String(row.status ?? "active").toLowerCase();
	if ([
		"depleted",
		"revoked",
		"expired",
		"applied"
	].includes(status)) return {
		ok: false,
		error: "Coupon is no longer valid"
	};
	if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) return {
		ok: false,
		error: "Coupon is no longer valid"
	};
	const redemptionLimit = Number(row.redemptionLimit ?? 1);
	const redemptionCount = Number(row.redemptionCount ?? 0);
	if (redemptionCount >= redemptionLimit) return {
		ok: false,
		error: "Coupon redemption limit reached"
	};
	const targetUserId = row.targetUserId?.trim() || null;
	if (targetUserId && targetUserId !== userId) return {
		ok: false,
		error: "Coupon is reserved for another account"
	};
	const discountPercent = Number(row.discountPercent ?? row.discountPercentage);
	if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) return {
		ok: false,
		error: "Invalid coupon discount"
	};
	const planId = String(metadata.planId ?? gift.planId ?? "PRO_MONTH").trim().toUpperCase();
	return {
		ok: true,
		value: {
			row,
			metadata,
			alreadyClaimed,
			redemptionLimit,
			redemptionCount,
			offer: {
				couponId: id,
				discountPercent,
				planId,
				months: positiveInt(metadata.months ?? gift.months, 1),
				isLifetime: planId.includes("LIFETIME"),
				targetUserId
			}
		}
	};
}
async function recordCouponRedemption(params) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const count = params.redemptionCount + 1;
	await db.update(coupons).set({
		status: count >= params.redemptionLimit ? "depleted" : "active",
		redemptionCount: count,
		usedCount: count,
		metadata: JSON.stringify({
			...params.metadata,
			claimedBy: params.userId,
			appliedAt: now,
			subscriptionId: params.subscriptionId,
			claimState: "applied"
		}),
		updatedAt: now
	}).where(eq(coupons.id, params.couponId));
}
/**
* Called after a discounted checkout is fulfilled. Idempotent per
* subscription so a replayed webhook never burns a second redemption.
*/
async function consumeCouponForCheckout(params) {
	const row = (await db.select().from(coupons).where(eq(coupons.id, params.couponId)).limit(1)).at(0);
	if (!row) return;
	const metadata = parseMetadata(row.metadata);
	if (metadata.subscriptionId === params.subscriptionId) return;
	await recordCouponRedemption({
		couponId: params.couponId,
		userId: params.userId,
		subscriptionId: params.subscriptionId,
		redemptionCount: Number(row.redemptionCount ?? 0),
		redemptionLimit: Number(row.redemptionLimit ?? 1),
		metadata
	});
}
var inspectCoupon = createServerFn({ method: "POST" }).validator((input) => ({ couponId: typeof input === "object" && input !== null ? String(input.couponId ?? "") : "" })).handler(createSsrRpc("98b1394c8bd6382790437299f9b92ed2dc890871bc8af7ae35c8628b1bb299dc"));
async function claimCouponForUser(userId, couponId) {
	const validation = await validateCouponForUser(userId, couponId);
	if (!validation.ok) return validation;
	const { value } = validation;
	if (value.alreadyClaimed) return {
		...value.offer,
		ok: true,
		alreadyClaimed: true,
		requiresPayment: false,
		currentPeriodEnd: typeof value.metadata.currentPeriodEnd === "string" ? value.metadata.currentPeriodEnd : void 0
	};
	if (value.offer.discountPercent < 100) return {
		...value.offer,
		ok: true,
		alreadyClaimed: false,
		requiresPayment: true
	};
	const result = await activatePaidSubscription({
		paymentId: `coupon_claim_${value.offer.couponId}_${userId}_${Date.now()}`,
		payerUserId: userId,
		planId: value.offer.planId,
		months: value.offer.months,
		amountUsd: 0,
		provider: "manual",
		effectiveRatio: 1,
		lifetime: value.offer.isLifetime,
		metadata: {
			couponCode: value.offer.couponId,
			source: "coupon_claim"
		}
	});
	if (!result.ok) return {
		ok: false,
		error: "This pass could not be applied to your account."
	};
	await recordCouponRedemption({
		couponId: value.offer.couponId,
		userId,
		subscriptionId: result.subscriptionId,
		redemptionCount: value.redemptionCount,
		redemptionLimit: value.redemptionLimit,
		metadata: value.metadata
	});
	return {
		...value.offer,
		ok: true,
		alreadyClaimed: false,
		requiresPayment: false,
		subscriptionId: result.subscriptionId,
		currentPeriodEnd: result.currentPeriodEnd
	};
}
var claimCoupon = createServerFn({ method: "POST" }).validator((input) => ({ couponId: typeof input === "object" && input !== null ? String(input.couponId ?? "") : "" })).handler(createSsrRpc("b3c69448eed54f3b788183ac9695241a295ff043c77b62772eddf6c3059dbe6e"));
export { recordCouponRedemption as a, getPricingPlans as c, inspectCoupon as i, monthsFromPlanId as l, claimCouponForUser as n, validateCouponForUser as o, consumeCouponForCheckout as r, calculateTotalSubscriptionPrice as s, claimCoupon as t, resolveCheckoutPlan as u };
