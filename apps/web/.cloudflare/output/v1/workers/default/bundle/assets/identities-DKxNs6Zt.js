import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { A as oauthClient, N as oauthConsent, at as eq, it as and, n as account, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/identities.ts?tss-serverfn-split
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var listIdentities_createServerFn_handler = createServerRpc({
	id: "5d2cb3a3b7da38ea3188128e50005b3eaa972da5af400325e323bf841acb259d",
	name: "listIdentities",
	filename: "src/server/identities.ts"
}, (opts) => listIdentities.__executeServer(opts));
var listIdentities = createServerFn({ method: "GET" }).handler(listIdentities_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return {
		identities: [],
		apps: []
	};
	const accounts = await db.select({
		id: account.id,
		providerId: account.providerId,
		accountId: account.accountId,
		createdAt: account.createdAt
	}).from(account).where(eq(account.userId, userId));
	const consents = await db.select({
		consentId: oauthConsent.id,
		clientId: oauthClient.clientId,
		name: oauthClient.name,
		uri: oauthClient.uri,
		icon: oauthClient.icon,
		createdAt: oauthConsent.createdAt
	}).from(oauthConsent).innerJoin(oauthClient, eq(oauthConsent.clientId, oauthClient.clientId)).where(eq(oauthConsent.userId, userId));
	return {
		identities: accounts.map((row) => ({
			id: row.id,
			provider: row.providerId,
			accountId: row.accountId,
			createdAt: row.createdAt.toISOString()
		})),
		apps: consents.map((row) => ({
			consentId: row.consentId,
			clientId: row.clientId,
			name: row.name ?? row.clientId,
			uri: row.uri,
			icon: row.icon,
			createdAt: row.createdAt ? row.createdAt.toISOString() : null
		}))
	};
});
var unlinkIdentity_createServerFn_handler = createServerRpc({
	id: "34fd30b92e16fa1b1d6bc43b96475a873c17a5681e1a8d2ed70e5862a871c388",
	name: "unlinkIdentity",
	filename: "src/server/identities.ts"
}, (opts) => unlinkIdentity.__executeServer(opts));
var unlinkIdentity = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(unlinkIdentity_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to manage connected accounts");
	await db.delete(account).where(and(eq(account.id, data.id), eq(account.userId, userId)));
	return { ok: true };
});
var revokeAuthorizedApp_createServerFn_handler = createServerRpc({
	id: "a27cda7841161be6101e90f8440cdd9bef20b8f2b34127c1f65e674dbd829ca3",
	name: "revokeAuthorizedApp",
	filename: "src/server/identities.ts"
}, (opts) => revokeAuthorizedApp.__executeServer(opts));
var revokeAuthorizedApp = createServerFn({ method: "POST" }).validator((input) => ({ consentId: String(input.consentId) })).handler(revokeAuthorizedApp_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to manage connected apps");
	await db.delete(oauthConsent).where(and(eq(oauthConsent.id, data.consentId), eq(oauthConsent.userId, userId)));
	return { ok: true };
});
export { listIdentities_createServerFn_handler, revokeAuthorizedApp_createServerFn_handler, unlinkIdentity_createServerFn_handler };
