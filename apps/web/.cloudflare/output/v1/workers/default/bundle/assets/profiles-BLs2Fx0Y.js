import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { L as profiles, at as eq, q as user, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/profiles.ts?tss-serverfn-split
function sanitizeHandle(raw) {
	return raw.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 32);
}
async function handleTaken(handle, exceptUserId) {
	const profileHit = (await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.username, handle)).limit(1)).at(0);
	if (profileHit && profileHit.userId !== exceptUserId) return true;
	const accountHit = (await db.select({ id: user.id }).from(user).where(eq(user.username, handle)).limit(1)).at(0);
	return Boolean(accountHit && accountHit.id !== exceptUserId);
}
async function ensureProfileForUser(userId) {
	const existing = (await db.select({ username: profiles.username }).from(profiles).where(eq(profiles.userId, userId)).limit(1)).at(0);
	if (existing) {
		const next = sanitizeHandle((await db.select({ username: user.username }).from(user).where(eq(user.id, userId)).limit(1)).at(0)?.username ?? "");
		if (next && next !== existing.username && !await handleTaken(next, userId)) {
			await db.update(profiles).set({
				username: next,
				updatedAt: (/* @__PURE__ */ new Date()).toISOString()
			}).where(eq(profiles.userId, userId));
			return next;
		}
		return existing.username;
	}
	const account = (await db.select({
		name: user.name,
		username: user.username,
		email: user.email,
		image: user.image
	}).from(user).where(eq(user.id, userId)).limit(1)).at(0);
	if (!account) return null;
	const base = sanitizeHandle(account.username || account.email.split("@")[0] || "") || `u${userId.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase()}`;
	const candidate = await handleTaken(base, userId) ? `${base.slice(0, 24)}_${userId.replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase()}` : base;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(profiles).values({
		id: crypto.randomUUID(),
		userId,
		username: candidate,
		displayName: account.username || account.name,
		avatar: account.image,
		status: "active",
		isPublic: true,
		createdAt: now,
		updatedAt: now
	}).onConflictDoNothing();
	return (await db.select({ username: profiles.username }).from(profiles).where(eq(profiles.userId, userId)).limit(1)).at(0)?.username ?? null;
}
async function updateProfileForUser(userId, patch) {
	await ensureProfileForUser(userId);
	const next = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (patch.displayName !== void 0) next.displayName = patch.displayName.trim().slice(0, 120) || null;
	if (patch.bio !== void 0) next.bio = patch.bio.trim().slice(0, 500) || null;
	if (patch.website !== void 0) next.website = patch.website.trim().slice(0, 300) || null;
	await db.update(profiles).set(next).where(eq(profiles.userId, userId));
}
var getMyProfileDetails_createServerFn_handler = createServerRpc({
	id: "de17f283701be4020b4cafdacb608dd35eeee6947bcb1e4749987fa2e3bc6016",
	name: "getMyProfileDetails",
	filename: "src/server/profiles.ts"
}, (opts) => getMyProfileDetails.__executeServer(opts));
var getMyProfileDetails = createServerFn({ method: "GET" }).handler(getMyProfileDetails_createServerFn_handler, async () => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) return null;
	await ensureProfileForUser(session.user.id);
	return (await db.select({
		displayName: profiles.displayName,
		bio: profiles.bio,
		website: profiles.website
	}).from(profiles).where(eq(profiles.userId, session.user.id)).limit(1)).at(0) ?? null;
});
var updateProfileDetails_createServerFn_handler = createServerRpc({
	id: "b2affb12515030815d9278f90358479abec417396814e85bdcc0199acd411e1d",
	name: "updateProfileDetails",
	filename: "src/server/profiles.ts"
}, (opts) => updateProfileDetails.__executeServer(opts));
var updateProfileDetails = createServerFn({ method: "POST" }).validator((input) => ({
	displayName: typeof input.displayName === "string" ? input.displayName : void 0,
	bio: typeof input.bio === "string" ? input.bio : void 0,
	website: typeof input.website === "string" ? input.website : void 0
})).handler(updateProfileDetails_createServerFn_handler, async ({ data }) => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) throw new Error("Sign in to edit your profile");
	await updateProfileForUser(session.user.id, data);
	return { ok: true };
});
export { getMyProfileDetails_createServerFn_handler, updateProfileDetails_createServerFn_handler };
