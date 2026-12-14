import { at as eq, c as billingTransactions, it as and, pt as lt, t as db, vt as or } from "./client-BTpqLAng.js";
// src/server/billing/pending.ts
async function registerPendingCheckout(meta) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	try {
		await db.insert(billingTransactions).values({
			id: `bbp_${meta.paymentId}`,
			paymentId: meta.paymentId,
			userId: meta.payerUserId,
			plan: meta.planId,
			amountUsd: `$${meta.expectedAmountUsd.toFixed(2)}`,
			status: "pending",
			provider: meta.providerAdapterId,
			couponId: meta.couponId ?? null,
			metadata: JSON.stringify({
				...meta,
				createdAt: now
			}),
			createdAt: now,
			updatedAt: now
		}).onConflictDoNothing();
	} catch (error) {
		console.error("[Billing] Failed to register pending checkout", error);
	}
}
async function getPendingCheckout(paymentId) {
	try {
		const row = (await db.select().from(billingTransactions).where(eq(billingTransactions.paymentId, paymentId)).limit(1)).at(0);
		if (!row?.metadata) return null;
		return { meta: JSON.parse(row.metadata) };
	} catch {
		return null;
	}
}
async function markPendingCheckoutConsumed(paymentId) {
	try {
		await db.update(billingTransactions).set({
			status: "completed",
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		}).where(eq(billingTransactions.paymentId, paymentId));
	} catch (error) {
		console.error("[Billing] Failed to mark checkout consumed", error);
	}
}
/**
* Atomically claims one fulfillment pass per payment so a replayed webhook
* cannot re-activate a subscription. Claims older than 15 minutes are
* reclaimable in case a handler crashed mid-flight.
*/
async function acquireCheckoutIpnLock(paymentId) {
	try {
		const now = /* @__PURE__ */ new Date();
		const staleIso = (/* @__PURE__ */ new Date(now.getTime() - 9e5)).toISOString();
		return (await db.update(billingTransactions).set({
			status: "processing",
			updatedAt: now.toISOString()
		}).where(and(eq(billingTransactions.paymentId, paymentId), or(eq(billingTransactions.status, "pending"), and(eq(billingTransactions.status, "processing"), lt(billingTransactions.updatedAt, staleIso))))).returning({ id: billingTransactions.id })).length > 0 ? "owner" : "skip";
	} catch {
		return "retry";
	}
}
async function releaseCheckoutIpnLock(paymentId) {
	try {
		await db.update(billingTransactions).set({
			status: "pending",
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		}).where(and(eq(billingTransactions.paymentId, paymentId), eq(billingTransactions.status, "processing")));
	} catch (error) {
		console.error("[Billing] Failed to release checkout lock", error);
	}
}
export { releaseCheckoutIpnLock as a, registerPendingCheckout as i, getPendingCheckout as n, markPendingCheckoutConsumed as r, acquireCheckoutIpnLock as t };
