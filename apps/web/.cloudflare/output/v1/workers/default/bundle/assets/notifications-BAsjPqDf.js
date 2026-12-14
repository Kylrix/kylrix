import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { O as notifications, at as eq, ft as like, it as and, rt as desc, t as db } from "./client-BTpqLAng.js";
import { K as count, n as auth } from "./auth-Yf8khZfg.js";
// src/server/notifications.ts?tss-serverfn-split
var LIST_LIMIT = 200;
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
function parseMeta(raw) {
	if (!raw) return {
		title: "",
		body: ""
	};
	try {
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return {
			title: "",
			body: ""
		};
		const record = parsed;
		return {
			title: typeof record.title === "string" ? record.title : "",
			body: typeof record.body === "string" ? record.body : ""
		};
	} catch {
		return {
			title: "",
			body: ""
		};
	}
}
var listNotifications_createServerFn_handler = createServerRpc({
	id: "199fc93569389b63d7e27a0dbac4da7f990a24b0e85adb8958b0897c6bb29f71",
	name: "listNotifications",
	filename: "src/server/notifications.ts"
}, (opts) => listNotifications.__executeServer(opts));
var listNotifications = createServerFn({ method: "GET" }).handler(listNotifications_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return (await db.select({
		id: notifications.id,
		type: notifications.type,
		metadata: notifications.metadata,
		isRead: notifications.isRead,
		targetPointer: notifications.targetPointer,
		createdAt: notifications.createdAt
	}).from(notifications).where(like(notifications.targets, `%${userId}%`)).orderBy(desc(notifications.createdAt)).limit(LIST_LIMIT)).map((row) => {
		const meta = parseMeta(row.metadata);
		return {
			id: row.id,
			title: meta.title || "Notification",
			body: meta.body,
			type: row.type ?? "direct",
			pointer: row.targetPointer,
			isRead: Boolean(row.isRead),
			createdAt: row.createdAt ?? ""
		};
	});
});
var countUnreadNotifications_createServerFn_handler = createServerRpc({
	id: "c5746210101930398e14ccd62d1e3c0ad17bce25475b789ca2cc3586a8800127",
	name: "countUnreadNotifications",
	filename: "src/server/notifications.ts"
}, (opts) => countUnreadNotifications.__executeServer(opts));
var countUnreadNotifications = createServerFn({ method: "GET" }).handler(countUnreadNotifications_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return 0;
	const rows = await db.select({ total: count() }).from(notifications).where(and(like(notifications.targets, `%${userId}%`), eq(notifications.isRead, false)));
	return Number(rows.at(0)?.total ?? 0);
});
var markNotificationRead_createServerFn_handler = createServerRpc({
	id: "c4a6e7f25c9f429b7e5d32c6319e1e570b4a07a79e223ec7f5bd8a11789abf7e",
	name: "markNotificationRead",
	filename: "src/server/notifications.ts"
}, (opts) => markNotificationRead.__executeServer(opts));
var markNotificationRead = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(markNotificationRead_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update notifications");
	await db.update(notifications).set({ isRead: true }).where(and(eq(notifications.id, data.id), like(notifications.targets, `%${userId}%`)));
	return { id: data.id };
});
var markAllNotificationsRead_createServerFn_handler = createServerRpc({
	id: "3fe5dcd5a56b304e4bdfcb780043ba48f4280d9e1e05a8f9434d4616add5f0d4",
	name: "markAllNotificationsRead",
	filename: "src/server/notifications.ts"
}, (opts) => markAllNotificationsRead.__executeServer(opts));
var markAllNotificationsRead = createServerFn({ method: "POST" }).handler(markAllNotificationsRead_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update notifications");
	await db.update(notifications).set({ isRead: true }).where(like(notifications.targets, `%${userId}%`));
	return { ok: true };
});
export { countUnreadNotifications_createServerFn_handler, listNotifications_createServerFn_handler, markAllNotificationsRead_createServerFn_handler, markNotificationRead_createServerFn_handler };
