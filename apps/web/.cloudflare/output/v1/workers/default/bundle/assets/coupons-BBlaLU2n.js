import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { at as eq, m as coupons, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { t as activatePaidSubscription } from "./fulfillment-D7Nqxb75.js";
// src/server/billing/coupons.ts?tss-serverfn-split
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
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var inspectCoupon_createServerFn_handler = createServerRpc({
	id: "98b1394c8bd6382790437299f9b92ed2dc890871bc8af7ae35c8628b1bb299dc",
	name: "inspectCoupon",
	filename: "src/server/billing/coupons.ts"
}, (opts) => inspectCoupon.__executeServer(opts));
var inspectCoupon = createServerFn({ method: "POST" }).validator((input) => ({ couponId: typeof input === "object" && input !== null ? String(input.couponId ?? "") : "" })).handler(inspectCoupon_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return {
		ok: false,
		error: "Authentication required"
	};
	const validation = await validateCouponForUser(userId, data.couponId);
	if (!validation.ok) return validation;
	const { value } = validation;
	return {
		...value.offer,
		ok: true,
		alreadyClaimed: value.alreadyClaimed,
		requiresPayment: value.offer.discountPercent < 100
	};
});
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
var claimCoupon_createServerFn_handler = createServerRpc({
	id: "b3c69448eed54f3b788183ac9695241a295ff043c77b62772eddf6c3059dbe6e",
	name: "claimCoupon",
	filename: "src/server/billing/coupons.ts"
}, (opts) => claimCoupon.__executeServer(opts));
var claimCoupon = createServerFn({ method: "POST" }).validator((input) => ({ couponId: typeof input === "object" && input !== null ? String(input.couponId ?? "") : "" })).handler(claimCoupon_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return {
		ok: false,
		error: "Authentication required"
	};
	return claimCouponForUser(userId, data.couponId);
});
export { claimCoupon_createServerFn_handler, inspectCoupon_createServerFn_handler };
