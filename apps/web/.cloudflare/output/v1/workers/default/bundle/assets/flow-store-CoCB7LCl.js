import { It as createLocalStore } from "./router-CiT7hlJn.js";
// src/lib/offline/flow-store.ts
var store = createLocalStore("flows");
async function listLocalFlows() {
	return (await store.list()).sort((a, b) => (a.updatedAt ?? "") < (b.updatedAt ?? "") ? 1 : -1);
}
async function getLocalFlow(id) {
	return (await store.list()).find((row) => row.id === id) ?? null;
}
async function saveLocalFlow(flow) {
	await store.save(flow);
}
async function deleteLocalFlow(id) {
	await store.remove(id);
}
function buildLocalFlow(input) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	return {
		id: crypto.randomUUID(),
		workflowId: `local_${crypto.randomUUID()}`,
		name: input.name.trim().slice(0, 200) || "Untitled flow",
		description: String(input.description ?? "").slice(0, 2e4),
		kind: input.kind,
		isPublic: false,
		reviewStatus: null,
		stepCount: 0,
		triggerCount: 0,
		installCount: 0,
		version: 1,
		updatedAt: now,
		localOnly: true,
		pendingAction: "create"
	};
}
function buildPendingFlowUpdate(flow, patch) {
	const steps = patch.steps ?? flow.steps;
	const triggers = patch.triggers ?? flow.triggers;
	return {
		...flow,
		...patch,
		stepCount: steps.length,
		triggerCount: triggers.length,
		detailSteps: steps,
		detailTriggers: triggers,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingAction: flow.localOnly && flow.pendingAction === "create" ? "create" : "update"
	};
}
function buildPendingFlowDelete(flow) {
	return {
		...flow,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingDelete: true
	};
}
export { getLocalFlow as a, deleteLocalFlow as i, buildPendingFlowDelete as n, listLocalFlows as o, buildPendingFlowUpdate as r, saveLocalFlow as s, buildLocalFlow as t };
