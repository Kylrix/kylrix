import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { C as ideas, at as eq, et as workspaceObjects, it as and, lt as inArray, rt as desc, t as db, vt as or } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { f as myWorkspaceIds, r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
import { pn as emitFlowEvent } from "./api-v1-zb3c3I23.js";
// src/server/ideas.ts?tss-serverfn-split
var LIST_LIMIT = 200;
function parseTags(raw) {
	if (!raw) return [];
	try {
		const value = JSON.parse(raw);
		return Array.isArray(value) ? value.filter((tag) => typeof tag === "string") : [];
	} catch {
		return [];
	}
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var listIdeas_createServerFn_handler = createServerRpc({
	id: "c0a3bf50fc82c89c211a7ba1ff56d47be2fae023f727d5f75c12017e592229d1",
	name: "listIdeas",
	filename: "src/server/ideas.ts"
}, (opts) => listIdeas.__executeServer(opts));
var listIdeas = createServerFn({ method: "GET" }).handler(listIdeas_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds)) : eq(ideas.userId, userId);
	return (await db.select({
		id: ideas.id,
		title: ideas.title,
		content: ideas.content,
		summary: ideas.summary,
		tags: ideas.tags,
		isPinned: ideas.isPinned,
		isLocked: ideas.isLocked,
		isEncrypted: ideas.isEncrypted,
		isPublished: ideas.isPublished,
		workspaceId: ideas.workspaceId,
		createdAt: ideas.createdAt,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(scope, eq(ideas.isTrashed, false))).orderBy(desc(ideas.isPinned), desc(ideas.updatedAt)).limit(LIST_LIMIT)).map((row) => ({
		id: row.id,
		title: row.title,
		content: row.content,
		summary: row.summary,
		tags: parseTags(row.tags),
		isPinned: Boolean(row.isPinned),
		isLocked: Boolean(row.isLocked),
		isEncrypted: Boolean(row.isEncrypted),
		isPublic: Boolean(row.isPublished),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
});
var createIdea_createServerFn_handler = createServerRpc({
	id: "1c30d1a6012d8fda46e17762bbac76a109435653aa6fa78241562125041aa8a2",
	name: "createIdea",
	filename: "src/server/ideas.ts"
}, (opts) => createIdea.__executeServer(opts));
var createIdea = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	title: String(input.title ?? "").trim().slice(0, 206),
	content: String(input.content ?? "").slice(0, 2e5),
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : [],
	isPinned: Boolean(input.isPinned),
	isPublic: Boolean(input.isPublic),
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createIdea_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create an idea");
	if (!data.title && !data.content.trim()) throw new Error("Add a title or some content first");
	if (data.workspaceId && !await canWriteToWorkspace(userId, data.workspaceId)) throw new Error("You do not have access to that workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const title = data.title || data.content.trim().split("\n")[0].slice(0, 206);
	const tags = JSON.stringify(data.tags);
	const existing = (data.id ? await db.select({
		userId: ideas.userId,
		createdAt: ideas.createdAt
	}).from(ideas).where(eq(ideas.id, data.id)).limit(1) : []).at(0);
	if (existing && existing.userId !== userId) throw new Error("Idea not found");
	const id = existing ? data.id : crypto.randomUUID();
	if (existing) await db.update(ideas).set({
		title,
		content: data.content,
		tags,
		isPinned: data.isPinned,
		isPublic: data.isPublic,
		isPublished: data.isPublic,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		updatedAt: now
	}).where(eq(ideas.id, id));
	else await db.insert(ideas).values({
		id,
		userId,
		title,
		content: data.content,
		tags,
		isPinned: data.isPinned,
		isPublic: data.isPublic,
		isPublished: data.isPublic,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		createdAt: now,
		updatedAt: now
	});
	if (data.workspaceId) {
		if (!(await db.select({ id: workspaceObjects.id }).from(workspaceObjects).where(and(eq(workspaceObjects.workspaceId, data.workspaceId), eq(workspaceObjects.entityKind, "note"), eq(workspaceObjects.entityId, id))).limit(1)).at(0)) await db.insert(workspaceObjects).values({
			id: crypto.randomUUID(),
			workspaceId: data.workspaceId,
			entityKind: "note",
			entityId: id,
			userId,
			createdAt: now
		});
	}
	const idea = {
		id,
		title,
		content: data.content,
		summary: null,
		tags: data.tags,
		isPinned: data.isPinned,
		isLocked: false,
		isEncrypted: false,
		isPublic: data.isPublic,
		workspaceId: data.workspaceId,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now
	};
	emitFlowEvent("web", userId, "note", existing ? "updated" : "created", id, idea, data.workspaceId);
	return idea;
});
var getIdea_createServerFn_handler = createServerRpc({
	id: "260b9684af88c3dabf26f2d6e56721325f9c4884031b5305e70a302707bdd49b",
	name: "getIdea",
	filename: "src/server/ideas.ts"
}, (opts) => getIdea.__executeServer(opts));
var getIdea = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getIdea_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds)) : eq(ideas.userId, userId);
	const row = (await db.select({
		id: ideas.id,
		title: ideas.title,
		content: ideas.content,
		summary: ideas.summary,
		tags: ideas.tags,
		isPinned: ideas.isPinned,
		isPublished: ideas.isPublished,
		isLocked: ideas.isLocked,
		isEncrypted: ideas.isEncrypted,
		workspaceId: ideas.workspaceId,
		createdAt: ideas.createdAt,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(eq(ideas.id, data.id), scope, eq(ideas.isTrashed, false))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		title: row.title,
		content: row.content,
		summary: row.summary,
		tags: parseTags(row.tags),
		isPinned: Boolean(row.isPinned),
		isPublic: Boolean(row.isPublished),
		isLocked: Boolean(row.isLocked),
		isEncrypted: Boolean(row.isEncrypted),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
});
var updateIdea_createServerFn_handler = createServerRpc({
	id: "80c8ceab835cc6574d962c7c50e472c8f44393d0d08032f2bd05f114b1ccde03",
	name: "updateIdea",
	filename: "src/server/ideas.ts"
}, (opts) => updateIdea.__executeServer(opts));
var updateIdea = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? void 0 : String(input.title).trim().slice(0, 206),
	content: input.content === void 0 ? void 0 : String(input.content).slice(0, 2e5),
	isPinned: input.isPinned,
	isPublic: input.isPublic,
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : void 0
})).handler(updateIdea_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update an idea");
	const existing = (await db.select({
		userId: ideas.userId,
		isEncrypted: ideas.isEncrypted,
		isLocked: ideas.isLocked,
		workspaceId: ideas.workspaceId
	}).from(ideas).where(eq(ideas.id, data.id)).limit(1)).at(0);
	if (!existing) throw new Error("Idea not found");
	if (!(existing.userId === userId || (existing.workspaceId ? await canWriteToWorkspace(userId, existing.workspaceId) : false))) throw new Error("You do not have access to this idea");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (data.isPinned !== void 0) patch.isPinned = data.isPinned;
	if (data.tags !== void 0) patch.tags = JSON.stringify(data.tags);
	if (data.isPublic !== void 0) {
		patch.isPublic = data.isPublic;
		patch.isPublished = data.isPublic;
	}
	if (!(Boolean(existing.isEncrypted) || Boolean(existing.isLocked))) {
		if (data.title !== void 0) patch.title = data.title;
		if (data.content !== void 0) patch.content = data.content;
	}
	await db.update(ideas).set(patch).where(eq(ideas.id, data.id));
	emitFlowEvent("web", userId, "note", "updated", data.id, {
		id: data.id,
		...patch
	}, existing.workspaceId);
	return { id: data.id };
});
var deleteIdea_createServerFn_handler = createServerRpc({
	id: "ddd299e9a7519bdde1a2258aa8eaebeda6e25addc09c9659f8640b1873d56f5c",
	name: "deleteIdea",
	filename: "src/server/ideas.ts"
}, (opts) => deleteIdea.__executeServer(opts));
var deleteIdea = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteIdea_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete an idea");
	if (!data.id) throw new Error("Missing idea id");
	const existing = (await db.select({
		userId: ideas.userId,
		workspaceId: ideas.workspaceId
	}).from(ideas).where(eq(ideas.id, data.id)).limit(1)).at(0);
	if (!existing) throw new Error("Idea not found");
	if (!(existing.userId === userId || (existing.workspaceId ? await canWriteToWorkspace(userId, existing.workspaceId) : false))) throw new Error("You do not have access to this idea");
	await db.update(ideas).set({
		isTrashed: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(ideas.id, data.id));
	emitFlowEvent("web", userId, "note", "deleted", data.id, {
		id: data.id,
		isTrashed: true
	}, existing.workspaceId);
	return { id: data.id };
});
export { createIdea_createServerFn_handler, deleteIdea_createServerFn_handler, getIdea_createServerFn_handler, listIdeas_createServerFn_handler, updateIdea_createServerFn_handler };
