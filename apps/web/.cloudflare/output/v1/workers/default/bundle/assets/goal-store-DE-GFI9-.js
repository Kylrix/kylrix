import { It as createLocalStore } from "./router-CiT7hlJn.js";
// src/lib/offline/goal-store.ts
var store = createLocalStore("goals");
async function listLocalGoals() {
	return (await store.list()).sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
}
async function getLocalGoal(id) {
	return (await store.list()).find((row) => row.id === id) ?? null;
}
async function saveLocalGoal(goal) {
	await store.save(goal);
}
async function deleteLocalGoal(id) {
	await store.remove(id);
}
async function restoreLocalGoal(id) {
	const row = await getLocalGoal(id);
	if (!row?.pendingDelete) return;
	if (row.pendingAction) await store.save({
		...row,
		pendingDelete: void 0
	});
	else await store.remove(id);
}
function buildLocalGoal(input) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	return {
		id: crypto.randomUUID(),
		title: input.title.trim().slice(0, 206),
		description: String(input.description ?? "").slice(0, 2e4),
		status: "todo",
		priority: input.priority ?? "medium",
		dueDate: input.dueDate ?? null,
		completedAt: null,
		workspaceId: input.workspaceId ?? null,
		tags: [],
		isPublic: false,
		reminderEnabled: true,
		createdAt: now,
		updatedAt: now,
		localOnly: true,
		pendingAction: "create"
	};
}
function buildPendingGoalUpdate(goal, patch, shareChanged = false) {
	return {
		...goal,
		...patch,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingAction: goal.localOnly && goal.pendingAction === "create" ? "create" : "update",
		shareChanged
	};
}
function buildPendingGoalDelete(goal) {
	return {
		...goal,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingDelete: true
	};
}
export { getLocalGoal as a, saveLocalGoal as c, deleteLocalGoal as i, buildPendingGoalDelete as n, listLocalGoals as o, buildPendingGoalUpdate as r, restoreLocalGoal as s, buildLocalGoal as t };
