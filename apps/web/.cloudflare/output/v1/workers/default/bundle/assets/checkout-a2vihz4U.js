import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { c as billingTransactions, t as db } from "./client-BTpqLAng.js";
import { c as PaymentMethod, i as resolveAdapterForMethod, n as resolveBillingSuccessUrl, r as listEnabledPaymentMethods, t as resolveBillingNotifyUrl } from "./urls-3tFolPWd.js";
import { i as registerPendingCheckout } from "./pending-DCgsXIJS.js";
import { a as recordCouponRedemption, c as getPricingPlans, l as monthsFromPlanId, o as validateCouponForUser, s as calculateTotalSubscriptionPrice, u as resolveCheckoutPlan } from "./coupons-B2wHE9Jh.js";
import { t as activatePaidSubscription } from "./fulfillment-D7Nqxb75.js";
// src/server/billing/checkout.ts?tss-serverfn-split
function billingCommerceEnabled() {
	const selfHosted = (process.env.SELFHOSTED ?? process.env.SELFHOST_MODE ?? "").trim();
	if ([
		"true",
		"1",
		"yes",
		"on"
	].includes(selfHosted.toLowerCase())) return false;
	const explicit = process.env.BILLING_COMMERCE_ENABLED ?? process.env.PRICING_TIERS_ENABLED;
	if (explicit === void 0 || explicit.trim() === "") return true;
	return [
		"true",
		"1",
		"yes",
		"on"
	].includes(explicit.trim().toLowerCase());
}
var getBillingOptions_createServerFn_handler = createServerRpc({
	id: "f625bb0a40151705f96f70b2a5ae1f585fcae7299c7f1bb40b9adc6ecce60b7c",
	name: "getBillingOptions",
	filename: "src/server/billing/checkout.ts"
}, (opts) => getBillingOptions.__executeServer(opts));
var getBillingOptions = createServerFn({ method: "GET" }).handler(getBillingOptions_createServerFn_handler, async () => {
	if (!billingCommerceEnabled()) return {
		enabled: false,
		methods: [],
		plans: []
	};
	return {
		enabled: true,
		methods: listEnabledPaymentMethods(),
		plans: getPricingPlans().map((plan) => ({
			ledgerKey: plan.ledgerKey,
			name: plan.name,
			priceUsd: plan.priceUsd,
			description: plan.description
		}))
	};
});
function readStringField(input, key) {
	const value = input[key];
	if (typeof value === "string" && value.trim()) return value.trim();
	return null;
}
function readNumberField(input, key) {
	const value = input[key];
	const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
	return Number.isFinite(parsed) ? parsed : null;
}
function validateStartCheckoutInput(input) {
	const record = typeof input === "object" && input !== null ? input : {};
	return {
		planId: readStringField(record, "planId") ?? "",
		method: (readStringField(record, "method") ?? "").toUpperCase(),
		months: readNumberField(record, "months"),
		countryCode: (readStringField(record, "countryCode") ?? "US").toUpperCase(),
		couponId: readStringField(record, "couponId"),
		giftRecipientId: readStringField(record, "giftRecipientId"),
		giftRecipientName: readStringField(record, "giftRecipientName"),
		giftMessage: readStringField(record, "giftMessage")
	};
}
async function startCheckoutForUser(user, data) {
	let coupon = null;
	if (data.couponId) {
		const validation = await validateCouponForUser(user.id, data.couponId);
		if (!validation.ok) return {
			ok: false,
			error: validation.error
		};
		coupon = validation.value;
		if (coupon.alreadyClaimed) {
			const applied = new URL(resolveBillingSuccessUrl());
			applied.searchParams.set("order_id", user.id);
			return {
				ok: true,
				url: applied.toString(),
				id: coupon.offer.couponId
			};
		}
	}
	const plan = resolveCheckoutPlan(coupon ? coupon.offer.planId : data.planId);
	if (!plan) return {
		ok: false,
		error: "That plan is not available for checkout."
	};
	const method = data.method === "CARD" ? PaymentMethod.CARD : data.method === "CRYPTO" ? PaymentMethod.CRYPTO : null;
	if (!method) return {
		ok: false,
		error: "Choose a payment method."
	};
	const adapter = resolveAdapterForMethod(method);
	if (!adapter) return {
		ok: false,
		error: `${method === PaymentMethod.CARD ? "Card" : "Crypto"} payments aren't available right now.`
	};
	const requestedMonths = coupon ? Math.min(coupon.offer.months, 36) : data.months && data.months > 0 ? Math.min(data.months, 36) : monthsFromPlanId(plan.planId);
	const months = method === PaymentMethod.CARD ? requestedMonths >= 12 ? 12 : 1 : requestedMonths;
	const baseAmountUsd = calculateTotalSubscriptionPrice(plan.planId, months, method);
	const discountPercent = coupon?.offer.discountPercent ?? 0;
	const amountUsd = Math.round(baseAmountUsd * (1 - discountPercent / 100) * 100) / 100;
	const successUrl = () => {
		const redirect = new URL(resolveBillingSuccessUrl());
		redirect.searchParams.set("order_id", user.id);
		return redirect.toString();
	};
	if (coupon && amountUsd <= 1e-5) {
		const activation = await activatePaidSubscription({
			paymentId: `coupon_checkout_${coupon.offer.couponId}_${user.id}_${Date.now()}`,
			payerUserId: user.id,
			planId: plan.planId,
			months,
			amountUsd: 0,
			provider: "manual",
			effectiveRatio: 1,
			lifetime: coupon.offer.isLifetime,
			metadata: {
				couponCode: coupon.offer.couponId,
				source: "coupon_checkout"
			}
		});
		if (!activation.ok) return {
			ok: false,
			error: "This pass could not be applied to your account."
		};
		await recordCouponRedemption({
			couponId: coupon.offer.couponId,
			userId: user.id,
			subscriptionId: activation.subscriptionId,
			redemptionCount: coupon.redemptionCount,
			redemptionLimit: coupon.redemptionLimit,
			metadata: coupon.metadata
		}).catch((error) => {
			console.error("[Billing] Failed to record coupon redemption", error);
		});
		return {
			ok: true,
			url: successUrl(),
			id: activation.subscriptionId
		};
	}
	const notify = new URL(resolveBillingNotifyUrl());
	notify.searchParams.set("order_id", user.id);
	notify.searchParams.set("plan_id", plan.planId);
	notify.searchParams.set("months", String(months));
	const redirect = new URL(resolveBillingSuccessUrl());
	redirect.searchParams.set("order_id", user.id);
	const giftDetails = data.giftRecipientId ? {
		recipientUserId: data.giftRecipientId,
		recipientName: data.giftRecipientName ?? void 0,
		giftMessage: data.giftMessage ?? void 0
	} : void 0;
	try {
		const checkout = await adapter.createCheckoutSession({
			planId: plan.planId,
			userId: user.id,
			countryCode: data.countryCode,
			months,
			email: user.email,
			giftDetails,
			options: coupon ? {
				couponId: coupon.offer.couponId,
				discountPercent: coupon.offer.discountPercent,
				adjustedAmountUsd: amountUsd
			} : void 0,
			amountUsd,
			notifyUrl: notify.toString(),
			redirectUrl: redirect.toString()
		});
		const now = (/* @__PURE__ */ new Date()).toISOString();
		await db.insert(billingTransactions).values({
			id: `tx_${crypto.randomUUID()}`,
			paymentId: checkout.id,
			userId: user.id,
			plan: plan.planId,
			amountUsd: `$${amountUsd.toFixed(2)}`,
			amount: amountUsd,
			currency: "USD",
			status: "pending",
			provider: checkout.adapterId,
			couponId: coupon?.offer.couponId ?? null,
			metadata: JSON.stringify({
				months,
				countryCode: data.countryCode,
				couponId: coupon?.offer.couponId ?? null,
				discountPercent: coupon?.offer.discountPercent ?? null,
				giftRecipientId: data.giftRecipientId,
				giftRecipientName: data.giftRecipientName,
				giftMessage: data.giftMessage,
				createdAt: now
			}),
			createdAt: now,
			updatedAt: now
		}).catch((error) => {
			console.error("[Billing] Failed to record pending transaction", error);
		});
		if (checkout.adapterId !== "stub") await registerPendingCheckout({
			paymentId: checkout.id,
			providerAdapterId: checkout.adapterId,
			payerUserId: user.id,
			planId: plan.planId,
			months,
			countryCode: data.countryCode,
			expectedAmountUsd: amountUsd,
			giftRecipientId: data.giftRecipientId,
			giftRecipientName: data.giftRecipientName,
			giftMessage: data.giftMessage,
			couponId: coupon?.offer.couponId ?? null
		});
		return {
			ok: true,
			url: checkout.url,
			id: checkout.id
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "Could not start checkout.";
		console.error("[Billing] Checkout start failed", error);
		return {
			ok: false,
			error: message
		};
	}
}
var startCheckout_createServerFn_handler = createServerRpc({
	id: "1a22667fcbe04d821fab92b46b35ba01c3c1c9e1688aadf96ab23dfa4e88b071",
	name: "startCheckout",
	filename: "src/server/billing/checkout.ts"
}, (opts) => startCheckout.__executeServer(opts));
var startCheckout = createServerFn({ method: "POST" }).validator(validateStartCheckoutInput).handler(startCheckout_createServerFn_handler, async ({ data }) => {
	if (!billingCommerceEnabled()) return {
		ok: false,
		error: "Checkout is disabled on this deployment."
	};
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) return {
		ok: false,
		error: "Sign in to continue checkout",
		authRequired: true
	};
	return startCheckoutForUser({
		id: session.user.id,
		email: session.user.email
	}, data);
});
export { getBillingOptions_createServerFn_handler, startCheckout_createServerFn_handler };
