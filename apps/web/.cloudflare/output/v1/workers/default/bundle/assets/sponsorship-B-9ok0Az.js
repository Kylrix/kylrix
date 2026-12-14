import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { B as sponsorships, J as userBadges, at as eq, it as and, rt as desc, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { a as resolveCryptoBillingAdapter, n as resolveBillingSuccessUrl, t as resolveBillingNotifyUrl } from "./urls-3tFolPWd.js";
import { i as registerPendingCheckout } from "./pending-DCgsXIJS.js";
// src/server/sponsorship.ts?tss-serverfn-split
var SPONSOR_BADGE_DEFINITIONS = {
	sponsor_supporter: {
		id: "sponsor_supporter",
		tier: "supporter",
		name: "Kylrix Supporter",
		description: "Backed the open-source mission with community support.",
		minAmountUsd: 5,
		icon: "heart",
		color: "#EC4899"
	},
	sponsor_patron: {
		id: "sponsor_patron",
		tier: "patron",
		name: "Sovereign Patron",
		description: "Empowers ongoing development and independent infrastructure.",
		minAmountUsd: 25,
		icon: "sparkles",
		color: "#6366F1"
	},
	sponsor_builder: {
		id: "sponsor_builder",
		tier: "builder",
		name: "Ecosystem Builder",
		description: "Major backer accelerating core features and protocol research.",
		minAmountUsd: 100,
		icon: "hammer",
		color: "#10B981"
	},
	sponsor_sovereign: {
		id: "sponsor_sovereign",
		tier: "sovereign",
		name: "Founding Sponsor",
		description: "Top-tier founding sponsor securing long-term development.",
		minAmountUsd: 500,
		icon: "crown",
		color: "#F59E0B"
	}
};
function resolveBadgeForAmount(amountUsd) {
	if (amountUsd >= 500) return SPONSOR_BADGE_DEFINITIONS.sponsor_sovereign;
	if (amountUsd >= 100) return SPONSOR_BADGE_DEFINITIONS.sponsor_builder;
	if (amountUsd >= 25) return SPONSOR_BADGE_DEFINITIONS.sponsor_patron;
	if (amountUsd >= 5) return SPONSOR_BADGE_DEFINITIONS.sponsor_supporter;
	return null;
}
async function listPublicSponsors(limit = 60) {
	try {
		return (await db.select().from(sponsorships).where(and(eq(sponsorships.status, "completed"), eq(sponsorships.isPublic, 1))).orderBy(desc(sponsorships.createdAt)).limit(limit)).map((row) => ({
			id: row.id,
			userId: row.userId,
			sponsorName: row.sponsorName,
			sponsorUrl: row.sponsorUrl,
			sponsorMessage: row.sponsorMessage,
			amount: Number.parseFloat(row.amount) || 0,
			currency: row.currency ?? "USD",
			provider: row.provider ?? "crypto",
			tier: row.tier,
			status: row.status ?? "completed",
			txHash: row.txHash,
			isPublic: row.isPublic === 1,
			isAnonymous: row.isAnonymous === 1,
			createdAt: row.createdAt ?? ""
		}));
	} catch (error) {
		console.warn("[Sponsorship] Failed to list public sponsors", error);
		return [];
	}
}
async function getUserBadges(userId) {
	if (!userId) return [];
	try {
		return (await db.select().from(userBadges).where(eq(userBadges.userId, userId)).orderBy(desc(userBadges.awardedAt)).limit(20)).map((row) => ({
			id: row.id,
			badgeId: row.badgeId,
			tier: row.tier,
			name: row.name,
			description: row.description,
			icon: row.icon,
			awardedAt: row.awardedAt,
			sponsorshipId: row.sponsorshipId
		}));
	} catch (error) {
		console.warn("[Sponsorship] Failed to load user badges", error);
		return [];
	}
}
var getSponsorPageData_createServerFn_handler = createServerRpc({
	id: "c7d80394408449807c30312b3b9ab0bbcc6ecdf324d6ab00491590839c633aa3",
	name: "getSponsorPageData",
	filename: "src/server/sponsorship.ts"
}, (opts) => getSponsorPageData.__executeServer(opts));
var getSponsorPageData = createServerFn({ method: "GET" }).handler(getSponsorPageData_createServerFn_handler, async () => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	const [sponsors, badges] = await Promise.all([listPublicSponsors(60), session ? getUserBadges(session.user.id) : Promise.resolve([])]);
	return {
		sponsors,
		badges,
		viewerName: session?.user.name ?? null
	};
});
function readStringField(input, key) {
	const value = input[key];
	if (typeof value === "string" && value.trim()) return value.trim();
	return null;
}
function validateSponsorshipCheckoutInput(input) {
	const record = typeof input === "object" && input !== null ? input : {};
	const amount = typeof record.amountUsd === "number" ? record.amountUsd : Number.parseFloat(String(record.amountUsd ?? ""));
	return {
		amountUsd: Number.isFinite(amount) ? amount : 0,
		tier: (readStringField(record, "tier") ?? "").toLowerCase(),
		sponsorName: readStringField(record, "sponsorName"),
		sponsorUrl: readStringField(record, "sponsorUrl"),
		sponsorMessage: readStringField(record, "sponsorMessage"),
		isPublic: record.isPublic !== false,
		isAnonymous: record.isAnonymous === true,
		method: (readStringField(record, "method") ?? "CRYPTO").toUpperCase()
	};
}
var createSponsorshipCheckout_createServerFn_handler = createServerRpc({
	id: "8cca63b11c45b8e0dc59ab546ae490220ce48bed121527a95d2770e6b794d3f9",
	name: "createSponsorshipCheckout",
	filename: "src/server/sponsorship.ts"
}, (opts) => createSponsorshipCheckout.__executeServer(opts));
var createSponsorshipCheckout = createServerFn({ method: "POST" }).validator(validateSponsorshipCheckoutInput).handler(createSponsorshipCheckout_createServerFn_handler, async ({ data }) => {
	if (data.amountUsd < 1) return {
		ok: false,
		error: "Minimum sponsorship amount is $1.00 USD."
	};
	if (data.amountUsd > 1e5) return {
		ok: false,
		error: "That amount is larger than we can process here."
	};
	if (data.method === "CARD") return {
		ok: false,
		error: "Crypto is the only supported payment method for sponsorships."
	};
	let adapter;
	try {
		adapter = resolveCryptoBillingAdapter();
	} catch {
		return {
			ok: false,
			error: "Sponsorship checkout is not configured on this deployment."
		};
	}
	if (adapter.id === "stub") return {
		ok: false,
		error: "Sponsorship checkout is not configured on this deployment."
	};
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	const userId = session?.user.id ?? "guest_sponsor";
	const resolvedTier = resolveBadgeForAmount(data.amountUsd)?.tier ?? "supporter";
	const planId = `SPONSOR_${resolvedTier.toUpperCase()}`;
	const safeName = data.isAnonymous ? "Anonymous" : data.sponsorName || session?.user.name || null;
	const sponsorEmail = session?.user.email ?? null;
	const notify = new URL(resolveBillingNotifyUrl());
	notify.searchParams.set("order_id", userId);
	notify.searchParams.set("plan_id", planId);
	notify.searchParams.set("is_sponsorship", "1");
	notify.searchParams.set("tier", resolvedTier);
	const redirect = new URL(resolveBillingSuccessUrl());
	redirect.searchParams.set("order_id", userId);
	redirect.searchParams.set("sponsor", "1");
	const couponMeta = JSON.stringify({
		isSponsorship: true,
		tier: resolvedTier,
		isPublic: data.isPublic,
		isAnonymous: data.isAnonymous,
		sponsorUrl: data.sponsorUrl,
		sponsorEmail
	});
	try {
		const checkout = await adapter.createCheckoutSession({
			planId,
			userId,
			countryCode: "US",
			months: 1,
			email: sponsorEmail ?? void 0,
			amountUsd: data.amountUsd,
			notifyUrl: notify.toString(),
			redirectUrl: redirect.toString(),
			options: { couponId: couponMeta }
		});
		await registerPendingCheckout({
			paymentId: checkout.id,
			providerAdapterId: adapter.id,
			payerUserId: userId,
			planId,
			months: 1,
			countryCode: "US",
			expectedAmountUsd: data.amountUsd,
			giftRecipientId: null,
			giftRecipientName: safeName,
			giftMessage: data.sponsorMessage,
			couponId: couponMeta
		});
		return {
			ok: true,
			url: checkout.url
		};
	} catch (error) {
		console.error("[Sponsorship] Checkout start failed", error);
		return {
			ok: false,
			error: "Could not start sponsorship checkout. Please try again."
		};
	}
});
export { createSponsorshipCheckout_createServerFn_handler, getSponsorPageData_createServerFn_handler };
