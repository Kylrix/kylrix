import { It as createLocalStore } from "./router-CiT7hlJn.js";
// src/lib/offline/form-store.ts
var store = createLocalStore("forms");
async function listLocalForms() {
	return (await store.list()).sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
}
async function getLocalForm(id) {
	return (await store.list()).find((row) => row.id === id) ?? null;
}
async function saveLocalForm(form) {
	await store.save(form);
}
async function deleteLocalForm(id) {
	await store.remove(id);
}
async function restoreLocalForm(id) {
	const row = await getLocalForm(id);
	if (!row?.pendingDelete) return;
	if (row.pendingAction) await store.save({
		...row,
		pendingDelete: void 0
	});
	else await store.remove(id);
}
function buildLocalForm(input) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	return {
		id: crypto.randomUUID(),
		title: input.title.trim().slice(0, 200),
		description: String(input.description ?? "").slice(0, 2e4),
		isPublished: false,
		isClosed: false,
		status: "draft",
		workspaceId: input.workspaceId ?? null,
		fieldCount: input.fields.length,
		responseCount: 0,
		createdAt: now,
		updatedAt: now,
		localOnly: true,
		fields: input.fields,
		pendingAction: "create"
	};
}
function buildPendingFormUpdate(form, patch) {
	const detailFields = patch.detailFields ?? form.fields;
	return {
		...form,
		...patch,
		fields: detailFields.map((field) => field.label),
		detailFields,
		fieldCount: detailFields.length,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingAction: form.localOnly && form.pendingAction === "create" ? "create" : "update"
	};
}
function buildPendingFormDelete(form) {
	return {
		...form,
		localOnly: true,
		pendingDelete: true,
		fields: []
	};
}
export { getLocalForm as a, saveLocalForm as c, deleteLocalForm as i, buildPendingFormDelete as n, listLocalForms as o, buildPendingFormUpdate as r, restoreLocalForm as s, buildLocalForm as t };
