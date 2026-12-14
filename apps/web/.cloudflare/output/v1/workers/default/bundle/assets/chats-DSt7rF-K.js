import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { $ as workspaceMembers, D as messages, at as eq, dt as isNull, f as conversationMembers, it as and, lt as inArray, nt as asc, p as conversations, q as user, rt as desc, t as db, vt as or, w as inboxChannels } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { t as createNotification } from "./notifications-DW3sIAFL.js";
import { r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
// src/server/chats.ts?tss-serverfn-split
var LIST_LIMIT = 200;
var MESSAGE_LIMIT = 200;
var MAX_MESSAGE_LENGTH = 2e4;
var RESERVED_CHANNEL_SLUGS = /* @__PURE__ */ new Set([
	"general",
	"new",
	"all"
]);
function slugifyChannelName(name) {
	return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
}
function channelView(row) {
	return {
		id: row.id,
		name: row.name,
		slug: row.slug,
		kind: row.kind || "custom",
		position: Number(row.position) || 0
	};
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
async function canAccessConversation(userId, conversationId) {
	if ((await db.select({ id: conversationMembers.id }).from(conversationMembers).where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId))).limit(1)).length > 0) return true;
	return (await db.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.creatorId, userId))).limit(1)).length > 0;
}
var listConversations_createServerFn_handler = createServerRpc({
	id: "9f4b881cc0b62b50a66029eb56befd8035fbbd29cd09ad43e4cb494893c91ec5",
	name: "listConversations",
	filename: "src/server/chats.ts"
}, (opts) => listConversations.__executeServer(opts));
var listConversations = createServerFn({ method: "GET" }).handler(listConversations_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const memberIds = (await db.select({ conversationId: conversationMembers.conversationId }).from(conversationMembers).where(eq(conversationMembers.userId, userId))).map((row) => row.conversationId);
	const accessFilter = memberIds.length > 0 ? or(eq(conversations.creatorId, userId), inArray(conversations.id, memberIds)) : eq(conversations.creatorId, userId);
	return (await db.select({
		id: conversations.id,
		name: conversations.name,
		title: conversations.title,
		type: conversations.type,
		lastMessageText: conversations.lastMessageText,
		lastMessageAt: conversations.lastMessageAt,
		participantCount: conversations.participantCount,
		workspaceId: conversations.workspaceId
	}).from(conversations).where(and(accessFilter, eq(conversations.isDeleted, false))).orderBy(desc(conversations.lastMessageAt)).limit(LIST_LIMIT)).map((row) => ({
		id: row.id,
		name: row.name || row.title || (row.type === "group" ? "Group chat" : "Direct chat"),
		type: row.type,
		lastMessageText: row.lastMessageText ?? "",
		lastMessageAt: row.lastMessageAt,
		participantCount: row.participantCount ?? 1,
		workspaceId: row.workspaceId
	}));
});
var getChatInfo_createServerFn_handler = createServerRpc({
	id: "6e7b50591724ced2a260e332f5f04b2a525c875f482e873c31d8b85d3e40f625",
	name: "getChatInfo",
	filename: "src/server/chats.ts"
}, (opts) => getChatInfo.__executeServer(opts));
var getChatInfo = createServerFn({ method: "GET" }).validator((input) => ({ conversationId: String(input.conversationId) })).handler(getChatInfo_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	if (!await canAccessConversation(userId, data.conversationId)) return null;
	const row = (await db.select({
		id: conversations.id,
		name: conversations.name,
		title: conversations.title,
		type: conversations.type,
		participantCount: conversations.participantCount
	}).from(conversations).where(and(eq(conversations.id, data.conversationId), eq(conversations.isDeleted, false))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		name: row.title || row.name || (row.type === "group" ? "Group chat" : "Direct chat"),
		type: row.type,
		participantCount: row.participantCount ?? 1
	};
});
var listChatChannels_createServerFn_handler = createServerRpc({
	id: "bb724c74692c536179253f75077946fa694adf4b01df82406e705fecce3415cb",
	name: "listChatChannels",
	filename: "src/server/chats.ts"
}, (opts) => listChatChannels.__executeServer(opts));
var listChatChannels = createServerFn({ method: "GET" }).validator((input) => ({ conversationId: String(input.conversationId) })).handler(listChatChannels_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return [];
	if (!await canAccessConversation(userId, data.conversationId)) return [];
	return (await db.select().from(inboxChannels).where(eq(inboxChannels.conversationId, data.conversationId)).orderBy(asc(inboxChannels.position), asc(inboxChannels.createdAt))).map((row) => channelView(row));
});
var createChatChannel_createServerFn_handler = createServerRpc({
	id: "57da8acc866974a74747ce5118221b348a5f7c2f2d044745510cdc971d778773",
	name: "createChatChannel",
	filename: "src/server/chats.ts"
}, (opts) => createChatChannel.__executeServer(opts));
var createChatChannel = createServerFn({ method: "POST" }).validator((input) => ({
	conversationId: String(input.conversationId),
	name: String(input.name ?? "").trim().slice(0, 60)
})).handler(createChatChannel_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to add a channel");
	if (!await canAccessConversation(userId, data.conversationId)) throw new Error("You do not have access to this chat");
	const conversation = (await db.select({ type: conversations.type }).from(conversations).where(and(eq(conversations.id, data.conversationId), eq(conversations.isDeleted, false))).limit(1)).at(0);
	if (!conversation) throw new Error("Chat not found");
	if (conversation.type === "direct") throw new Error("Direct chats do not support channels");
	const name = data.name.trim();
	if (!name) throw new Error("Channel name is required");
	if (name.length > 40) throw new Error("Channel name must be 40 characters or fewer");
	const slug = slugifyChannelName(name);
	if (!slug) throw new Error("Use letters or numbers for the channel name");
	if (RESERVED_CHANNEL_SLUGS.has(slug)) throw new Error("That channel name is reserved");
	const siblings = await db.select({
		id: inboxChannels.id,
		slug: inboxChannels.slug
	}).from(inboxChannels).where(eq(inboxChannels.conversationId, data.conversationId));
	if (siblings.some((row) => row.slug === slug)) throw new Error("Channel already exists");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(inboxChannels).values({
		id,
		conversationId: data.conversationId,
		name,
		slug,
		kind: "custom",
		createdBy: userId,
		position: siblings.length + 1,
		createdAt: now,
		updatedAt: now
	});
	return {
		id,
		name,
		slug,
		kind: "custom",
		position: siblings.length + 1
	};
});
var deleteChatChannel_createServerFn_handler = createServerRpc({
	id: "fe331d83fd0f22c9f67c8765ba596ba321a100b6af2a68cbd35ff36b0a2c2530",
	name: "deleteChatChannel",
	filename: "src/server/chats.ts"
}, (opts) => deleteChatChannel.__executeServer(opts));
var deleteChatChannel = createServerFn({ method: "POST" }).validator((input) => ({
	conversationId: String(input.conversationId),
	channelId: String(input.channelId)
})).handler(deleteChatChannel_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to remove a channel");
	if (!await canAccessConversation(userId, data.conversationId)) throw new Error("You do not have access to this chat");
	if ((await db.select({ id: inboxChannels.id }).from(inboxChannels).where(and(eq(inboxChannels.id, data.channelId), eq(inboxChannels.conversationId, data.conversationId))).limit(1)).length === 0) throw new Error("Channel not found");
	await db.update(messages).set({ channelId: null }).where(and(eq(messages.conversationId, data.conversationId), eq(messages.channelId, data.channelId)));
	await db.delete(inboxChannels).where(and(eq(inboxChannels.id, data.channelId), eq(inboxChannels.conversationId, data.conversationId)));
	return {
		success: true,
		channelId: data.channelId
	};
});
var listChatMessages_createServerFn_handler = createServerRpc({
	id: "528fce0ae52625100a6a3f75ad7d12bdb41524e785a03b46d6028210655cf5ee",
	name: "listChatMessages",
	filename: "src/server/chats.ts"
}, (opts) => listChatMessages.__executeServer(opts));
var listChatMessages = createServerFn({ method: "GET" }).validator((input) => ({
	conversationId: String(input.conversationId),
	channelId: input.channelId ? String(input.channelId) : null
})).handler(listChatMessages_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return [];
	if (!await canAccessConversation(userId, data.conversationId)) return [];
	const channelFilter = data.channelId ? eq(messages.channelId, data.channelId) : isNull(messages.channelId);
	return (await db.select({
		id: messages.id,
		senderId: messages.senderId,
		type: messages.type,
		content: messages.content,
		createdAt: messages.createdAt
	}).from(messages).where(and(eq(messages.conversationId, data.conversationId), channelFilter)).orderBy(desc(messages.createdAt)).limit(MESSAGE_LIMIT)).reverse().map((row) => ({
		id: row.id,
		senderId: row.senderId,
		type: row.type,
		content: row.content ?? "",
		createdAt: row.createdAt,
		mine: row.senderId === userId
	}));
});
var createConversation_createServerFn_handler = createServerRpc({
	id: "e377cffa4e7d6a5599a342f0c0171ad30b74c6773f835ccccccb63f8283d7434",
	name: "createConversation",
	filename: "src/server/chats.ts"
}, (opts) => createConversation.__executeServer(opts));
var createConversation = createServerFn({ method: "POST" }).validator((input) => ({
	name: String(input.name ?? "").trim().slice(0, 120),
	type: input.type === "group" ? "group" : "direct",
	participantIds: [...input.participantId ? [String(input.participantId)] : [], ...Array.isArray(input.participantIds) ? input.participantIds.map(String) : []],
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createConversation_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to start a chat");
	if (data.workspaceId && !await canWriteToWorkspace(userId, data.workspaceId)) throw new Error("You do not have access to that workspace");
	const requested = [...new Set(data.participantIds.filter((id) => id && id !== userId))];
	if (data.participantIds.includes(userId)) throw new Error("Pick someone else to chat with");
	if (data.type === "direct" && requested.length > 1) throw new Error("A direct chat is between two people");
	let participants = [];
	if (requested.length > 0) {
		participants = await db.select({
			id: user.id,
			name: user.name,
			username: user.username
		}).from(user).where(inArray(user.id, requested));
		if (participants.length !== requested.length) throw new Error("Someone in that list could not be found");
		const mineIds = (await db.select({ workspaceId: workspaceMembers.workspaceId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId))).map((row) => row.workspaceId).filter((value) => Boolean(value));
		const sharedUsers = mineIds.length === 0 ? [] : await db.select({ userId: workspaceMembers.userId }).from(workspaceMembers).where(and(inArray(workspaceMembers.workspaceId, mineIds), inArray(workspaceMembers.userId, requested)));
		const reachable = new Set(sharedUsers.map((row) => row.userId));
		if (requested.some((id) => !reachable.has(id))) throw new Error("You can only message people who share a workspace with you");
	}
	const partner = data.type === "direct" ? participants.at(0) : void 0;
	if (partner) {
		const mineIds = (await db.select({ conversationId: conversationMembers.conversationId }).from(conversationMembers).where(eq(conversationMembers.userId, userId))).map((row) => row.conversationId);
		if (mineIds.length > 0) {
			const sharedIds = (await db.select({ conversationId: conversationMembers.conversationId }).from(conversationMembers).where(and(inArray(conversationMembers.conversationId, mineIds), eq(conversationMembers.userId, partner.id)))).map((row) => row.conversationId);
			if (sharedIds.length > 0) {
				const found = (await db.select({ id: conversations.id }).from(conversations).where(and(inArray(conversations.id, sharedIds), eq(conversations.type, "direct"), eq(conversations.isDeleted, false))).limit(1)).at(0);
				if (found) return { id: found.id };
			}
		}
	}
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	const name = data.name || partner?.name || partner?.username || (data.type === "group" ? "New group" : "My notes");
	await db.insert(conversations).values({
		id,
		creatorId: userId,
		type: data.type,
		name,
		participantCount: 1 + participants.length,
		isWorkspace: Boolean(data.workspaceId),
		workspaceId: data.workspaceId,
		createdAt: now,
		updatedAt: now
	});
	await db.insert(conversationMembers).values({
		id: crypto.randomUUID(),
		conversationId: id,
		userId,
		role: "owner",
		joinedAt: Date.now()
	});
	for (const participant of participants) await db.insert(conversationMembers).values({
		id: crypto.randomUUID(),
		conversationId: id,
		userId: participant.id,
		role: "member",
		joinedAt: Date.now()
	});
	return { id };
});
async function sendChatMessageCore(userId, conversationId, content, senderName = "Someone", channelId) {
	if (!await canAccessConversation(userId, conversationId)) throw new Error("You do not have access to this conversation");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(messages).values({
		id,
		conversationId,
		senderId: userId,
		type: "text",
		content,
		channelId: channelId ?? null,
		createdAt: now,
		updatedAt: now
	});
	await db.update(conversations).set({
		lastMessageId: id,
		lastMessageAt: now,
		lastMessageText: content.slice(0, 160),
		lastMessageSenderId: userId,
		updatedAt: now
	}).where(eq(conversations.id, conversationId));
	try {
		const [targets, conversation] = await Promise.all([db.select({ userId: conversationMembers.userId }).from(conversationMembers).where(eq(conversationMembers.conversationId, conversationId)), db.select({
			title: conversations.title,
			name: conversations.name
		}).from(conversations).where(eq(conversations.id, conversationId)).limit(1)]);
		const label = conversation.at(0)?.title || conversation.at(0)?.name || "Chat";
		await Promise.all(targets.filter((member) => member.userId !== userId).map((member) => createNotification({
			userId: member.userId,
			originatorId: userId,
			title: `New message from ${senderName}`,
			body: `${label}: ${content.slice(0, 120)}`,
			type: "chat",
			pointer: `chat:${conversationId}`
		})));
	} catch {}
	return {
		id,
		createdAt: now
	};
}
var sendChatMessage_createServerFn_handler = createServerRpc({
	id: "9d09d46abe1246dd59eb2831df071bbe8324046530a649a6ed253470923a7134",
	name: "sendChatMessage",
	filename: "src/server/chats.ts"
}, (opts) => sendChatMessage.__executeServer(opts));
var sendChatMessage = createServerFn({ method: "POST" }).validator((input) => ({
	conversationId: String(input.conversationId),
	content: String(input.content ?? "").trim().slice(0, MAX_MESSAGE_LENGTH),
	channelId: input.channelId ? String(input.channelId) : null
})).handler(sendChatMessage_createServerFn_handler, async ({ data }) => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) throw new Error("Sign in to send a message");
	if (!data.content) throw new Error("Write a message first");
	return sendChatMessageCore(session.user.id, data.conversationId, data.content, session.user.name, data.channelId);
});
export { createChatChannel_createServerFn_handler, createConversation_createServerFn_handler, deleteChatChannel_createServerFn_handler, getChatInfo_createServerFn_handler, listChatChannels_createServerFn_handler, listChatMessages_createServerFn_handler, listConversations_createServerFn_handler, sendChatMessage_createServerFn_handler };
