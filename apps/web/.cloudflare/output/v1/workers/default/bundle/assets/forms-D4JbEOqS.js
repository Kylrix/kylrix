import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { at as eq, b as formResponses, et as workspaceObjects, it as and, lt as inArray, rt as desc, t as db, vt as or, x as forms } from "./client-BTpqLAng.js";
import { K as count, n as auth } from "./auth-Yf8khZfg.js";
import { f as myWorkspaceIds, r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
import { pn as emitFlowEvent } from "./api-v1-zb3c3I23.js";
// src/server/forms.ts?tss-serverfn-split
var LIST_LIMIT = 200;
function countFields(fields, schemaJson) {
	for (const raw of [fields, schemaJson]) {
		if (!raw) continue;
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return parsed.length;
			if (parsed && typeof parsed === "object" && "fields" in parsed) {
				const inner = parsed.fields;
				if (Array.isArray(inner)) return inner.length;
			}
		} catch {
			continue;
		}
	}
	return 0;
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
async function canEditForm(userId, formId) {
	const form = (await db.select({ workspaceId: forms.workspaceId }).from(forms).where(eq(forms.id, formId)).limit(1)).at(0);
	if (!form) return false;
	if (!form.workspaceId) return false;
	return canWriteToWorkspace(userId, form.workspaceId);
}
var listForms_createServerFn_handler = createServerRpc({
	id: "23a2de3a9e8259a3085feb03736ebcecd147e2046ac3ff88a58dd1950fada9e9",
	name: "listForms",
	filename: "src/server/forms.ts"
}, (opts) => listForms.__executeServer(opts));
var listForms = createServerFn({ method: "GET" }).handler(listForms_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(forms.userId, userId), inArray(forms.workspaceId, wsIds)) : eq(forms.userId, userId);
	const rows = await db.select({
		id: forms.id,
		title: forms.title,
		description: forms.description,
		fields: forms.fields,
		schemaJson: forms.schemaJson,
		isPublished: forms.isPublished,
		isClosed: forms.isClosed,
		status: forms.status,
		workspaceId: forms.workspaceId,
		createdAt: forms.createdAt,
		updatedAt: forms.updatedAt
	}).from(forms).where(and(scope, eq(forms.isTrash, false))).orderBy(desc(forms.updatedAt)).limit(LIST_LIMIT);
	const ids = rows.map((row) => row.id);
	const counts = /* @__PURE__ */ new Map();
	if (ids.length > 0) {
		const grouped = await db.select({
			formId: formResponses.formId,
			total: count()
		}).from(formResponses).where(inArray(formResponses.formId, ids)).groupBy(formResponses.formId);
		for (const entry of grouped) counts.set(entry.formId, Number(entry.total));
	}
	return rows.map((row) => ({
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		isPublished: Boolean(row.isPublished),
		isClosed: Boolean(row.isClosed),
		status: row.status,
		workspaceId: row.workspaceId,
		fieldCount: countFields(row.fields, row.schemaJson),
		responseCount: counts.get(row.id) ?? 0,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
});
var createForm_createServerFn_handler = createServerRpc({
	id: "647edbef7abe6fcf13c09ad0fab6ce61451a88fd39c46c52229dc76a5ca936be",
	name: "createForm",
	filename: "src/server/forms.ts"
}, (opts) => createForm.__executeServer(opts));
var createForm = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	title: String(input.title ?? "").trim().slice(0, 200),
	description: String(input.description ?? "").trim().slice(0, 2e3),
	fields: Array.isArray(input.fields) ? input.fields.map((label) => String(label).trim().slice(0, 200)).filter(Boolean).slice(0, 50) : [],
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createForm_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create a form");
	if (!data.title) throw new Error("Give the form a title");
	if (data.fields.length === 0) throw new Error("Add at least one question");
	if (data.workspaceId) {
		if (!await canWriteToWorkspace(userId, data.workspaceId)) throw new Error("You do not have access to that workspace");
	}
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const existing = (data.id ? await db.select({
		userId: forms.userId,
		isPublished: forms.isPublished,
		isClosed: forms.isClosed,
		status: forms.status,
		createdAt: forms.createdAt,
		fields: forms.fields,
		schemaJson: forms.schemaJson
	}).from(forms).where(eq(forms.id, data.id)).limit(1) : []).at(0);
	if (existing && existing.userId !== userId) throw new Error("Form not found");
	const id = existing ? data.id : crypto.randomUUID();
	const fields = data.fields.map((label) => ({
		id: crypto.randomUUID(),
		label,
		type: "text",
		required: false
	}));
	if (existing) await db.update(forms).set({
		title: data.title,
		description: data.description,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		updatedAt: now
	}).where(eq(forms.id, id));
	else await db.insert(forms).values({
		id,
		userId,
		title: data.title,
		description: data.description,
		fields: JSON.stringify(fields),
		schemaJson: JSON.stringify({ fields }),
		isPublic: false,
		isPublished: false,
		isClosed: false,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		status: "draft",
		isTrash: false,
		createdAt: now,
		updatedAt: now
	});
	if (data.workspaceId) {
		if (!(await db.select({ id: workspaceObjects.id }).from(workspaceObjects).where(and(eq(workspaceObjects.workspaceId, data.workspaceId), eq(workspaceObjects.entityKind, "form"), eq(workspaceObjects.entityId, id))).limit(1)).at(0)) await db.insert(workspaceObjects).values({
			id: crypto.randomUUID(),
			workspaceId: data.workspaceId,
			entityKind: "form",
			entityId: id,
			userId,
			createdAt: now
		});
	}
	const form = {
		id,
		title: data.title,
		description: data.description,
		isPublished: Boolean(existing?.isPublished),
		isClosed: Boolean(existing?.isClosed),
		status: existing?.status ?? "draft",
		workspaceId: data.workspaceId,
		fieldCount: existing ? countFields(existing.fields, existing.schemaJson) : fields.length,
		responseCount: 0,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now
	};
	emitFlowEvent("web", userId, "form", existing ? "updated" : "created", id, form, data.workspaceId);
	return form;
});
function parseFields(fields, schemaJson) {
	for (const raw of [fields, schemaJson]) {
		if (!raw) continue;
		try {
			const parsed = JSON.parse(raw);
			const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && "fields" in parsed ? parsed.fields : null;
			if (!Array.isArray(list)) continue;
			return list.filter((entry) => Boolean(entry) && typeof entry === "object").map((entry) => ({
				id: String(entry.id ?? ""),
				label: String(entry.label ?? "Question"),
				type: String(entry.type ?? "text"),
				required: Boolean(entry.required),
				options: Array.isArray(entry.options) ? entry.options.filter((option) => typeof option === "string") : []
			}));
		} catch {
			continue;
		}
	}
	return [];
}
var getFormDetail_createServerFn_handler = createServerRpc({
	id: "5a656dd0e909d10ad8ea79883b71f5f879d7674253532e5ddb9933e42c035285",
	name: "getFormDetail",
	filename: "src/server/forms.ts"
}, (opts) => getFormDetail.__executeServer(opts));
var getFormDetail = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getFormDetail_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(forms.userId, userId), inArray(forms.workspaceId, wsIds)) : eq(forms.userId, userId);
	const row = (await db.select().from(forms).where(and(eq(forms.id, data.id), scope, eq(forms.isTrash, false))).limit(1)).at(0);
	if (!row) return null;
	const [{ total }] = await db.select({ total: count() }).from(formResponses).where(eq(formResponses.formId, row.id));
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		isPublished: Boolean(row.isPublished),
		isClosed: Boolean(row.isClosed),
		status: row.status,
		workspaceId: row.workspaceId,
		fieldCount: countFields(row.fields, row.schemaJson),
		responseCount: Number(total),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		fields: parseFields(row.fields, row.schemaJson)
	};
});
var listFormResponses_createServerFn_handler = createServerRpc({
	id: "c9fa868f9374e7c41f19dcc02dc0f52c034f48d37a20e526c3629e5aba7e417b",
	name: "listFormResponses",
	filename: "src/server/forms.ts"
}, (opts) => listFormResponses.__executeServer(opts));
var listFormResponses = createServerFn({ method: "GET" }).validator((input) => ({ formId: String(input.formId) })).handler(listFormResponses_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return [];
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(forms.userId, userId), inArray(forms.workspaceId, wsIds)) : eq(forms.userId, userId);
	if ((await db.select({ id: forms.id }).from(forms).where(and(eq(forms.id, data.formId), scope)).limit(1)).length === 0) return [];
	return (await db.select({
		id: formResponses.id,
		dataJson: formResponses.dataJson,
		createdAt: formResponses.createdAt
	}).from(formResponses).where(eq(formResponses.formId, data.formId)).orderBy(desc(formResponses.createdAt)).limit(200)).map((row) => ({
		id: row.id,
		createdAt: row.createdAt,
		answers: parseAnswers(row.dataJson)
	}));
});
function parseAnswers(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
		const answers = {};
		for (const [key, value] of Object.entries(parsed)) if (typeof value === "string") answers[key] = value;
		else if (typeof value === "number" || typeof value === "boolean") answers[key] = String(value);
		else if (Array.isArray(value)) answers[key] = value.map((v) => String(v)).join(", ");
		else if (value && typeof value === "object") answers[key] = JSON.stringify(value);
		return answers;
	} catch {
		return {};
	}
}
var deleteForm_createServerFn_handler = createServerRpc({
	id: "b7abc6f5d91129576aceff6c8f061786632429a8c20bd1dae445a7b0ad906f72",
	name: "deleteForm",
	filename: "src/server/forms.ts"
}, (opts) => deleteForm.__executeServer(opts));
var deleteForm = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteForm_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete a form");
	const rows = await db.select({
		userId: forms.userId,
		workspaceId: forms.workspaceId
	}).from(forms).where(eq(forms.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Form not found");
	if (rows[0].userId !== userId && !await canEditForm(userId, data.id)) throw new Error("You do not have access to this form");
	await db.update(forms).set({
		isTrash: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(forms.id, data.id));
	emitFlowEvent("web", userId, "form", "deleted", data.id, {
		id: data.id,
		isTrash: true
	}, rows[0].workspaceId);
	return { id: data.id };
});
var setFormPublished_createServerFn_handler = createServerRpc({
	id: "f290221b4b87c46893d8d4bc11dadb1a9329cf5ab3b066cbba645974d903efdc",
	name: "setFormPublished",
	filename: "src/server/forms.ts"
}, (opts) => setFormPublished.__executeServer(opts));
var setFormPublished = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	published: Boolean(input.published)
})).handler(setFormPublished_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to publish a form");
	const rows = await db.select({ userId: forms.userId }).from(forms).where(eq(forms.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Form not found");
	if (rows[0].userId !== userId && !await canEditForm(userId, data.id)) throw new Error("You do not have access to this form");
	await db.update(forms).set({
		isPublished: data.published,
		isPublic: data.published,
		status: data.published ? "published" : "draft",
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(forms.id, data.id));
	return {
		id: data.id,
		published: data.published
	};
});
var FIELD_TYPES = /* @__PURE__ */ new Set([
	"text",
	"textarea",
	"long_text",
	"email",
	"number",
	"select",
	"radio",
	"checkbox"
]);
var updateForm_createServerFn_handler = createServerRpc({
	id: "f2da8f36490cc20a7c28a0f97d0cdc3f1cbf14fa14bc0079a28ae484ffacf464",
	name: "updateForm",
	filename: "src/server/forms.ts"
}, (opts) => updateForm.__executeServer(opts));
var updateForm = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: String(input.title).trim().slice(0, 200),
	description: String(input.description ?? "").trim().slice(0, 2e3),
	fields: Array.isArray(input.fields) ? input.fields.map((field) => ({
		id: field.id ? String(field.id) : "",
		label: String(field.label).trim().slice(0, 200),
		type: FIELD_TYPES.has(String(field.type)) ? String(field.type) : "text",
		required: Boolean(field.required),
		options: Array.isArray(field.options) ? field.options.map((option) => String(option).trim().slice(0, 200)).filter(Boolean).slice(0, 20) : []
	})).filter((field) => field.label).slice(0, 50) : []
})).handler(updateForm_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to edit a form");
	const rows = await db.select({
		userId: forms.userId,
		workspaceId: forms.workspaceId
	}).from(forms).where(eq(forms.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Form not found");
	if (rows[0].userId !== userId && !await canEditForm(userId, data.id)) throw new Error("You do not have access to this form");
	if (!data.title) throw new Error("Give the form a title");
	if (data.fields.length === 0) throw new Error("Add at least one question");
	const fields = data.fields.map((field) => ({
		...field,
		id: field.id || crypto.randomUUID()
	}));
	await db.update(forms).set({
		title: data.title,
		description: data.description,
		fields: JSON.stringify(fields),
		schemaJson: JSON.stringify({ fields }),
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(forms.id, data.id));
	emitFlowEvent("web", userId, "form", "updated", data.id, {
		id: data.id,
		title: data.title
	}, rows[0].workspaceId);
	return { id: data.id };
});
var setFormClosed_createServerFn_handler = createServerRpc({
	id: "9cd1b4cb439324b4c3b09f8bd8f7a505aae5da9027f1f222ba5252933f0ed945",
	name: "setFormClosed",
	filename: "src/server/forms.ts"
}, (opts) => setFormClosed.__executeServer(opts));
var setFormClosed = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	closed: Boolean(input.closed)
})).handler(setFormClosed_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to change this form");
	const rows = await db.select({
		userId: forms.userId,
		isPublished: forms.isPublished
	}).from(forms).where(eq(forms.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Form not found");
	if (rows[0].userId !== userId && !await canEditForm(userId, data.id)) throw new Error("You do not have access to this form");
	await db.update(forms).set({
		isClosed: data.closed,
		status: data.closed ? "closed" : rows[0].isPublished ? "published" : "draft",
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(forms.id, data.id));
	return {
		id: data.id,
		closed: data.closed
	};
});
var getPublicForm_createServerFn_handler = createServerRpc({
	id: "e2948fe31972109f6dc2cbf107e3b144b30178bc09fb7c05d3dc75ac816fd6ba",
	name: "getPublicForm",
	filename: "src/server/forms.ts"
}, (opts) => getPublicForm.__executeServer(opts));
var getPublicForm = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicForm_createServerFn_handler, async ({ data }) => {
	const row = (await db.select().from(forms).where(and(eq(forms.id, data.id), eq(forms.isTrash, false))).limit(1)).at(0);
	if (!row || !row.isPublic && !row.isPublished) return null;
	return {
		id: row.id,
		title: row.title || "Untitled form",
		description: row.description ?? "",
		isClosed: Boolean(row.isClosed),
		fields: parseFields(row.fields, row.schemaJson)
	};
});
var submitFormResponse_createServerFn_handler = createServerRpc({
	id: "e05a463582f1126da2fe194ebc7878668b32c7238cf37b0a9b5fd10afa8c5b1f",
	name: "submitFormResponse",
	filename: "src/server/forms.ts"
}, (opts) => submitFormResponse.__executeServer(opts));
var submitFormResponse = createServerFn({ method: "POST" }).validator((input) => ({
	formId: String(input.formId),
	answers: input.answers && typeof input.answers === "object" ? Object.fromEntries(Object.entries(input.answers).map(([key, value]) => [String(key), String(value).slice(0, 5e3)]).filter(([, value]) => value.trim().length > 0)) : {}
})).handler(submitFormResponse_createServerFn_handler, async ({ data }) => {
	const form = (await db.select({
		fields: forms.fields,
		schemaJson: forms.schemaJson,
		isPublic: forms.isPublic,
		isPublished: forms.isPublished,
		isClosed: forms.isClosed,
		isTrash: forms.isTrash
	}).from(forms).where(eq(forms.id, data.formId)).limit(1)).at(0);
	if (!form || form.isTrash) throw new Error("Form not found");
	if (!form.isPublic && !form.isPublished) throw new Error("This form is not open");
	if (form.isClosed) throw new Error("This form is closed");
	const missing = parseFields(form.fields, form.schemaJson).filter((field) => field.required && !data.answers[field.id]);
	if (missing.length > 0) throw new Error(`Please answer: ${missing.map((field) => field.label).join(", ")}`);
	const userId = await currentUserId();
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(formResponses).values({
		id: crypto.randomUUID(),
		formId: data.formId,
		respondentId: userId,
		dataJson: JSON.stringify(data.answers),
		createdAt: now
	});
	return { ok: true };
});
export { createForm_createServerFn_handler, deleteForm_createServerFn_handler, getFormDetail_createServerFn_handler, getPublicForm_createServerFn_handler, listFormResponses_createServerFn_handler, listForms_createServerFn_handler, setFormClosed_createServerFn_handler, setFormPublished_createServerFn_handler, submitFormResponse_createServerFn_handler, updateForm_createServerFn_handler };
