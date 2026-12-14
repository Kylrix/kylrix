import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { O as notifications, t as db } from "./client-BTpqLAng.js";
// src/server/notifications.ts
function escapeHtml(value) {
	if (!value) return "";
	return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
var listNotifications = createServerFn({ method: "GET" }).handler(createSsrRpc("199fc93569389b63d7e27a0dbac4da7f990a24b0e85adb8958b0897c6bb29f71"));
createServerFn({ method: "GET" }).handler(createSsrRpc("c5746210101930398e14ccd62d1e3c0ad17bce25475b789ca2cc3586a8800127"));
var markNotificationRead = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("c4a6e7f25c9f429b7e5d32c6319e1e570b4a07a79e223ec7f5bd8a11789abf7e"));
var markAllNotificationsRead = createServerFn({ method: "POST" }).handler(createSsrRpc("3fe5dcd5a56b304e4bdfcb780043ba48f4280d9e1e05a8f9434d4616add5f0d4"));
async function createNotification(input) {
	if (input.userId === input.originatorId) return;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(notifications).values({
		id: crypto.randomUUID(),
		originatorId: input.originatorId,
		targets: JSON.stringify([input.userId]),
		targetPointer: input.pointer ?? null,
		type: input.type,
		metadata: JSON.stringify({
			title: input.title,
			body: input.body
		}),
		isRead: false,
		createdAt: now
	});
	import("./telegram-CbeQk7h2.js").then((n) => n.s).then(({ dispatchTelegramNotification }) => dispatchTelegramNotification(input.userId, `<b>${escapeHtml(input.title)}</b>\n${escapeHtml(input.body)}`, {
		title: input.title,
		ctaUrl: input.pointer ?? null,
		ctaText: "Open"
	})).catch(() => void 0);
}
export { markNotificationRead as i, listNotifications as n, markAllNotificationsRead as r, createNotification as t };
