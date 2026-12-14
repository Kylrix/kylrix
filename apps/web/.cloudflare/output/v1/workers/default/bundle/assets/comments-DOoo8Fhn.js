import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { C as ideas, K as totpSecrets, L as profiles, Q as workflows, S as goals, X as vaultItems, a as agenticSessions, at as eq, d as comments, dt as isNull, g as events, it as and, nt as asc, q as user, t as db, vt as or, x as forms } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { t as createNotification } from "./notifications-DW3sIAFL.js";
// src/server/comments.ts?tss-serverfn-split
var MAX_COMMENT_LENGTH = 1e4;
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
async function currentActor() {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	return session ? {
		id: session.user.id,
		name: session.user.name
	} : null;
}
async function notifyCommentOwner(resourceType, resourceId, actor, content) {
	try {
		const owner = resourceType === "note" ? (await db.select({
			userId: ideas.userId,
			title: ideas.title
		}).from(ideas).where(eq(ideas.id, resourceId)).limit(1)).at(0) : resourceType === "goal" ? (await db.select({
			userId: goals.userId,
			title: goals.title
		}).from(goals).where(eq(goals.id, resourceId)).limit(1)).at(0) : resourceType === "event" ? (await db.select({
			userId: events.creatorId,
			title: events.title
		}).from(events).where(eq(events.id, resourceId)).limit(1)).at(0) : resourceType === "agent_session" ? (await db.select({
			userId: agenticSessions.userId,
			title: agenticSessions.sessionTitle
		}).from(agenticSessions).where(eq(agenticSessions.id, resourceId)).limit(1)).at(0) : resourceType === "form" ? (await db.select({
			userId: forms.userId,
			title: forms.title
		}).from(forms).where(eq(forms.id, resourceId)).limit(1)).at(0) : resourceType === "vault" ? (await db.select({
			userId: vaultItems.userId,
			title: vaultItems.title
		}).from(vaultItems).where(eq(vaultItems.id, resourceId)).limit(1)).at(0) : resourceType === "totp" ? (await db.select({
			userId: totpSecrets.userId,
			title: totpSecrets.account
		}).from(totpSecrets).where(eq(totpSecrets.id, resourceId)).limit(1)).at(0) : (await db.select({
			userId: workflows.ownerId,
			title: workflows.name
		}).from(workflows).where(eq(workflows.id, resourceId)).limit(1)).at(0);
		if (!owner?.userId) return;
		await createNotification({
			userId: owner.userId,
			originatorId: actor.id,
			title: `New comment from ${actor.name}`,
			body: `${owner.title ?? "Shared chat"}: ${content.slice(0, 120)}`,
			type: resourceType,
			pointer: `${resourceType}:${resourceId}`
		});
	} catch {}
}
async function canReadNote(userId, noteId) {
	const note = (await db.select({
		ownerId: ideas.userId,
		isPublished: ideas.isPublished,
		isPublic: ideas.isPublic
	}).from(ideas).where(and(eq(ideas.id, noteId), eq(ideas.isTrashed, false))).limit(1)).at(0);
	if (!note) return false;
	if (note.isPublished || note.isPublic) return true;
	return Boolean(userId) && note.ownerId === userId;
}
var listNoteComments_createServerFn_handler = createServerRpc({
	id: "ca22ddd26b35e35bdcad3006f250b438c619b8861b3e5ef4afd7bd21c6d0fcda",
	name: "listNoteComments",
	filename: "src/server/comments.ts"
}, (opts) => listNoteComments.__executeServer(opts));
var listNoteComments = createServerFn({ method: "GET" }).validator((input) => ({ noteId: String(input.noteId) })).handler(listNoteComments_createServerFn_handler, async ({ data }) => {
	if (!await canReadNote(await currentUserId(), data.noteId)) return [];
	return (await db.select({
		id: comments.id,
		content: comments.content,
		createdAt: comments.createdAt,
		authorName: user.name,
		authorHandle: profiles.username,
		accountHandle: user.username
	}).from(comments).leftJoin(user, eq(comments.userId, user.id)).leftJoin(profiles, eq(profiles.userId, comments.userId)).where(and(or(eq(comments.resourceId, data.noteId), eq(comments.noteId, data.noteId), eq(comments.targetId, data.noteId)), or(isNull(comments.resourceType), eq(comments.resourceType, "note"), eq(comments.resourceType, "idea"), isNull(comments.targetType), eq(comments.targetType, "note"), eq(comments.targetType, "idea")), or(isNull(comments.isTrash), eq(comments.isTrash, false)))).orderBy(asc(comments.createdAt)).limit(500)).map((row) => ({
		id: row.id,
		author: row.authorName ?? "Someone",
		authorUsername: row.authorHandle ?? row.accountHandle ?? null,
		content: row.content ?? "",
		createdAt: row.createdAt ?? ""
	}));
});
var addNoteComment_createServerFn_handler = createServerRpc({
	id: "b9758395124d69bbde5577ef37359bf516858f780524406c903a02f0dcbab121",
	name: "addNoteComment",
	filename: "src/server/comments.ts"
}, (opts) => addNoteComment.__executeServer(opts));
var addNoteComment = createServerFn({ method: "POST" }).validator((input) => ({
	noteId: String(input.noteId),
	content: String(input.content ?? "").trim().slice(0, MAX_COMMENT_LENGTH)
})).handler(addNoteComment_createServerFn_handler, async ({ data }) => {
	const actor = await currentActor();
	if (!actor) throw new Error("Sign in to comment");
	if (!data.content) throw new Error("Write a comment first");
	if (!await canReadNote(actor.id, data.noteId)) throw new Error("This note is not open for comments");
	const userId = actor.id;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(comments).values({
		id,
		targetId: data.noteId,
		targetType: "note",
		noteId: data.noteId,
		resourceId: data.noteId,
		resourceType: "note",
		userId,
		content: data.content,
		isPublic: true,
		isGuest: false,
		isTrash: false,
		createdAt: now,
		updatedAt: now
	});
	await notifyCommentOwner("note", data.noteId, actor, data.content);
	return {
		id,
		createdAt: now
	};
});
function parseTargetType(value) {
	if (value === "event") return "event";
	if (value === "form") return "form";
	if (value === "flow") return "flow";
	if (value === "agent_session") return "agent_session";
	if (value === "vault") return "vault";
	if (value === "totp") return "totp";
	return "goal";
}
function metadataIsShared(metadata) {
	if (!metadata) return false;
	try {
		const parsed = JSON.parse(metadata);
		if (!parsed || typeof parsed !== "object") return false;
		const record = parsed;
		return record.isPublic === true || record.isGuest === true;
	} catch {
		return false;
	}
}
async function canReadTarget(userId, targetType, targetId) {
	if (targetType === "vault") {
		const item = (await db.select({
			ownerId: vaultItems.userId,
			metadata: vaultItems.metadata
		}).from(vaultItems).where(and(eq(vaultItems.id, targetId), eq(vaultItems.isTrashed, false))).limit(1)).at(0);
		if (!item) return false;
		if (metadataIsShared(item.metadata)) return true;
		return Boolean(userId) && item.ownerId === userId;
	}
	if (targetType === "totp") {
		const secret = (await db.select({
			ownerId: totpSecrets.userId,
			metadata: totpSecrets.metadata
		}).from(totpSecrets).where(eq(totpSecrets.id, targetId)).limit(1)).at(0);
		if (!secret) return false;
		if (metadataIsShared(secret.metadata)) return true;
		return Boolean(userId) && secret.ownerId === userId;
	}
	if (targetType === "form") {
		const form = (await db.select({
			ownerId: forms.userId,
			isPublic: forms.isPublic,
			isPublished: forms.isPublished
		}).from(forms).where(and(eq(forms.id, targetId), eq(forms.isTrash, false))).limit(1)).at(0);
		if (!form) return false;
		if (form.isPublic || form.isPublished) return true;
		return Boolean(userId) && form.ownerId === userId;
	}
	if (targetType === "agent_session") {
		const session = (await db.select({
			ownerId: agenticSessions.userId,
			isPublic: agenticSessions.isPublic,
			isGuest: agenticSessions.isGuest
		}).from(agenticSessions).where(eq(agenticSessions.id, targetId)).limit(1)).at(0);
		if (!session) return false;
		if (session.isPublic || session.isGuest) return true;
		return Boolean(userId) && session.ownerId === userId;
	}
	if (targetType === "flow") {
		const flow = (await db.select({
			ownerId: workflows.ownerId,
			isPublic: workflows.isPublic
		}).from(workflows).where(eq(workflows.id, targetId)).limit(1)).at(0);
		if (!flow) return false;
		if (flow.isPublic) return true;
		return Boolean(userId) && flow.ownerId === userId;
	}
	if (targetType === "event") {
		const event = (await db.select({
			ownerId: events.creatorId,
			isPublic: events.isPublic
		}).from(events).where(and(eq(events.id, targetId), eq(events.isDeleted, false), eq(events.isTrash, false))).limit(1)).at(0);
		if (!event) return false;
		if (event.isPublic) return true;
		return Boolean(userId) && event.ownerId === userId;
	}
	const goal = (await db.select({
		ownerId: goals.userId,
		metadata: goals.metadata
	}).from(goals).where(and(eq(goals.id, targetId), eq(goals.isTrashed, false))).limit(1)).at(0);
	if (!goal) return false;
	if (userId && goal.ownerId === userId) return true;
	if (!goal.metadata) return false;
	try {
		const parsed = JSON.parse(goal.metadata);
		return Boolean(parsed && typeof parsed === "object" && parsed.isPublic === true);
	} catch {
		return false;
	}
}
var listObjectComments_createServerFn_handler = createServerRpc({
	id: "861481199b426aa7b3e70cf302c679fc5b6cd49af00b8578d9575b82ec715f89",
	name: "listObjectComments",
	filename: "src/server/comments.ts"
}, (opts) => listObjectComments.__executeServer(opts));
var listObjectComments = createServerFn({ method: "GET" }).validator((input) => ({
	targetType: parseTargetType(input.targetType),
	targetId: String(input.targetId)
})).handler(listObjectComments_createServerFn_handler, async ({ data }) => {
	if (!await canReadTarget(await currentUserId(), data.targetType, data.targetId)) return [];
	return (await db.select({
		id: comments.id,
		content: comments.content,
		createdAt: comments.createdAt,
		authorName: user.name,
		authorHandle: profiles.username,
		accountHandle: user.username
	}).from(comments).leftJoin(user, eq(comments.userId, user.id)).leftJoin(profiles, eq(profiles.userId, comments.userId)).where(and(eq(comments.resourceId, data.targetId), eq(comments.resourceType, data.targetType), or(isNull(comments.isTrash), eq(comments.isTrash, false)))).orderBy(asc(comments.createdAt)).limit(500)).map((row) => ({
		id: row.id,
		author: row.authorName ?? "Someone",
		authorUsername: row.authorHandle ?? row.accountHandle ?? null,
		content: row.content ?? "",
		createdAt: row.createdAt ?? ""
	}));
});
var addObjectComment_createServerFn_handler = createServerRpc({
	id: "73afd23fd2fc150daf5a94e7bc6e9b70c531df0e98f9f69945d2a721306a8ff0",
	name: "addObjectComment",
	filename: "src/server/comments.ts"
}, (opts) => addObjectComment.__executeServer(opts));
var addObjectComment = createServerFn({ method: "POST" }).validator((input) => ({
	targetType: parseTargetType(input.targetType),
	targetId: String(input.targetId),
	content: String(input.content ?? "").trim().slice(0, MAX_COMMENT_LENGTH)
})).handler(addObjectComment_createServerFn_handler, async ({ data }) => {
	const actor = await currentActor();
	if (!actor) throw new Error("Sign in to comment");
	if (!data.content) throw new Error("Write a comment first");
	if (!await canReadTarget(actor.id, data.targetType, data.targetId)) throw new Error("This item is not open for comments");
	const userId = actor.id;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(comments).values({
		id,
		targetId: data.targetId,
		targetType: data.targetType,
		resourceId: data.targetId,
		resourceType: data.targetType,
		userId,
		content: data.content,
		isPublic: true,
		isGuest: false,
		isTrash: false,
		createdAt: now,
		updatedAt: now
	});
	await notifyCommentOwner(data.targetType, data.targetId, actor, data.content);
	return {
		id,
		createdAt: now
	};
});
export { addNoteComment_createServerFn_handler, addObjectComment_createServerFn_handler, listNoteComments_createServerFn_handler, listObjectComments_createServerFn_handler };
