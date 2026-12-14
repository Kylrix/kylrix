import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { a as agenticSessions, at as eq, et as workspaceObjects, i as agenticSessionMessages, it as and, nt as asc, rt as desc, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { c as loadOwnedSession, l as normalizeCheckpointKind, n as createCheckpoint, s as listRecentCheckpoints, t as buildHandoffMarkdown, u as summarizeSessionCheckpoints } from "./agent-checkpoints-RxBG7fcw.js";
import { r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
// src/server/agents.ts?tss-serverfn-split
function parseMessageMetadata(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
function messageIsPublic(raw) {
	const meta = parseMessageMetadata(raw);
	return meta.isPublic === true || meta.isGuest === true;
}
var LIST_LIMIT = 200;
var MESSAGE_LIMIT = 500;
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
async function ownSession(userId, sessionId) {
	return (await db.select({
		id: agenticSessions.id,
		chatHistory: agenticSessions.chatHistory
	}).from(agenticSessions).where(and(eq(agenticSessions.id, sessionId), eq(agenticSessions.userId, userId))).limit(1)).at(0) ?? null;
}
function parseHistory(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}
var listAgentSessions_createServerFn_handler = createServerRpc({
	id: "af6d38f3c888e96446633e336ba21aec1dc73fdfe8bb7c112ea94ba3aee067b7",
	name: "listAgentSessions",
	filename: "src/server/agents.ts"
}, (opts) => listAgentSessions.__executeServer(opts));
var listAgentSessions = createServerFn({ method: "GET" }).handler(listAgentSessions_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return (await db.select({
		id: agenticSessions.id,
		sessionTitle: agenticSessions.sessionTitle,
		harness: agenticSessions.harness,
		status: agenticSessions.status,
		isPinned: agenticSessions.isPinned,
		isPublic: agenticSessions.isPublic,
		workspaceId: agenticSessions.workspaceId,
		createdAt: agenticSessions.createdAt,
		updatedAt: agenticSessions.updatedAt
	}).from(agenticSessions).where(eq(agenticSessions.userId, userId)).orderBy(desc(agenticSessions.updatedAt)).limit(LIST_LIMIT)).map((row) => ({
		id: row.id,
		title: row.sessionTitle ?? "",
		harness: row.harness,
		status: row.status,
		isPinned: Boolean(row.isPinned),
		isPublic: Boolean(row.isPublic),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
});
var listAgentMessages_createServerFn_handler = createServerRpc({
	id: "a59d53a235ea12a9c353819b5398bcd81a51ce3eaa5f4ffca8bc54f2ee73943a",
	name: "listAgentMessages",
	filename: "src/server/agents.ts"
}, (opts) => listAgentMessages.__executeServer(opts));
var listAgentMessages = createServerFn({ method: "GET" }).validator((input) => ({ sessionId: String(input.sessionId) })).handler(listAgentMessages_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return [];
	const session = await ownSession(userId, data.sessionId);
	if (!session) return [];
	const rows = await db.select({
		id: agenticSessionMessages.id,
		role: agenticSessionMessages.role,
		content: agenticSessionMessages.content,
		source: agenticSessionMessages.source,
		author: agenticSessionMessages.author,
		metadata: agenticSessionMessages.metadata,
		createdAt: agenticSessionMessages.createdAt
	}).from(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, data.sessionId)).orderBy(asc(agenticSessionMessages.createdAt)).limit(MESSAGE_LIMIT);
	if (rows.length > 0) return rows.map((row) => ({
		id: row.id,
		role: row.role,
		content: row.content,
		source: row.source,
		author: row.author,
		createdAt: row.createdAt,
		isPublic: messageIsPublic(row.metadata)
	}));
	return parseHistory(session.chatHistory).filter((entry) => typeof entry.content === "string").slice(-500).map((entry, index) => ({
		id: `history-${index}`,
		role: typeof entry.role === "string" ? entry.role : "user",
		content: String(entry.content),
		source: null,
		author: null,
		createdAt: typeof entry.at === "string" ? entry.at : null
	}));
});
async function appendAgentMessage(userId, sessionId, content, source = "kylrix-web") {
	const session = await ownSession(userId, sessionId);
	if (!session) throw new Error("Session not found");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(agenticSessionMessages).values({
		id,
		sessionId,
		userId,
		role: "user",
		content,
		source,
		createdAt: now,
		updatedAt: now
	});
	const history = parseHistory(session.chatHistory);
	history.push({
		role: "user",
		content,
		at: now
	});
	const trimmed = history.slice(-200);
	const titleSeed = content.slice(0, 80);
	const titleRows = await db.select({ sessionTitle: agenticSessions.sessionTitle }).from(agenticSessions).where(and(eq(agenticSessions.id, sessionId), eq(agenticSessions.userId, userId))).limit(1);
	await db.update(agenticSessions).set({
		chatHistory: JSON.stringify(trimmed),
		updatedAt: now,
		...titleRows.at(0)?.sessionTitle ? {} : { sessionTitle: titleSeed }
	}).where(and(eq(agenticSessions.id, sessionId), eq(agenticSessions.userId, userId)));
	return {
		id,
		createdAt: now
	};
}
var postAgentMessage_createServerFn_handler = createServerRpc({
	id: "cd9ab23cb2836396fd0be7188622f0823bdeeb34da92b6ec885f4bca5c32f4ff",
	name: "postAgentMessage",
	filename: "src/server/agents.ts"
}, (opts) => postAgentMessage.__executeServer(opts));
var postAgentMessage = createServerFn({ method: "POST" }).validator((input) => ({
	sessionId: String(input.sessionId),
	content: String(input.content ?? "").trim().slice(0, 2e4)
})).handler(postAgentMessage_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to post a message");
	if (!data.content) throw new Error("Write a message first");
	return appendAgentMessage(userId, data.sessionId, data.content);
});
var getAgentSession_createServerFn_handler = createServerRpc({
	id: "940e2f20b0def855510bc0b15f6ca01c3fe23a3993d25e68259a15678f260787",
	name: "getAgentSession",
	filename: "src/server/agents.ts"
}, (opts) => getAgentSession.__executeServer(opts));
var getAgentSession = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getAgentSession_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const row = (await db.select({
		id: agenticSessions.id,
		sessionTitle: agenticSessions.sessionTitle,
		harness: agenticSessions.harness,
		status: agenticSessions.status,
		isPinned: agenticSessions.isPinned,
		isPublic: agenticSessions.isPublic,
		workspaceId: agenticSessions.workspaceId,
		createdAt: agenticSessions.createdAt,
		updatedAt: agenticSessions.updatedAt
	}).from(agenticSessions).where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		title: row.sessionTitle ?? "",
		harness: row.harness,
		status: row.status,
		isPinned: Boolean(row.isPinned),
		isPublic: Boolean(row.isPublic),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
});
var createAgentSession_createServerFn_handler = createServerRpc({
	id: "25f0525d55e96dc56665478e0ab22e5ac158317aeb656b9e778b67ece0e2b105",
	name: "createAgentSession",
	filename: "src/server/agents.ts"
}, (opts) => createAgentSession.__executeServer(opts));
var createAgentSession = createServerFn({ method: "POST" }).validator((input) => ({
	id: typeof input.id === "string" && input.id.trim() ? input.id.trim().slice(0, 64) : null,
	title: String(input.title ?? "").trim().slice(0, 120),
	workspaceId: typeof input.workspaceId === "string" && input.workspaceId.trim() ? input.workspaceId.trim() : null
})).handler(createAgentSession_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to start a session");
	if (data.workspaceId && !await canWriteToWorkspace(userId, data.workspaceId)) throw new Error("You do not have access to that workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = data.id ?? crypto.randomUUID();
	const existing = await db.select({ userId: agenticSessions.userId }).from(agenticSessions).where(eq(agenticSessions.id, id)).limit(1);
	if (existing[0] && existing[0].userId !== userId) throw new Error("That session id already belongs to another account");
	await db.insert(agenticSessions).values({
		id,
		userId,
		chatHistory: "[]",
		sessionTitle: data.title || "New session",
		harness: "kylrix",
		status: "active",
		isPinned: false,
		isPublic: false,
		isGuest: false,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		projectId: data.workspaceId,
		createdAt: now,
		updatedAt: now
	}).onConflictDoNothing();
	if (data.workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId: data.workspaceId,
		entityKind: "agent_session",
		entityId: id,
		userId,
		createdAt: now
	}).onConflictDoNothing();
	return { id };
});
var updateAgentSession_createServerFn_handler = createServerRpc({
	id: "1b8bc1a5a990456d667d49c1c7339d68d8fc828960d778fa0fb7f3a7507c3422",
	name: "updateAgentSession",
	filename: "src/server/agents.ts"
}, (opts) => updateAgentSession.__executeServer(opts));
var updateAgentSession = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? null : String(input.title).trim().slice(0, 120),
	isPinned: typeof input.isPinned === "boolean" ? input.isPinned : null
})).handler(updateAgentSession_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update a session");
	if (!await ownSession(userId, data.id)) throw new Error("Session not found");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (data.title) patch.sessionTitle = data.title;
	if (data.isPinned !== null) patch.isPinned = data.isPinned;
	await db.update(agenticSessions).set(patch).where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId)));
	return { id: data.id };
});
var setAgentSessionPublic_createServerFn_handler = createServerRpc({
	id: "d2379431c13f41e94f22629bf4d378df7840cc45e5cb7931ddaee425312adb5d",
	name: "setAgentSessionPublic",
	filename: "src/server/agents.ts"
}, (opts) => setAgentSessionPublic.__executeServer(opts));
var setAgentSessionPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(setAgentSessionPublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share a session");
	if (!await ownSession(userId, data.id)) throw new Error("Session not found");
	await db.update(agenticSessions).set({
		isPublic: data.isPublic,
		isGuest: data.isPublic,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId)));
	return {
		id: data.id,
		isPublic: data.isPublic
	};
});
var getPublicAgentSession_createServerFn_handler = createServerRpc({
	id: "732a7ef6f165da750d9fd8273e2e6efb1413c1766765fb1a86daef808803978f",
	name: "getPublicAgentSession",
	filename: "src/server/agents.ts"
}, (opts) => getPublicAgentSession.__executeServer(opts));
var getPublicAgentSession = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicAgentSession_createServerFn_handler, async ({ data }) => {
	const session = (await db.select({
		id: agenticSessions.id,
		sessionTitle: agenticSessions.sessionTitle,
		chatHistory: agenticSessions.chatHistory,
		isPublic: agenticSessions.isPublic,
		isGuest: agenticSessions.isGuest,
		createdAt: agenticSessions.createdAt,
		updatedAt: agenticSessions.updatedAt
	}).from(agenticSessions).where(eq(agenticSessions.id, data.id)).limit(1)).at(0);
	if (!session || !session.isPublic && !session.isGuest) return null;
	const messageRows = await db.select({
		id: agenticSessionMessages.id,
		role: agenticSessionMessages.role,
		content: agenticSessionMessages.content,
		source: agenticSessionMessages.source,
		author: agenticSessionMessages.author,
		metadata: agenticSessionMessages.metadata,
		createdAt: agenticSessionMessages.createdAt
	}).from(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, data.id)).orderBy(asc(agenticSessionMessages.createdAt)).limit(MESSAGE_LIMIT);
	const visible = (messageRows.length > 0 ? messageRows.map((row) => ({
		id: row.id,
		role: row.role,
		content: row.content,
		source: row.source,
		author: row.author,
		createdAt: row.createdAt,
		isPublic: messageIsPublic(row.metadata)
	})) : parseHistory(session.chatHistory).filter((entry) => typeof entry.content === "string").slice(-500).map((entry, index) => ({
		id: `history-${index}`,
		role: typeof entry.role === "string" ? entry.role : "user",
		content: String(entry.content),
		source: null,
		author: null,
		createdAt: typeof entry.at === "string" ? entry.at : null
	}))).filter((message) => message.role === "user" || message.role === "assistant");
	const title = (visible.find((message) => message.role === "user")?.content || session.sessionTitle || "").trim().slice(0, 96) || "Shared chat with Kylie";
	return {
		id: session.id,
		title,
		messages: visible,
		createdAt: session.createdAt,
		updatedAt: session.updatedAt
	};
});
var setAgentMessagePublic_createServerFn_handler = createServerRpc({
	id: "b0deb6ebae85d7dc76b9c538e0f1b62fe247ab4b73ebf89ecac7b7f3623818c6",
	name: "setAgentMessagePublic",
	filename: "src/server/agents.ts"
}, (opts) => setAgentMessagePublic.__executeServer(opts));
var setAgentMessagePublic = createServerFn({ method: "POST" }).validator((input) => ({
	sessionId: String(input.sessionId),
	messageId: String(input.messageId),
	isPublic: input.isPublic === true
})).handler(setAgentMessagePublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share a message");
	if (!await ownSession(userId, data.sessionId)) throw new Error("Session not found");
	const row = (await db.select({
		id: agenticSessionMessages.id,
		metadata: agenticSessionMessages.metadata
	}).from(agenticSessionMessages).where(and(eq(agenticSessionMessages.id, data.messageId), eq(agenticSessionMessages.sessionId, data.sessionId))).limit(1)).at(0);
	if (!row) throw new Error("Message not found");
	const metadata = JSON.stringify({
		...parseMessageMetadata(row.metadata),
		isPublic: data.isPublic,
		isGuest: data.isPublic
	});
	await db.update(agenticSessionMessages).set({
		metadata,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(agenticSessionMessages.id, data.messageId));
	return {
		messageId: data.messageId,
		isPublic: data.isPublic
	};
});
var getPublicAgentMessage_createServerFn_handler = createServerRpc({
	id: "7f4bebe3a0e663f27cc57333ac806aa791c29839a3d90421bdefb0ae83764b5d",
	name: "getPublicAgentMessage",
	filename: "src/server/agents.ts"
}, (opts) => getPublicAgentMessage.__executeServer(opts));
var getPublicAgentMessage = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicAgentMessage_createServerFn_handler, async ({ data }) => {
	const sep = data.id.indexOf("__");
	if (sep <= 0) return null;
	const sessionId = data.id.slice(0, sep);
	const messageId = data.id.slice(sep + 2);
	if (!sessionId || !messageId) return null;
	const session = (await db.select({
		id: agenticSessions.id,
		sessionTitle: agenticSessions.sessionTitle,
		isPublic: agenticSessions.isPublic,
		isGuest: agenticSessions.isGuest
	}).from(agenticSessions).where(eq(agenticSessions.id, sessionId)).limit(1)).at(0);
	if (!session) return null;
	const row = (await db.select({
		id: agenticSessionMessages.id,
		role: agenticSessionMessages.role,
		content: agenticSessionMessages.content,
		author: agenticSessionMessages.author,
		metadata: agenticSessionMessages.metadata,
		createdAt: agenticSessionMessages.createdAt
	}).from(agenticSessionMessages).where(and(eq(agenticSessionMessages.id, messageId), eq(agenticSessionMessages.sessionId, sessionId))).limit(1)).at(0);
	if (!row) return null;
	const sessionIsPublic = Boolean(session.isPublic) || Boolean(session.isGuest);
	if (!sessionIsPublic && !messageIsPublic(row.metadata)) return null;
	if (row.role !== "user" && row.role !== "assistant") return null;
	return {
		sessionId,
		sessionTitle: session.sessionTitle ?? "",
		sessionIsPublic,
		compositeId: `${sessionId}__${messageId}`,
		message: {
			id: row.id,
			role: row.role === "assistant" ? "assistant" : "user",
			content: row.content,
			author: row.author,
			createdAt: row.createdAt
		}
	};
});
var deleteAgentSession_createServerFn_handler = createServerRpc({
	id: "d46d87d589d8d4ba62d36900ba69eb9a11568b38f986c96116dfd42956421644",
	name: "deleteAgentSession",
	filename: "src/server/agents.ts"
}, (opts) => deleteAgentSession.__executeServer(opts));
var deleteAgentSession = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteAgentSession_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete a session");
	if (!await ownSession(userId, data.id)) throw new Error("Session not found");
	await db.delete(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, data.id));
	await db.delete(agenticSessions).where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId)));
	return { id: data.id };
});
var getAgentSessionHandoff_createServerFn_handler = createServerRpc({
	id: "cd6730db037533d46dcfd8f3c6df902392a3e9a42a4679dbc95c5a48f52059df",
	name: "getAgentSessionHandoff",
	filename: "src/server/agents.ts"
}, (opts) => getAgentSessionHandoff.__executeServer(opts));
var getAgentSessionHandoff = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getAgentSessionHandoff_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const session = await loadOwnedSession(userId, data.id);
	if (!session) return null;
	const { brief } = await summarizeSessionCheckpoints(session);
	const checkpoints = await listRecentCheckpoints(session.id, 12);
	return {
		brief,
		checkpoints,
		markdown: buildHandoffMarkdown({
			session,
			brief,
			checkpoints
		})
	};
});
var addAgentCheckpoint_createServerFn_handler = createServerRpc({
	id: "d95569aae6323803bfbac5b583da4a4308184124630c007ac954105fcfbe3416",
	name: "addAgentCheckpoint",
	filename: "src/server/agents.ts"
}, (opts) => addAgentCheckpoint.__executeServer(opts));
var addAgentCheckpoint = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	summary: String(input.summary ?? "").trim().slice(0, 8e3),
	next: typeof input.next === "string" ? input.next.trim().slice(0, 2e3) : "",
	kind: normalizeCheckpointKind(input.kind)
})).handler(addAgentCheckpoint_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to record a checkpoint");
	if (!data.summary) throw new Error("Describe what changed first");
	const session = await loadOwnedSession(userId, data.id);
	if (!session) throw new Error("Session not found");
	const { checkpoint } = await createCheckpoint({
		sessionId: session.id,
		userId,
		workspaceId: session.workspaceId,
		kind: data.kind,
		summary: data.summary,
		state: data.next ? { next: data.next } : null
	});
	return {
		id: checkpoint.id,
		seq: checkpoint.seq
	};
});
export { addAgentCheckpoint_createServerFn_handler, createAgentSession_createServerFn_handler, deleteAgentSession_createServerFn_handler, getAgentSessionHandoff_createServerFn_handler, getAgentSession_createServerFn_handler, getPublicAgentMessage_createServerFn_handler, getPublicAgentSession_createServerFn_handler, listAgentMessages_createServerFn_handler, listAgentSessions_createServerFn_handler, postAgentMessage_createServerFn_handler, setAgentMessagePublic_createServerFn_handler, setAgentSessionPublic_createServerFn_handler, updateAgentSession_createServerFn_handler };
