import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/security.ts?tss-serverfn-split
var listActiveSessions_createServerFn_handler = createServerRpc({
	id: "acd11dbaa85bc10765b9b82754e82147467fdd3b1ee860d5684d7cc4017ed53f",
	name: "listActiveSessions",
	filename: "src/server/security.ts"
}, (opts) => listActiveSessions.__executeServer(opts));
var listActiveSessions = createServerFn({ method: "GET" }).handler(listActiveSessions_createServerFn_handler, async () => {
	const headers = getRequestHeaders();
	const current = await auth.api.getSession({ headers });
	if (!current) return [];
	return (await auth.api.listSessions({ headers })).map((session) => ({
		id: session.id,
		token: session.token,
		createdAt: new Date(session.createdAt).toISOString(),
		expiresAt: new Date(session.expiresAt).toISOString(),
		ipAddress: session.ipAddress ?? null,
		userAgent: session.userAgent ?? null,
		isCurrent: session.id === current.session.id
	})).sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.createdAt.localeCompare(a.createdAt));
});
var revokeActiveSession_createServerFn_handler = createServerRpc({
	id: "c8681ee55f4b68e7556fe00379f3a5d42bdebb415765545b044f6fd01e5bf731",
	name: "revokeActiveSession",
	filename: "src/server/security.ts"
}, (opts) => revokeActiveSession.__executeServer(opts));
var revokeActiveSession = createServerFn({ method: "POST" }).validator((input) => ({ sessionId: String(input.sessionId) })).handler(revokeActiveSession_createServerFn_handler, async ({ data }) => {
	await auth.api.revokeSession({
		headers: getRequestHeaders(),
		body: { token: data.sessionId }
	});
	return { ok: true };
});
var revokeOtherSessions_createServerFn_handler = createServerRpc({
	id: "682d1ce418eef540ea4c79afe2aea0308b2592cce017ca024b703cea346f78f4",
	name: "revokeOtherSessions",
	filename: "src/server/security.ts"
}, (opts) => revokeOtherSessions.__executeServer(opts));
var revokeOtherSessions = createServerFn({ method: "POST" }).handler(revokeOtherSessions_createServerFn_handler, async () => {
	await auth.api.revokeOtherSessions({ headers: getRequestHeaders() });
	return { ok: true };
});
var changeAccountPassword_createServerFn_handler = createServerRpc({
	id: "71d03bbd67aba7351405ef91aeae615979a6d44e018bd0ade728fa16ce90fe14",
	name: "changeAccountPassword",
	filename: "src/server/security.ts"
}, (opts) => changeAccountPassword.__executeServer(opts));
var changeAccountPassword = createServerFn({ method: "POST" }).validator((input) => ({
	currentPassword: String(input.currentPassword),
	newPassword: String(input.newPassword)
})).handler(changeAccountPassword_createServerFn_handler, async ({ data }) => {
	if (data.newPassword.length < 8) throw new Error("New password must be at least 8 characters");
	await auth.api.changePassword({
		headers: getRequestHeaders(),
		body: {
			currentPassword: data.currentPassword,
			newPassword: data.newPassword,
			revokeOtherSessions: true
		}
	});
	return { ok: true };
});
export { changeAccountPassword_createServerFn_handler, listActiveSessions_createServerFn_handler, revokeActiveSession_createServerFn_handler, revokeOtherSessions_createServerFn_handler };
