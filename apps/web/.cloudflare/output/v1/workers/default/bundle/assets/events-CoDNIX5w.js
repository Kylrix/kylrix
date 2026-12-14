import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { at as eq, et as workspaceObjects, g as events, it as and, lt as inArray, nt as asc, t as db, vt as or } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { f as myWorkspaceIds, r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
import { in as setEventReminderEnabled$1, on as syncEventReminder, pn as emitFlowEvent, rn as isReminderEnabled } from "./api-v1-zb3c3I23.js";
// src/server/events.ts?tss-serverfn-split
var LIST_LIMIT = 300;
async function canEditEvent(userId, eventId) {
	const event = (await db.select({ workspaceId: events.workspaceId }).from(events).where(eq(events.id, eventId)).limit(1)).at(0);
	if (!event) return false;
	if (!event.workspaceId) return false;
	return canWriteToWorkspace(userId, event.workspaceId);
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var listEvents_createServerFn_handler = createServerRpc({
	id: "e22c8b25d34657d5894834d625ab06c171890d65f6cae7efe0e2d1afcea5e81e",
	name: "listEvents",
	filename: "src/server/events.ts"
}, (opts) => listEvents.__executeServer(opts));
var listEvents = createServerFn({ method: "GET" }).handler(listEvents_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(events.creatorId, userId), inArray(events.workspaceId, wsIds)) : eq(events.creatorId, userId);
	return (await db.select({
		id: events.id,
		title: events.title,
		description: events.description,
		startTime: events.startTime,
		endTime: events.endTime,
		location: events.location,
		meetingUrl: events.meetingUrl,
		isAllDay: events.isAllDay,
		isPublic: events.isPublic,
		workspaceId: events.workspaceId,
		status: events.status,
		metadata: events.metadata,
		createdAt: events.createdAt,
		updatedAt: events.updatedAt
	}).from(events).where(and(scope, eq(events.isDeleted, false), eq(events.isTrash, false))).orderBy(asc(events.startTime)).limit(LIST_LIMIT)).map((row) => ({
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		startTime: row.startTime,
		endTime: row.endTime,
		location: row.location,
		meetingUrl: row.meetingUrl,
		isAllDay: Boolean(row.isAllDay),
		isPublic: Boolean(row.isPublic),
		workspaceId: row.workspaceId,
		status: row.status,
		reminderEnabled: isReminderEnabled(row.metadata),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
});
var createEvent_createServerFn_handler = createServerRpc({
	id: "f70103f582c3b070f14c2efc9288c27699ab95d87bcb5e6bb8d780fb40eb46d5",
	name: "createEvent",
	filename: "src/server/events.ts"
}, (opts) => createEvent.__executeServer(opts));
var createEvent = createServerFn({ method: "POST" }).validator((input) => {
	const startTime = String(input.startTime ?? "");
	const endTime = String(input.endTime ?? "") || startTime;
	return {
		id: input.id ? String(input.id).slice(0, 64) : void 0,
		title: String(input.title ?? "").trim().slice(0, 206),
		description: String(input.description ?? "").slice(0, 2e4),
		startTime,
		endTime,
		location: input.location ? String(input.location).slice(0, 300) : null,
		meetingUrl: input.meetingUrl ? String(input.meetingUrl).slice(0, 500) : null,
		isAllDay: Boolean(input.isAllDay),
		workspaceId: input.workspaceId ? String(input.workspaceId) : null
	};
}).handler(createEvent_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create an event");
	if (!data.title) throw new Error("Give the event a title");
	if (!data.startTime || Number.isNaN(new Date(data.startTime).getTime())) throw new Error("Pick a valid start time");
	if (data.workspaceId && !await canWriteToWorkspace(userId, data.workspaceId)) throw new Error("You do not have access to that workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const existing = (data.id ? await db.select({
		creatorId: events.creatorId,
		isPublic: events.isPublic,
		createdAt: events.createdAt
	}).from(events).where(eq(events.id, data.id)).limit(1) : []).at(0);
	if (existing && existing.creatorId !== userId) throw new Error("Event not found");
	const id = existing ? data.id : crypto.randomUUID();
	if (existing) await db.update(events).set({
		title: data.title,
		description: data.description,
		startTime: data.startTime,
		endTime: data.endTime,
		location: data.location,
		meetingUrl: data.meetingUrl,
		isAllDay: data.isAllDay,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		updatedAt: now
	}).where(eq(events.id, id));
	else await db.insert(events).values({
		id,
		creatorId: userId,
		title: data.title,
		description: data.description,
		startTime: data.startTime,
		endTime: data.endTime,
		location: data.location,
		meetingUrl: data.meetingUrl,
		isAllDay: data.isAllDay,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		createdAt: now,
		updatedAt: now
	});
	if (data.workspaceId) {
		if (!(await db.select({ id: workspaceObjects.id }).from(workspaceObjects).where(and(eq(workspaceObjects.workspaceId, data.workspaceId), eq(workspaceObjects.entityKind, "event"), eq(workspaceObjects.entityId, id))).limit(1)).at(0)) await db.insert(workspaceObjects).values({
			id: crypto.randomUUID(),
			workspaceId: data.workspaceId,
			entityKind: "event",
			entityId: id,
			userId,
			createdAt: now
		});
	}
	await syncEventReminder(userId, id);
	emitFlowEvent("web", userId, "event", existing ? "updated" : "created", id, {
		id,
		title: data.title,
		startTime: data.startTime,
		workspaceId: data.workspaceId
	}, data.workspaceId);
	return {
		id,
		title: data.title,
		description: data.description,
		startTime: data.startTime,
		endTime: data.endTime,
		location: data.location,
		meetingUrl: data.meetingUrl,
		isAllDay: data.isAllDay,
		isPublic: Boolean(existing?.isPublic),
		workspaceId: data.workspaceId,
		status: null,
		reminderEnabled: true,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now
	};
});
var deleteEvent_createServerFn_handler = createServerRpc({
	id: "1d2bd040d34eaafe6e6cc9e6085541d02a2a0522a77b5defaf4d2a9e118c71d5",
	name: "deleteEvent",
	filename: "src/server/events.ts"
}, (opts) => deleteEvent.__executeServer(opts));
var deleteEvent = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteEvent_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete an event");
	const rows = await db.select({
		creatorId: events.creatorId,
		workspaceId: events.workspaceId
	}).from(events).where(eq(events.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Event not found");
	if (rows[0].creatorId !== userId && !await canEditEvent(userId, data.id)) throw new Error("You do not have access to this event");
	await db.update(events).set({
		isDeleted: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(events.id, data.id));
	await syncEventReminder(userId, data.id);
	emitFlowEvent("web", userId, "event", "deleted", data.id, {
		id: data.id,
		isDeleted: true
	}, rows[0].workspaceId);
	return { id: data.id };
});
var getEvent_createServerFn_handler = createServerRpc({
	id: "f409f00357e54e4b63bde9e2f0fa3ca6833b5c43ed50012a2d945540c7b76ab6",
	name: "getEvent",
	filename: "src/server/events.ts"
}, (opts) => getEvent.__executeServer(opts));
var getEvent = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getEvent_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(events.creatorId, userId), inArray(events.workspaceId, wsIds)) : eq(events.creatorId, userId);
	const row = (await db.select({
		id: events.id,
		title: events.title,
		description: events.description,
		startTime: events.startTime,
		endTime: events.endTime,
		location: events.location,
		meetingUrl: events.meetingUrl,
		isAllDay: events.isAllDay,
		isPublic: events.isPublic,
		workspaceId: events.workspaceId,
		status: events.status,
		metadata: events.metadata,
		createdAt: events.createdAt,
		updatedAt: events.updatedAt
	}).from(events).where(and(eq(events.id, data.id), scope, eq(events.isDeleted, false), eq(events.isTrash, false))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		startTime: row.startTime,
		endTime: row.endTime,
		location: row.location,
		meetingUrl: row.meetingUrl,
		isAllDay: Boolean(row.isAllDay),
		isPublic: Boolean(row.isPublic),
		workspaceId: row.workspaceId,
		status: row.status,
		reminderEnabled: isReminderEnabled(row.metadata),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
});
var updateEvent_createServerFn_handler = createServerRpc({
	id: "47ee4b1c49e9142aa02504ee359f2b27d5c825a7a9050d2fa65aa874ee37f36e",
	name: "updateEvent",
	filename: "src/server/events.ts"
}, (opts) => updateEvent.__executeServer(opts));
var updateEvent = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? void 0 : String(input.title).trim().slice(0, 206),
	description: input.description === void 0 ? void 0 : String(input.description).slice(0, 2e4),
	startTime: input.startTime === void 0 ? void 0 : String(input.startTime),
	endTime: input.endTime === void 0 ? void 0 : String(input.endTime),
	location: input.location === void 0 ? void 0 : input.location ? String(input.location).slice(0, 300) : null,
	meetingUrl: input.meetingUrl === void 0 ? void 0 : input.meetingUrl ? String(input.meetingUrl).slice(0, 500) : null,
	isAllDay: input.isAllDay
})).handler(updateEvent_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update an event");
	const rows = await db.select({
		creatorId: events.creatorId,
		workspaceId: events.workspaceId
	}).from(events).where(eq(events.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Event not found");
	if (rows[0].creatorId !== userId && !await canEditEvent(userId, data.id)) throw new Error("You do not have access to this event");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (data.title !== void 0 && data.title) patch.title = data.title;
	if (data.description !== void 0) patch.description = data.description;
	if (data.startTime !== void 0) {
		if (Number.isNaN(new Date(data.startTime).getTime())) throw new Error("Pick a valid start time");
		patch.startTime = data.startTime;
	}
	if (data.endTime !== void 0) patch.endTime = data.endTime;
	if (data.location !== void 0) patch.location = data.location;
	if (data.meetingUrl !== void 0) patch.meetingUrl = data.meetingUrl;
	if (data.isAllDay !== void 0) patch.isAllDay = data.isAllDay;
	await db.update(events).set(patch).where(eq(events.id, data.id));
	await syncEventReminder(userId, data.id);
	emitFlowEvent("web", userId, "event", "updated", data.id, {
		id: data.id,
		...patch
	}, rows[0].workspaceId);
	return { id: data.id };
});
var setEventPublic_createServerFn_handler = createServerRpc({
	id: "53124ce4410506e95f4a33a8d892f23d8ddf44c51bb6b3d1bbe52d567d486723",
	name: "setEventPublic",
	filename: "src/server/events.ts"
}, (opts) => setEventPublic.__executeServer(opts));
var setEventPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: Boolean(input.isPublic)
})).handler(setEventPublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share an event");
	const rows = await db.select({ creatorId: events.creatorId }).from(events).where(eq(events.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Event not found");
	if (rows[0].creatorId !== userId && !await canEditEvent(userId, data.id)) throw new Error("You do not have access to this event");
	await db.update(events).set({
		isPublic: data.isPublic,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(events.id, data.id));
	return {
		id: data.id,
		isPublic: data.isPublic
	};
});
var getPublicEvent_createServerFn_handler = createServerRpc({
	id: "4e08ece0a302be333bd27c242d77c86f63353298a653b63f37d46f85927e7481",
	name: "getPublicEvent",
	filename: "src/server/events.ts"
}, (opts) => getPublicEvent.__executeServer(opts));
var getPublicEvent = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicEvent_createServerFn_handler, async ({ data }) => {
	const row = (await db.select({
		id: events.id,
		title: events.title,
		description: events.description,
		startTime: events.startTime,
		endTime: events.endTime,
		location: events.location,
		meetingUrl: events.meetingUrl,
		isAllDay: events.isAllDay,
		isPublic: events.isPublic
	}).from(events).where(and(eq(events.id, data.id), eq(events.isDeleted, false), eq(events.isTrash, false))).limit(1)).at(0);
	if (!row || !row.isPublic) return null;
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		startTime: row.startTime,
		endTime: row.endTime,
		location: row.location,
		meetingUrl: row.meetingUrl,
		isAllDay: Boolean(row.isAllDay)
	};
});
var setEventReminderEnabled_createServerFn_handler = createServerRpc({
	id: "7d412e06c2ce245b853ac0845229093cf0b1ac6af2e6f9370e030b1777541110",
	name: "setEventReminderEnabled",
	filename: "src/server/events.ts"
}, (opts) => setEventReminderEnabled.__executeServer(opts));
var setEventReminderEnabled = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	enabled: input.enabled === true
})).handler(setEventReminderEnabled_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to change this event reminder");
	const rows = await db.select({ creatorId: events.creatorId }).from(events).where(eq(events.id, data.id)).limit(1);
	if (rows.length === 0) throw new Error("Event not found");
	if (rows[0].creatorId !== userId && !await canEditEvent(userId, data.id)) throw new Error("You do not have access to this event");
	await setEventReminderEnabled$1(userId, data.id, data.enabled);
	return {
		id: data.id,
		reminderEnabled: data.enabled
	};
});
export { createEvent_createServerFn_handler, deleteEvent_createServerFn_handler, getEvent_createServerFn_handler, getPublicEvent_createServerFn_handler, listEvents_createServerFn_handler, setEventPublic_createServerFn_handler, setEventReminderEnabled_createServerFn_handler, updateEvent_createServerFn_handler };
