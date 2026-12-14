import { L as profiles, V as subscriptions, Y as userSettings, _t as notLike, at as eq, c as billingTransactions, it as and, l as billingWebhookLogs, rt as desc, t as db } from "./client-BTpqLAng.js";
import { r as markPendingCheckoutConsumed } from "./pending-DCgsXIJS.js";
import { createHmac } from "node:crypto";
// src/server/billing/prefs.ts
function signingSecret() {
	const configured = (process.env.VIEWER_TOKEN_SECRET ?? process.env.SUBSCRIPTION_SIGNING_SECRET ?? process.env.BETTER_AUTH_SECRET ?? "").trim();
	if (configured) return configured;
	throw new Error("A subscription signing secret must be configured");
}
function computeSubscriptionSig(userId, tier, expiresAtIso) {
	return createHmac("sha256", signingSecret()).update(`${userId}:${tier}:${expiresAtIso}`).digest("hex");
}
/**
* Mirrors the billing keys other clients read from user prefs, so entitlement
* gates stay aligned with the subscriptions table after an activation.
*/
function applyProSubscriptionWindowToPrefs(prefs, expiresAtIso, tier, userId) {
	const raw = String(tier).toUpperCase();
	const normalized = raw === "LIFETIME" || raw === "TEAMS" || raw === "ORG" ? raw : "PRO";
	return {
		...prefs,
		tier: normalized,
		subscriptionTier: normalized,
		subscriptionExpiresAt: expiresAtIso,
		isLifetime: normalized === "LIFETIME",
		subscriptionSig: computeSubscriptionSig(userId, normalized, expiresAtIso)
	};
}
// src/server/billing/stack.ts
var DAY_MS = 864e5;
async function latestActivePeriodEnd(userId, now) {
	const rows = await db.select({
		status: subscriptions.status,
		currentPeriodEnd: subscriptions.currentPeriodEnd
	}).from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt)).limit(100);
	let latest = null;
	for (const row of rows) {
		if (String(row.status).toLowerCase() !== "active" || !row.currentPeriodEnd) continue;
		const end = new Date(row.currentPeriodEnd).getTime();
		if (!Number.isFinite(end) || end <= now.getTime()) continue;
		if (latest === null || end > latest) latest = end;
	}
	return latest === null ? null : new Date(latest);
}
/**
* New paid time stacks after the latest active period. `effectiveRatio` lets an
* underpayment of the expected amount shorten the granted duration (crypto can
* be flexibly funded).
*/
async function calculateStackedSubscriptionCredit(userId, months, effectiveRatio) {
	const now = /* @__PURE__ */ new Date();
	const currentPeriodStart = await latestActivePeriodEnd(userId, now).catch(() => null) ?? now;
	const safeMonths = Math.max(1, Math.floor(months));
	const years = Math.floor(safeMonths / 12);
	const remainder = safeMonths % 12;
	const intendedDurationMs = (years * 365 + remainder * 30) * DAY_MS;
	const creditMs = Math.floor(intendedDurationMs * Math.max(0, effectiveRatio));
	return {
		currentPeriodStart,
		currentPeriodEnd: new Date(currentPeriodStart.getTime() + creditMs),
		creditMs
	};
}
function planTierFromPlanId(planId) {
	return String(planId || "").trim().toUpperCase().startsWith("TEAMS") ? "TEAMS" : "PRO";
}
// src/server/billing/fulfillment.ts
var ONE_HOUR_MS = 36e5;
async function completeLedgerRow(params) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const amountUsd = `$${params.amountUsd.toFixed(2)}`;
	const metadata = JSON.stringify({
		completedAt: now,
		giftRecipientId: params.giftRecipientId ?? null,
		giftRecipientName: params.giftRecipientName ?? null,
		subscriptionId: params.subscriptionId,
		...params.metadata ?? {}
	});
	try {
		if ((await db.update(billingTransactions).set({
			plan: params.planId,
			amountUsd,
			amount: params.amountUsd,
			currency: "USD",
			status: "completed",
			provider: params.provider,
			metadata,
			updatedAt: now
		}).where(and(eq(billingTransactions.paymentId, params.paymentId), notLike(billingTransactions.id, "bbp_%"))).returning({ id: billingTransactions.id })).length === 0) await db.insert(billingTransactions).values({
			id: `tx_${crypto.randomUUID()}`,
			paymentId: params.paymentId,
			userId: params.payerUserId,
			plan: params.planId,
			amountUsd,
			amount: params.amountUsd,
			currency: "USD",
			status: "completed",
			provider: params.provider,
			metadata,
			createdAt: now,
			updatedAt: now
		});
	} catch (error) {
		console.error("[Billing] Failed to complete transaction ledger", error);
	}
}
async function syncSubscriptionPrefs(userId, tier, expiresAtIso) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	try {
		const existing = (await db.select({ preferences: userSettings.preferences }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1)).at(0);
		let prefs = {};
		if (existing?.preferences) try {
			const parsed = JSON.parse(existing.preferences);
			if (parsed && typeof parsed === "object") prefs = parsed;
		} catch {
			prefs = {};
		}
		const next = applyProSubscriptionWindowToPrefs(prefs, expiresAtIso, tier, userId);
		if (existing) await db.update(userSettings).set({
			preferences: JSON.stringify(next),
			updatedAt: now
		}).where(eq(userSettings.userId, userId));
		else await db.insert(userSettings).values({
			id: `settings-${userId}`,
			userId,
			preferences: JSON.stringify(next),
			securityFlags: "{}",
			createdAt: now,
			updatedAt: now
		});
	} catch (error) {
		console.error("[Billing] Failed to sync subscription prefs", error);
	}
}
/**
* Grants paid time for a verified payment. The caller must already hold the
* per-payment IPN lock so this runs exactly once per payment.
*/
async function activatePaidSubscription(params) {
	const targetUserId = params.giftRecipientId || params.payerUserId;
	const isGift = Boolean(params.giftRecipientId && params.giftRecipientId !== params.payerUserId);
	const lifetimeEnd = "2099-12-31T23:59:59.999Z";
	const tier = params.lifetime ? "LIFETIME" : planTierFromPlanId(params.planId);
	const stacked = await calculateStackedSubscriptionCredit(targetUserId, params.months, params.effectiveRatio);
	const currentPeriodStart = stacked.currentPeriodStart;
	const currentPeriodEnd = params.lifetime ? /* @__PURE__ */ new Date(lifetimeEnd) : stacked.currentPeriodEnd;
	if (!params.lifetime && stacked.creditMs < ONE_HOUR_MS) return {
		ok: false,
		reason: "credit_too_small"
	};
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const subscriptionId = crypto.randomUUID();
	await db.insert(subscriptions).values({
		id: subscriptionId,
		userId: targetUserId,
		tier: tier.toLowerCase(),
		status: "active",
		plan: tier,
		currentPeriodStart: currentPeriodStart.toISOString(),
		currentPeriodEnd: currentPeriodEnd.toISOString(),
		seats: 1,
		createdAt: now,
		updatedAt: now
	});
	await syncSubscriptionPrefs(targetUserId, tier, currentPeriodEnd.toISOString());
	try {
		await db.update(profiles).set({
			status: tier,
			updatedAt: now
		}).where(eq(profiles.userId, targetUserId));
	} catch (error) {
		console.error("[Billing] Failed to sync profile tier", error);
	}
	await completeLedgerRow({
		...params,
		subscriptionId
	});
	await markPendingCheckoutConsumed(params.paymentId);
	return {
		ok: true,
		subscriptionId,
		targetUserId,
		currentPeriodEnd: currentPeriodEnd.toISOString(),
		isGift
	};
}
async function logBillingWebhook(input) {
	try {
		await db.insert(billingWebhookLogs).values({
			id: crypto.randomUUID(),
			paymentId: input.paymentId ?? null,
			provider: input.provider,
			payload: input.payload.slice(0, 65e3),
			headers: input.headers ? JSON.stringify(input.headers).slice(0, 4e3) : null,
			status: input.status,
			errorMessage: input.errorMessage ?? null,
			metadata: input.metadata ? JSON.stringify(input.metadata).slice(0, 4e3) : null,
			createdAt: (/* @__PURE__ */ new Date()).toISOString()
		});
	} catch (error) {
		console.error("[Billing] Failed to write webhook log", error);
	}
}
export { logBillingWebhook as n, syncSubscriptionPrefs as r, activatePaidSubscription as t };
