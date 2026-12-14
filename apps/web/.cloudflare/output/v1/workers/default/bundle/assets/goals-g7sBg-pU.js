import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { S as goals, at as eq, et as workspaceObjects, it as and, lt as inArray, rt as desc, t as db, vt as or } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { f as myWorkspaceIds, r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
import { an as setGoalReminderEnabled$1, pn as emitFlowEvent, rn as isReminderEnabled, sn as syncGoalReminder } from "./api-v1-zb3c3I23.js";
// src/server/goals.ts?tss-serverfn-split
var LIST_LIMIT = 300;
var STATUSES = [
	"todo",
	"in_progress",
	"done",
	"blocked"
];
function parseTags(raw) {
	if (!raw) return [];
	try {
		const value = JSON.parse(raw);
		return Array.isArray(value) ? value.filter((tag) => typeof tag === "string") : [];
	} catch {
		return [];
	}
}
function parseIsPublic(raw) {
	if (!raw) return false;
	try {
		const value = JSON.parse(raw);
		return Boolean(value && typeof value === "object" && value.isPublic === true);
	} catch {
		return false;
	}
}
function normalizeStatus(value) {
	return STATUSES.includes(value) ? value : "todo";
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var listGoals_createServerFn_handler = createServerRpc({
	id: "feea31275972864f295a6eae89176feaf7d693d2fd0a2b5cb32fc7cba2cdfe61",
	name: "listGoals",
	filename: "src/server/goals.ts"
}, (opts) => listGoals.__executeServer(opts));
var listGoals = createServerFn({ method: "GET" }).handler(listGoals_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(goals.userId, userId), inArray(goals.workspaceId, wsIds)) : eq(goals.userId, userId);
	return (await db.select({
		id: goals.id,
		title: goals.title,
		description: goals.description,
		status: goals.status,
		priority: goals.priority,
		dueDate: goals.dueDate,
		completedAt: goals.completedAt,
		workspaceId: goals.workspaceId,
		tags: goals.tags,
		metadata: goals.metadata,
		createdAt: goals.createdAt,
		updatedAt: goals.updatedAt
	}).from(goals).where(and(scope, eq(goals.isTrashed, false))).orderBy(desc(goals.updatedAt)).limit(LIST_LIMIT)).map((row) => ({
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		status: normalizeStatus(row.status),
		priority: row.priority ?? "medium",
		dueDate: row.dueDate,
		completedAt: row.completedAt,
		workspaceId: row.workspaceId,
		tags: parseTags(row.tags),
		isPublic: parseIsPublic(row.metadata),
		reminderEnabled: isReminderEnabled(row.metadata),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
});
var createGoal_createServerFn_handler = createServerRpc({
	id: "568eef40a6e56ea7726b8e3d4dfe4fbbd8ae0302e03a11ebc728baef63b540ae",
	name: "createGoal",
	filename: "src/server/goals.ts"
}, (opts) => createGoal.__executeServer(opts));
var createGoal = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	title: String(input.title ?? "").trim().slice(0, 206),
	description: String(input.description ?? "").slice(0, 2e4),
	status: normalizeStatus(String(input.status ?? "todo")),
	priority: [
		"low",
		"medium",
		"high"
	].includes(String(input.priority)) ? String(input.priority) : "medium",
	dueDate: input.dueDate ? String(input.dueDate) : null,
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : [],
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createGoal_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create a goal");
	if (!data.title) throw new Error("Give the goal a title");
	if (data.workspaceId && !await canWriteToWorkspace(userId, data.workspaceId)) throw new Error("You do not have access to that workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const existing = (data.id ? await db.select({
		userId: goals.userId,
		completedAt: goals.completedAt,
		createdAt: goals.createdAt
	}).from(goals).where(eq(goals.id, data.id)).limit(1) : []).at(0);
	if (existing && existing.userId !== userId) throw new Error("Goal not found");
	const id = existing ? data.id : crypto.randomUUID();
	const completedAt = data.status === "done" ? existing?.completedAt ?? now : null;
	const tags = JSON.stringify(data.tags);
	if (existing) await db.update(goals).set({
		title: data.title,
		description: data.description,
		status: data.status,
		priority: data.priority,
		dueDate: data.dueDate,
		completedAt,
		tags,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		updatedAt: now
	}).where(eq(goals.id, id));
	else await db.insert(goals).values({
		id,
		userId,
		title: data.title,
		description: data.description,
		status: data.status,
		priority: data.priority,
		dueDate: data.dueDate,
		completedAt,
		tags,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		createdAt: now,
		updatedAt: now
	});
	if (data.workspaceId) {
		if (!(await db.select({ id: workspaceObjects.id }).from(workspaceObjects).where(and(eq(workspaceObjects.workspaceId, data.workspaceId), eq(workspaceObjects.entityKind, "goal"), eq(workspaceObjects.entityId, id))).limit(1)).at(0)) await db.insert(workspaceObjects).values({
			id: crypto.randomUUID(),
			workspaceId: data.workspaceId,
			entityKind: "goal",
			entityId: id,
			userId,
			createdAt: now
		});
	}
	await syncGoalReminder(userId, id);
	emitFlowEvent("web", userId, "goal", existing ? "updated" : "created", id, {
		id,
		title: data.title,
		status: data.status,
		workspaceId: data.workspaceId
	}, data.workspaceId);
	return {
		id,
		title: data.title,
		description: data.description,
		status: data.status,
		priority: data.priority,
		dueDate: data.dueDate,
		completedAt,
		workspaceId: data.workspaceId,
		tags: data.tags,
		isPublic: false,
		reminderEnabled: true,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now
	};
});
async function canEditGoal(userId, goalId) {
	const goal = (await db.select({ workspaceId: goals.workspaceId }).from(goals).where(eq(goals.id, goalId)).limit(1)).at(0);
	if (!goal) return false;
	if (!goal.workspaceId) return false;
	return canWriteToWorkspace(userId, goal.workspaceId);
}
var updateGoalStatus_createServerFn_handler = createServerRpc({
	id: "052c715616e0e371de6f35a1a7d5d6da00c9f2fd93e5779d45f384e6fafad3d0",
	name: "updateGoalStatus",
	filename: "src/server/goals.ts"
}, (opts) => updateGoalStatus.__executeServer(opts));
var updateGoalStatus = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	status: normalizeStatus(String(input.status))
})).handler(updateGoalStatus_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update a goal");
	const rows = await db.select({
		userId: goals.userId,
		workspaceId: goals.workspaceId
	}).from(goals).where(eq(goals.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Goal not found");
	if (rows[0].userId !== userId && !await canEditGoal(userId, data.id)) throw new Error("You do not have access to this goal");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.update(goals).set({
		status: data.status,
		completedAt: data.status === "done" ? now : null,
		updatedAt: now
	}).where(eq(goals.id, data.id));
	await syncGoalReminder(userId, data.id);
	emitFlowEvent("web", userId, "goal", "updated", data.id, {
		id: data.id,
		status: data.status
	}, rows[0].workspaceId);
	return {
		id: data.id,
		status: data.status
	};
});
var deleteGoal_createServerFn_handler = createServerRpc({
	id: "bd1ca7c2da8c827edaef554343b258e23ad92149049aa6e1c497595f64ea24c1",
	name: "deleteGoal",
	filename: "src/server/goals.ts"
}, (opts) => deleteGoal.__executeServer(opts));
var deleteGoal = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteGoal_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete a goal");
	const rows = await db.select({
		userId: goals.userId,
		workspaceId: goals.workspaceId
	}).from(goals).where(eq(goals.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Goal not found");
	if (rows[0].userId !== userId && !await canEditGoal(userId, data.id)) throw new Error("You do not have access to this goal");
	await db.update(goals).set({
		isTrashed: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(goals.id, data.id));
	await syncGoalReminder(userId, data.id);
	emitFlowEvent("web", userId, "goal", "deleted", data.id, {
		id: data.id,
		isTrashed: true
	}, rows[0].workspaceId);
	return { id: data.id };
});
var getGoal_createServerFn_handler = createServerRpc({
	id: "11e699678da430735b869a11bdb1cfc7b9248cded4459aed3c79c03f46b41e22",
	name: "getGoal",
	filename: "src/server/goals.ts"
}, (opts) => getGoal.__executeServer(opts));
var getGoal = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getGoal_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(goals.userId, userId), inArray(goals.workspaceId, wsIds)) : eq(goals.userId, userId);
	const row = (await db.select({
		id: goals.id,
		title: goals.title,
		description: goals.description,
		status: goals.status,
		priority: goals.priority,
		dueDate: goals.dueDate,
		completedAt: goals.completedAt,
		workspaceId: goals.workspaceId,
		tags: goals.tags,
		metadata: goals.metadata,
		createdAt: goals.createdAt,
		updatedAt: goals.updatedAt
	}).from(goals).where(and(eq(goals.id, data.id), scope, eq(goals.isTrashed, false))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		status: normalizeStatus(row.status),
		priority: row.priority ?? "medium",
		dueDate: row.dueDate,
		completedAt: row.completedAt,
		workspaceId: row.workspaceId,
		tags: parseTags(row.tags),
		isPublic: row.metadata ? JSON.parse(row.metadata).isPublic === true : false,
		reminderEnabled: isReminderEnabled(row.metadata),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
});
var updateGoal_createServerFn_handler = createServerRpc({
	id: "8a40882b6175d83ffe8f645d867096f09a3524662a757eea5633383b00f2f91e",
	name: "updateGoal",
	filename: "src/server/goals.ts"
}, (opts) => updateGoal.__executeServer(opts));
var updateGoal = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? void 0 : String(input.title).trim().slice(0, 206),
	description: input.description === void 0 ? void 0 : String(input.description).slice(0, 2e4),
	priority: input.priority === void 0 ? void 0 : [
		"low",
		"medium",
		"high"
	].includes(String(input.priority)) ? String(input.priority) : "medium",
	dueDate: input.dueDate === void 0 ? void 0 : input.dueDate ? String(input.dueDate) : null,
	status: input.status === void 0 ? void 0 : normalizeStatus(String(input.status)),
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : void 0
})).handler(updateGoal_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update a goal");
	const rows = await db.select({
		userId: goals.userId,
		workspaceId: goals.workspaceId
	}).from(goals).where(eq(goals.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Goal not found");
	if (rows[0].userId !== userId && !await canEditGoal(userId, data.id)) throw new Error("You do not have access to this goal");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const patch = { updatedAt: now };
	if (data.title !== void 0 && data.title) patch.title = data.title;
	if (data.description !== void 0) patch.description = data.description;
	if (data.priority !== void 0) patch.priority = data.priority;
	if (data.dueDate !== void 0) patch.dueDate = data.dueDate;
	if (data.tags !== void 0) patch.tags = JSON.stringify(data.tags);
	if (data.status !== void 0) {
		patch.status = data.status;
		patch.completedAt = data.status === "done" ? now : null;
	}
	await db.update(goals).set(patch).where(eq(goals.id, data.id));
	await syncGoalReminder(userId, data.id);
	emitFlowEvent("web", userId, "goal", "updated", data.id, {
		id: data.id,
		...patch
	}, rows[0].workspaceId);
	return { id: data.id };
});
var setGoalPublic_createServerFn_handler = createServerRpc({
	id: "3c411d76801671c6f53d639662c35d41206168e0c73cfd6876d4b9e0841ed69b",
	name: "setGoalPublic",
	filename: "src/server/goals.ts"
}, (opts) => setGoalPublic.__executeServer(opts));
var setGoalPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: Boolean(input.isPublic)
})).handler(setGoalPublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share a goal");
	const rows = await db.select({
		metadata: goals.metadata,
		userId: goals.userId
	}).from(goals).where(eq(goals.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Goal not found");
	if (rows[0].userId !== userId && !await canEditGoal(userId, data.id)) throw new Error("You do not have access to this goal");
	let metadata = {};
	try {
		const parsed = JSON.parse(rows[0].metadata ?? "{}");
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) metadata = parsed;
	} catch {
		metadata = {};
	}
	metadata.isPublic = data.isPublic;
	await db.update(goals).set({
		metadata: JSON.stringify(metadata),
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(goals.id, data.id));
	return {
		id: data.id,
		isPublic: data.isPublic
	};
});
var getPublicGoal_createServerFn_handler = createServerRpc({
	id: "a7f686a1656a8e04ab11875ee619daeaaaa37d1051c98e90691c6a768987a770",
	name: "getPublicGoal",
	filename: "src/server/goals.ts"
}, (opts) => getPublicGoal.__executeServer(opts));
var getPublicGoal = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicGoal_createServerFn_handler, async ({ data }) => {
	const row = (await db.select({
		id: goals.id,
		title: goals.title,
		description: goals.description,
		status: goals.status,
		priority: goals.priority,
		dueDate: goals.dueDate,
		tags: goals.tags,
		metadata: goals.metadata
	}).from(goals).where(and(eq(goals.id, data.id), eq(goals.isTrashed, false))).limit(1)).at(0);
	if (!row || !parseIsPublic(row.metadata)) return null;
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		status: normalizeStatus(row.status),
		priority: row.priority ?? "medium",
		dueDate: row.dueDate,
		tags: parseTags(row.tags)
	};
});
var setGoalReminderEnabled_createServerFn_handler = createServerRpc({
	id: "5f9c69823a405da33b340186ba03d8a659e7df18f1bd320056e779c2c3de7b53",
	name: "setGoalReminderEnabled",
	filename: "src/server/goals.ts"
}, (opts) => setGoalReminderEnabled.__executeServer(opts));
var setGoalReminderEnabled = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	enabled: input.enabled === true
})).handler(setGoalReminderEnabled_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to change this goal reminder");
	const rows = await db.select({ userId: goals.userId }).from(goals).where(eq(goals.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Goal not found");
	if (rows[0].userId !== userId && !await canEditGoal(userId, data.id)) throw new Error("You do not have access to this goal");
	await setGoalReminderEnabled$1(userId, data.id, data.enabled);
	return {
		id: data.id,
		reminderEnabled: data.enabled
	};
});
export { createGoal_createServerFn_handler, deleteGoal_createServerFn_handler, getGoal_createServerFn_handler, getPublicGoal_createServerFn_handler, listGoals_createServerFn_handler, setGoalPublic_createServerFn_handler, setGoalReminderEnabled_createServerFn_handler, updateGoalStatus_createServerFn_handler, updateGoal_createServerFn_handler };
