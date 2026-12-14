import { It as createLocalStore } from "./router-CiT7hlJn.js";
// src/lib/offline/event-store.ts
var store = createLocalStore("events");
async function listLocalEvents() {
	return (await store.list()).sort((a, b) => a.startTime < b.startTime ? -1 : 1);
}
async function getLocalEvent(id) {
	return (await store.list()).find((row) => row.id === id) ?? null;
}
async function saveLocalEvent(event) {
	await store.save(event);
}
async function deleteLocalEvent(id) {
	await store.remove(id);
}
async function restoreLocalEvent(id) {
	const row = await getLocalEvent(id);
	if (!row?.pendingDelete) return;
	if (row.pendingAction) await store.save({
		...row,
		pendingDelete: void 0
	});
	else await store.remove(id);
}
function buildLocalEvent(input) {
	return {
		id: crypto.randomUUID(),
		title: input.title.trim().slice(0, 206),
		description: String(input.description ?? "").slice(0, 2e4),
		startTime: input.startTime,
		endTime: input.endTime,
		location: input.location?.trim() || null,
		meetingUrl: input.meetingUrl?.trim() || null,
		isAllDay: false,
		isPublic: false,
		workspaceId: input.workspaceId ?? null,
		status: null,
		reminderEnabled: true,
		createdAt: (/* @__PURE__ */ new Date()).toISOString(),
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingAction: "create"
	};
}
function buildPendingEventUpdate(event, patch, shareChanged = false) {
	return {
		...event,
		...patch,
		localOnly: true,
		pendingAction: event.localOnly && event.pendingAction === "create" ? "create" : "update",
		shareChanged
	};
}
function buildPendingEventDelete(event) {
	return {
		...event,
		localOnly: true,
		pendingDelete: true
	};
}
export { getLocalEvent as a, saveLocalEvent as c, deleteLocalEvent as i, buildPendingEventDelete as n, listLocalEvents as o, buildPendingEventUpdate as r, restoreLocalEvent as s, buildLocalEvent as t };
