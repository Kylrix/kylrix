import { It as createLocalStore } from "./router-CiT7hlJn.js";
// src/lib/offline/idea-store.ts
var store = createLocalStore("ideas");
async function listLocalIdeas() {
	return (await store.list()).sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
}
async function getLocalIdea(id) {
	return (await store.list()).find((row) => row.id === id) ?? null;
}
async function saveLocalIdea(idea) {
	await store.save(idea);
}
async function deleteLocalIdea(id) {
	await store.remove(id);
}
async function restoreLocalIdea(id) {
	const row = await getLocalIdea(id);
	if (!row?.pendingDelete) return;
	if (row.pendingAction) await store.save({
		...row,
		pendingDelete: void 0
	});
	else await store.remove(id);
}
function buildLocalIdea(input) {
	const content = String(input.content ?? "");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const title = String(input.title ?? "").trim() || content.trim().split("\n")[0]?.slice(0, 206) || "Untitled";
	return {
		id: crypto.randomUUID(),
		title,
		content,
		summary: null,
		tags: [],
		isPinned: false,
		isLocked: false,
		isEncrypted: false,
		isPublic: false,
		workspaceId: input.workspaceId ?? null,
		createdAt: now,
		updatedAt: now,
		localOnly: true,
		pendingAction: "create"
	};
}
function buildPendingIdeaUpdate(idea, patch) {
	return {
		...idea,
		...patch,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingAction: idea.localOnly && idea.pendingAction === "create" ? "create" : "update"
	};
}
function buildPendingIdeaDelete(idea) {
	return {
		...idea,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingDelete: true
	};
}
export { getLocalIdea as a, saveLocalIdea as c, deleteLocalIdea as i, buildPendingIdeaDelete as n, listLocalIdeas as o, buildPendingIdeaUpdate as r, restoreLocalIdea as s, buildLocalIdea as t };
