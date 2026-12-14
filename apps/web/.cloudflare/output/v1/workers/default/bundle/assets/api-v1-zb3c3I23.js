import { r as __exportAll } from "./rolldown-runtime-CYn-dmlW.js";
import { $ as workspaceMembers, C as ideas, D as messages, E as keychain, G as threads, H as tags, K as totpSecrets, O as notifications, Q as workflows, R as scheduledJobs, S as goals, V as subscriptions, W as threadMessages, X as vaultItems, _ as flowBindings, a as agenticSessions, at as eq, b as formResponses, bt as sql, c as billingTransactions, dt as isNull, et as workspaceObjects, f as conversationMembers, ft as like, g as events, i as agenticSessionMessages, it as and, lt as inArray, mt as lte, n as account, nt as asc, p as conversations, pt as lt, q as user, rt as desc, s as apikey, t as db, tt as workspaces, u as collaborators, v as flowInstalls, vt as or, w as inboxChannels, x as forms, y as flowRuns } from "./client-BTpqLAng.js";
import { B as kdfInputToBytes, F as anumber, G as u8, H as swap32IfBE, I as aoutput, K as count, L as checkOpts, M as _createHasher, N as abytes, P as aexists, R as clean, U as swap8IfBE, V as nextTick, W as u32, i as PAT_SCOPES, j as _checkOutputLength, n as auth, z as copyBytes } from "./auth-Yf8khZfg.js";
import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { a as getSessionBrief, c as loadOwnedSession, d as workspaceTitleFor, i as findLatestSessionIdForWorkspace, l as normalizeCheckpointKind, n as createCheckpoint, o as listCheckpoints, r as findLatestSessionIdForRepo, s as listRecentCheckpoints, t as buildHandoffMarkdown, u as summarizeSessionCheckpoints } from "./agent-checkpoints-RxBG7fcw.js";
import { t as createNotification } from "./notifications-DW3sIAFL.js";
import { i as validateAetEnvelope, r as toBearerCredential, t as AET_BEARER_REGEX } from "./zero-knowledge-DTmwbPFQ.js";
import { f as myWorkspaceIds, n as canManageWorkspace, r as canWriteToWorkspace } from "./workspaces-H5fRHDT-.js";
// src/server/agents.ts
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
var listAgentSessions = createServerFn({ method: "GET" }).handler(createSsrRpc("af6d38f3c888e96446633e336ba21aec1dc73fdfe8bb7c112ea94ba3aee067b7"));
var listAgentMessages = createServerFn({ method: "GET" }).validator((input) => ({ sessionId: String(input.sessionId) })).handler(createSsrRpc("a59d53a235ea12a9c353819b5398bcd81a51ce3eaa5f4ffca8bc54f2ee73943a"));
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
var postAgentMessage = createServerFn({ method: "POST" }).validator((input) => ({
	sessionId: String(input.sessionId),
	content: String(input.content ?? "").trim().slice(0, 2e4)
})).handler(createSsrRpc("cd9ab23cb2836396fd0be7188622f0823bdeeb34da92b6ec885f4bca5c32f4ff"));
var getAgentSession = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("940e2f20b0def855510bc0b15f6ca01c3fe23a3993d25e68259a15678f260787"));
var createAgentSession = createServerFn({ method: "POST" }).validator((input) => ({
	id: typeof input.id === "string" && input.id.trim() ? input.id.trim().slice(0, 64) : null,
	title: String(input.title ?? "").trim().slice(0, 120),
	workspaceId: typeof input.workspaceId === "string" && input.workspaceId.trim() ? input.workspaceId.trim() : null
})).handler(createSsrRpc("25f0525d55e96dc56665478e0ab22e5ac158317aeb656b9e778b67ece0e2b105"));
var updateAgentSession = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? null : String(input.title).trim().slice(0, 120),
	isPinned: typeof input.isPinned === "boolean" ? input.isPinned : null
})).handler(createSsrRpc("1b8bc1a5a990456d667d49c1c7339d68d8fc828960d778fa0fb7f3a7507c3422"));
var setAgentSessionPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(createSsrRpc("d2379431c13f41e94f22629bf4d378df7840cc45e5cb7931ddaee425312adb5d"));
var getPublicAgentSession = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("732a7ef6f165da750d9fd8273e2e6efb1413c1766765fb1a86daef808803978f"));
var setAgentMessagePublic = createServerFn({ method: "POST" }).validator((input) => ({
	sessionId: String(input.sessionId),
	messageId: String(input.messageId),
	isPublic: input.isPublic === true
})).handler(createSsrRpc("b0deb6ebae85d7dc76b9c538e0f1b62fe247ab4b73ebf89ecac7b7f3623818c6"));
var getPublicAgentMessage = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("7f4bebe3a0e663f27cc57333ac806aa791c29839a3d90421bdefb0ae83764b5d"));
var deleteAgentSession = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("d46d87d589d8d4ba62d36900ba69eb9a11568b38f986c96116dfd42956421644"));
var getAgentSessionHandoff = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("cd6730db037533d46dcfd8f3c6df902392a3e9a42a4679dbc95c5a48f52059df"));
var addAgentCheckpoint = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	summary: String(input.summary ?? "").trim().slice(0, 8e3),
	next: typeof input.next === "string" ? input.next.trim().slice(0, 2e3) : "",
	kind: normalizeCheckpointKind(input.kind)
})).handler(createSsrRpc("d95569aae6323803bfbac5b583da4a4308184124630c007ac954105fcfbe3416"));
// src/server/chats.ts
var chats_exports = /* @__PURE__ */ __exportAll({ sendChatMessageCore: () => sendChatMessageCore });
var MAX_MESSAGE_LENGTH = 2e4;
async function canAccessConversation(userId, conversationId) {
	if ((await db.select({ id: conversationMembers.id }).from(conversationMembers).where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId))).limit(1)).length > 0) return true;
	return (await db.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.creatorId, userId))).limit(1)).length > 0;
}
createServerFn({ method: "GET" }).handler(createSsrRpc("9f4b881cc0b62b50a66029eb56befd8035fbbd29cd09ad43e4cb494893c91ec5"));
createServerFn({ method: "GET" }).validator((input) => ({ conversationId: String(input.conversationId) })).handler(createSsrRpc("6e7b50591724ced2a260e332f5f04b2a525c875f482e873c31d8b85d3e40f625"));
createServerFn({ method: "GET" }).validator((input) => ({ conversationId: String(input.conversationId) })).handler(createSsrRpc("bb724c74692c536179253f75077946fa694adf4b01df82406e705fecce3415cb"));
createServerFn({ method: "POST" }).validator((input) => ({
	conversationId: String(input.conversationId),
	name: String(input.name ?? "").trim().slice(0, 60)
})).handler(createSsrRpc("57da8acc866974a74747ce5118221b348a5f7c2f2d044745510cdc971d778773"));
createServerFn({ method: "POST" }).validator((input) => ({
	conversationId: String(input.conversationId),
	channelId: String(input.channelId)
})).handler(createSsrRpc("fe331d83fd0f22c9f67c8765ba596ba321a100b6af2a68cbd35ff36b0a2c2530"));
createServerFn({ method: "GET" }).validator((input) => ({
	conversationId: String(input.conversationId),
	channelId: input.channelId ? String(input.channelId) : null
})).handler(createSsrRpc("528fce0ae52625100a6a3f75ad7d12bdb41524e785a03b46d6028210655cf5ee"));
createServerFn({ method: "POST" }).validator((input) => ({
	name: String(input.name ?? "").trim().slice(0, 120),
	type: input.type === "group" ? "group" : "direct",
	participantIds: [...input.participantId ? [String(input.participantId)] : [], ...Array.isArray(input.participantIds) ? input.participantIds.map(String) : []],
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createSsrRpc("e377cffa4e7d6a5599a342f0c0171ad30b74c6773f835ccccccb63f8283d7434"));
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
createServerFn({ method: "POST" }).validator((input) => ({
	conversationId: String(input.conversationId),
	content: String(input.content ?? "").trim().slice(0, MAX_MESSAGE_LENGTH),
	channelId: input.channelId ? String(input.channelId) : null
})).handler(createSsrRpc("9d09d46abe1246dd59eb2831df071bbe8324046530a649a6ed253470923a7134"));
// src/server/flows.ts
var LIST_LIMIT$1 = 200;
function listLength(raw) {
	if (!raw) return 0;
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.length : 0;
	} catch {
		return 0;
	}
}
var listFlows = createServerFn({ method: "GET" }).handler(createSsrRpc("4e016f8701dcc8a1deaca28f3a364035139a6d8eb2f00c5843aa4e085640717f"));
async function listFlowsForUser(userId, limit) {
	return (await db.select({
		id: workflows.id,
		workflowId: workflows.workflowId,
		name: workflows.name,
		description: workflows.description,
		kind: workflows.flowKind,
		isPublic: workflows.isPublic,
		reviewStatus: workflows.reviewStatus,
		steps: workflows.steps,
		triggers: workflows.triggers,
		installCount: workflows.installCount,
		version: workflows.version,
		updatedAt: workflows.updatedAt
	}).from(workflows).where(eq(workflows.ownerId, userId)).orderBy(desc(workflows.updatedAt)).limit(typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? Math.min(LIST_LIMIT$1, Math.floor(limit)) : LIST_LIMIT$1)).map((row) => ({
		id: row.id,
		workflowId: row.workflowId,
		name: row.name,
		description: row.description ?? "",
		kind: row.kind ?? "automation",
		isPublic: Boolean(row.isPublic),
		reviewStatus: row.reviewStatus,
		stepCount: listLength(row.steps),
		triggerCount: listLength(row.triggers),
		installCount: row.installCount ?? 0,
		version: row.version ?? 1,
		updatedAt: row.updatedAt
	}));
}
function parseSteps(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.map((entry, index) => {
			if (!entry || typeof entry !== "object") return {
				title: String(entry ?? "Step"),
				detail: ""
			};
			const record = entry;
			return {
				title: typeof record.name === "string" && record.name || typeof record.title === "string" && record.title || typeof record.type === "string" && record.type || typeof record.tool === "string" && record.tool || `Step ${index + 1}`,
				detail: typeof record.description === "string" && record.description || typeof record.prompt === "string" && record.prompt || typeof record.instruction === "string" && record.instruction || ""
			};
		});
	} catch {
		return [];
	}
}
async function loadFlowRow(id, userId) {
	return (await db.select().from(workflows).where(and(or(eq(workflows.id, id), eq(workflows.workflowId, id)), eq(workflows.ownerId, userId))).limit(1)).at(0) ?? null;
}
var getFlow = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("0631a9cec67e1e360eb0b64980b3d28f3d8224781d903b62d481edbd9a7e8d46"));
async function getFlowForUser(userId, id) {
	const row = await loadFlowRow(id, userId);
	if (!row) return null;
	return {
		id: row.id,
		workflowId: row.workflowId,
		name: row.name,
		description: row.description ?? "",
		kind: row.flowKind ?? "automation",
		isPublic: Boolean(row.isPublic),
		reviewStatus: row.reviewStatus,
		stepCount: listLength(row.steps),
		triggerCount: listLength(row.triggers),
		installCount: row.installCount ?? 0,
		version: row.version ?? 1,
		updatedAt: row.updatedAt,
		steps: parseSteps(row.steps),
		triggers: parseSteps(row.triggers),
		isOwner: true
	};
}
var getPublicFlow = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("81c8251215a01179dc36579d4e5a278f25be634e3d64156d540bdc919daa7fe8"));
function normalizeInputSteps(raw) {
	return (Array.isArray(raw) ? raw : []).slice(0, 50).map((entry, index) => {
		const record = entry && typeof entry === "object" ? entry : {};
		return {
			name: String(record.title ?? record.name ?? "").trim().slice(0, 140) || `Step ${index + 1}`,
			description: String(record.detail ?? record.description ?? "").trim().slice(0, 4e3)
		};
	});
}
var createFlow = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	name: String(input.name ?? "").trim().slice(0, 200),
	description: String(input.description ?? "").trim().slice(0, 2e4),
	kind: String(input.kind ?? "automation").trim().slice(0, 60) || "automation"
})).handler(createSsrRpc("78f238474ff9c854681ce2e0f84815910f969f5d71745f274337dd83de1d3ae9"));
async function updateFlowForUser(userId, id, patch) {
	const row = await loadFlowRow(id, userId);
	if (!row) throw new Error("Flow not found");
	const set = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (patch.name !== void 0) set.name = patch.name.trim().slice(0, 200) || "Untitled flow";
	if (patch.description !== void 0) set.description = patch.description.trim().slice(0, 2e4);
	if (patch.steps !== void 0) set.steps = JSON.stringify(normalizeInputSteps(patch.steps));
	if (patch.triggers !== void 0) set.triggers = JSON.stringify(normalizeInputSteps(patch.triggers));
	await db.update(workflows).set(set).where(eq(workflows.id, row.id));
	return row.id;
}
var updateFlow = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	name: input.name,
	description: input.description,
	steps: input.steps,
	triggers: input.triggers
})).handler(createSsrRpc("291e9078027811ea409a7061a62a417988211f9f2885d8b42c5c6546ac745354"));
var deleteFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("342e43013938f170b0712c93abe0f02798eb684c32f884add48971a767d87633"));
var setFlowPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(createSsrRpc("5442e884361f114b62e4054a72ed91b875f146039f039b025104a40b0519379c"));
var ALL_SURFACES = [
	"web",
	"mcp",
	"api"
];
var listInstalledFlowIds = createServerFn({ method: "GET" }).handler(createSsrRpc("831ee933973d7885db29a6662c0252eb3c80138196a9ccbbb3de0c2608bf4381"));
var getFlowActivation = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("a08d745375fedacb4b3a06150645966c11152bfbf20a4f41cee62cbf0f9f54f9"));
var installFlow = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	scope: input.scope === "all" ? "all" : "user"
})).handler(createSsrRpc("9b857c643f0303c2e9bc61caaa6d880aa8fe36cf12ead9575b0d0fc6a217c053"));
var uninstallFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("b6d21c58e5fb4208b4696b006f32bea388621a4857ddfcb306d30c805980c31b"));
var updateFlowActivation = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	enabled: input.enabled === void 0 ? void 0 : input.enabled === true,
	surfaces: Array.isArray(input.surfaces) ? input.surfaces.filter((value) => ALL_SURFACES.includes(value)) : void 0
})).handler(createSsrRpc("bf0f9f25f3e3701129af8c3696183dc3503e51031a0421d1c28c247a5c5e3d80"));
var runFlowNow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("1cdab0304ea316d497e6899b00da5ea4bd2f324bcb7b4b627f5980b6ec89f6d9"));
var listFlowRuns = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("5096e20639edb646a257d7e1149b9b9617d5bd7e17848b159fdc1c9637ba7647"));
/** Public flows from other people that can be installed. */
var listSharedFlows = createServerFn({ method: "GET" }).handler(createSsrRpc("097b253748d2e294de51a63cb72c198a2a26de6c9d3ab2546063818065ab9f61"));
var installSharedFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("794bbc1a4e94185598823d0e533a94a8f49e0bb203922c14e86f0c42fd24109d"));
var uninstallSharedFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("85f277cdb9c3892afb45f10d6b297ddb37972b3b7c7b3e2545aef7541d94ba35"));
function normalizeObjectTarget(input) {
	return {
		kind: String(input.kind).trim().toLowerCase().slice(0, 40),
		id: String(input.id).trim(),
		workspaceId: input.workspaceId ? String(input.workspaceId) : null
	};
}
/** Installed flows with their effective on/off state for one object. */
var getObjectFlows = createServerFn({ method: "GET" }).validator(normalizeObjectTarget).handler(createSsrRpc("ab124ead4226e9a1ec7ad819f5dd7b2c16220b9255fede32e9e312304aab1548"));
/** Turn an installed flow on or off for one object, leaving global settings alone. */
var setObjectFlowEnabled = createServerFn({ method: "POST" }).validator((input) => ({
	...normalizeObjectTarget(input),
	flowId: String(input.flowId).trim(),
	enabled: input.enabled === true
})).handler(createSsrRpc("3ba9c26da8355190d3741ff230a5248426b11a9e8ad40dc9c75f2b0af9998e22"));
// src/server/forms.ts
var listForms = createServerFn({ method: "GET" }).handler(createSsrRpc("23a2de3a9e8259a3085feb03736ebcecd147e2046ac3ff88a58dd1950fada9e9"));
var createForm = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	title: String(input.title ?? "").trim().slice(0, 200),
	description: String(input.description ?? "").trim().slice(0, 2e3),
	fields: Array.isArray(input.fields) ? input.fields.map((label) => String(label).trim().slice(0, 200)).filter(Boolean).slice(0, 50) : [],
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createSsrRpc("647edbef7abe6fcf13c09ad0fab6ce61451a88fd39c46c52229dc76a5ca936be"));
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
var getFormDetail = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("5a656dd0e909d10ad8ea79883b71f5f879d7674253532e5ddb9933e42c035285"));
var listFormResponses = createServerFn({ method: "GET" }).validator((input) => ({ formId: String(input.formId) })).handler(createSsrRpc("c9fa868f9374e7c41f19dcc02dc0f52c034f48d37a20e526c3629e5aba7e417b"));
var deleteForm = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("b7abc6f5d91129576aceff6c8f061786632429a8c20bd1dae445a7b0ad906f72"));
var setFormPublished = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	published: Boolean(input.published)
})).handler(createSsrRpc("f290221b4b87c46893d8d4bc11dadb1a9329cf5ab3b066cbba645974d903efdc"));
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
})).handler(createSsrRpc("f2da8f36490cc20a7c28a0f97d0cdc3f1cbf14fa14bc0079a28ae484ffacf464"));
var setFormClosed = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	closed: Boolean(input.closed)
})).handler(createSsrRpc("9cd1b4cb439324b4c3b09f8bd8f7a505aae5da9027f1f222ba5252933f0ed945"));
var getPublicForm = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("e2948fe31972109f6dc2cbf107e3b144b30178bc09fb7c05d3dc75ac816fd6ba"));
var submitFormResponse = createServerFn({ method: "POST" }).validator((input) => ({
	formId: String(input.formId),
	answers: input.answers && typeof input.answers === "object" ? Object.fromEntries(Object.entries(input.answers).map(([key, value]) => [String(key), String(value).slice(0, 5e3)]).filter(([, value]) => value.trim().length > 0)) : {}
})).handler(createSsrRpc("e05a463582f1126da2fe194ebc7878668b32c7238cf37b0a9b5fd10afa8c5b1f"));
// src/server/pats.ts
var PAT_CATEGORIES = [
	"user_pat",
	"agent_provisioning_key",
	"agentic_pat",
	"workspace_pat",
	"punch_token",
	"agent_enclave_token"
];
var CATEGORY_PREFIX = {
	user_pat: "kyl_pat_",
	agent_provisioning_key: "kyl_apk_",
	agentic_pat: "kyl_apat_",
	workspace_pat: "kyl_wpat_",
	punch_token: "kyl_punch_",
	agent_enclave_token: "kyl_aet_"
};
function isPatCategory(value) {
	return typeof value === "string" && PAT_CATEGORIES.includes(value);
}
function asPatCategory(value) {
	return isPatCategory(value) ? value : "user_pat";
}
function formatPatToken(category, prefix, secret) {
	return `${CATEGORY_PREFIX[category]}${prefix}_${secret}`;
}
function parseMeta(raw) {
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
var PAT_SCOPE_META = {
	"profile:read": { label: "Read profile" },
	"notes:read": { label: "Read ideas" },
	"notes:write": { label: "Write ideas" },
	"goals:read": { label: "Read goals" },
	"goals:write": { label: "Write goals" },
	"forms:read": { label: "Read forms" },
	"forms:write": { label: "Write forms" },
	"events:read": { label: "Read events" },
	"events:write": { label: "Write events" },
	"flows:read": { label: "Read flows" },
	"flows:write": { label: "Write flows" },
	"flows:install": { label: "Install flows" },
	"vault:read": {
		label: "Read vault metadata",
		danger: true
	},
	"vault:write": {
		label: "Write vault",
		danger: true
	},
	"objects:read": { label: "Read object links" },
	"objects:write": { label: "Write object links" },
	"tools:execute": {
		label: "Run tools",
		danger: true
	},
	"pats:read": { label: "List access tokens" },
	"pats:write": {
		label: "Create or revoke access tokens",
		danger: true
	},
	"workspaces:read": { label: "Read workspaces" },
	"workspaces:write": { label: "Write workspaces" },
	"collaborators:read": { label: "Read collaborators and invites" },
	"collaborators:write": {
		label: "Invite and remove collaborators",
		danger: true
	},
	"chats:read": { label: "Read chats" },
	"chats:write": {
		label: "Write chats",
		danger: true
	},
	"agents:read": { label: "Read agent sessions" },
	"agents:write": { label: "Write agent sessions" },
	"agents:harness": {
		label: "Mirror CLI harness sessions",
		danger: true
	},
	"agents:provision": { label: "Provision autonomous agents (zero user data access)" },
	"moments:read": { label: "Read moments" },
	"moments:write": { label: "Write moments" },
	"tags:read": { label: "Read tags" },
	"tags:write": { label: "Write tags" },
	"trash:read": { label: "Read trashed items" },
	"trash:write": {
		label: "Restore or purge trashed items",
		danger: true
	},
	"billing:read": { label: "Read subscription, tier, and billing ledger" },
	"billing:write": {
		label: "Create checkouts, redeem coupons, and upgrade plans",
		danger: true
	}
};
function scopeCatalog() {
	return PAT_SCOPES.map((id) => ({
		id,
		label: PAT_SCOPE_META[id].label,
		danger: Boolean(PAT_SCOPE_META[id].danger)
	}));
}
var VERIFY_CACHE_TTL = 6e4;
var verifyCache = /* @__PURE__ */ new Map();
function normalizeScopes(raw) {
	const value = Array.isArray(raw) ? raw : typeof raw === "string" ? safeParseArray(raw) : [];
	if (value.some((scope) => {
		const v = String(scope).trim().toLowerCase();
		return v === "*" || v === "all" || v === "full";
	})) return [...PAT_SCOPES];
	const seen = /* @__PURE__ */ new Set();
	for (const scope of value) if (typeof scope === "string" && PAT_SCOPES.includes(scope)) seen.add(scope);
	return [...seen];
}
function safeParseArray(raw) {
	try {
		const parsed = JSON.parse(raw);
		if (Array.isArray(parsed)) return parsed;
		if (typeof parsed === "string") return parsed.split(",");
		return [];
	} catch {
		return raw.split(",");
	}
}
function parseStoredScopes(raw) {
	return normalizeScopes(raw);
}
function base64url(bytes) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomBytes(length) {
	return crypto.getRandomValues(new Uint8Array(length));
}
async function sha256Hex(value) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(a, b) {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}
function toView$1(row) {
	const meta = parseMeta(row.metadata);
	return {
		id: row.id,
		name: row.name ?? "",
		prefix: row.prefix ?? row.start ?? "",
		category: asPatCategory(row.category),
		agentId: typeof meta?.agentId === "string" && meta.agentId ? meta.agentId : null,
		scopes: parseStoredScopes(row.permissions),
		status: row.enabled ? "active" : "revoked",
		expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
		lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
		createdAt: row.createdAt.toISOString()
	};
}
async function listTokensForUser(userId) {
	return (await db.select().from(apikey).where(eq(apikey.userId, userId)).orderBy(desc(apikey.createdAt)).limit(100)).map((row) => toView$1(row));
}
async function getOwnedToken(userId, tokenId) {
	const row = (await db.select().from(apikey).where(and(eq(apikey.id, tokenId), eq(apikey.userId, userId))).limit(1)).at(0);
	return row ? toView$1(row) : null;
}
var TOKEN_REFRESH_HINT = "New scopes apply on the next request with this same token (no re-mint).";
function invalidateVerifyCacheForToken(tokenId) {
	for (const [hash, entry] of verifyCache) if (entry.tokenId === tokenId) verifyCache.delete(hash);
}
function tokenError(message, status) {
	const err = new Error(message);
	err.status = status;
	return err;
}
async function updateTokenScopesForUser(userId, tokenId, rawScopes, mode = "replace") {
	const row = (await db.select().from(apikey).where(eq(apikey.id, tokenId)).limit(1)).at(0);
	if (!row) throw tokenError("Token not found", 404);
	if (row.userId !== userId) throw tokenError("Forbidden", 403);
	if (!row.enabled) throw tokenError("Token is revoked", 400);
	const incoming = normalizeScopes(rawScopes);
	if (incoming.length === 0) throw tokenError("Select at least one permission", 400);
	const current = parseStoredScopes(row.permissions);
	const next = mode === "grant" ? normalizeScopes([...current, ...incoming]) : incoming;
	const now = /* @__PURE__ */ new Date();
	await db.update(apikey).set({
		permissions: JSON.stringify(next),
		updatedAt: now
	}).where(eq(apikey.id, tokenId));
	invalidateVerifyCacheForToken(tokenId);
	return {
		pat: {
			...toView$1(row),
			scopes: next
		},
		scopes: next,
		hint: TOKEN_REFRESH_HINT
	};
}
var listTokens = createServerFn({ method: "GET" }).handler(createSsrRpc("099b1e8200f50a344284e6a15ed3fe60a9a4d81062503117b71aeccd80e54dcb"));
async function createTokenForUser(userId, input) {
	const name = String(input.name ?? "").trim().slice(0, 128);
	if (!name) throw new Error("Give the token a name");
	const category = isPatCategory(input.keyCategory) ? input.keyCategory : "user_pat";
	const scopes = normalizeScopes(input.scopes);
	if (scopes.length === 0) throw new Error("Select at least one permission");
	let aet = null;
	if (category === "agent_enclave_token") {
		if (input.aetEnvelope == null) throw new Error("An agent key needs its unlock envelope");
		if (JSON.stringify(input.aetEnvelope).length > 196608) throw new Error("Agent key envelope is too large");
		aet = validateAetEnvelope(input.aetEnvelope);
	} else if (input.aetEnvelope !== void 0) throw new Error("An unlock envelope is only valid for agent keys");
	const agentId = typeof input.agentId === "string" && input.agentId.trim() ? input.agentId.trim() : null;
	const workspaceId = typeof input.workspaceId === "string" && input.workspaceId.trim() ? input.workspaceId.trim() : null;
	const expiresInDays = Number(input.expiresInDays) || 0;
	const explicitExpiry = input.expiresAt != null ? new Date(String(input.expiresAt)) : null;
	const now = /* @__PURE__ */ new Date();
	const id = `pat_${base64url(randomBytes(12))}`;
	const prefix = category === "agent_enclave_token" ? [...randomBytes(4)].map((byte) => byte.toString(16).padStart(2, "0")).join("") : base64url(randomBytes(6)).slice(0, 8);
	const token = formatPatToken(category, prefix, base64url(randomBytes(24)));
	const keyHash = await sha256Hex(token);
	const expiresAt = explicitExpiry && !Number.isNaN(explicitExpiry.getTime()) ? explicitExpiry : expiresInDays > 0 ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1e3) : null;
	const metaPayload = {};
	if (agentId) metaPayload.agentId = agentId;
	if (aet) metaPayload.aet = aet;
	const metadata = Object.keys(metaPayload).length > 0 ? JSON.stringify(metaPayload) : null;
	await db.insert(apikey).values({
		id,
		name,
		start: prefix,
		prefix,
		key: keyHash,
		userId,
		enabled: true,
		expiresAt,
		createdAt: now,
		updatedAt: now,
		permissions: JSON.stringify(scopes),
		metadata,
		category,
		workspaceId,
		isWorkspace: Boolean(workspaceId)
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "pat",
		entityId: id,
		userId,
		createdAt: now.toISOString()
	});
	return {
		token,
		view: {
			id,
			name,
			prefix,
			category,
			agentId,
			scopes,
			status: "active",
			expiresAt: expiresAt ? expiresAt.toISOString() : null,
			lastUsedAt: null,
			createdAt: now.toISOString()
		}
	};
}
var createToken = createServerFn({ method: "POST" }).validator((input) => ({
	name: String(input.name ?? "").trim().slice(0, 128),
	scopes: normalizeScopes(input.scopes),
	expiresInDays: Number(input.expiresInDays) || 0
})).handler(createSsrRpc("0c0e5bc7f9854105d89628a8de4d0e14572ab355b7561c1f0517c157a9804788"));
async function revokeTokenForUser(userId, id) {
	await db.update(apikey).set({
		enabled: false,
		updatedAt: /* @__PURE__ */ new Date()
	}).where(and(eq(apikey.id, id), eq(apikey.userId, userId)));
	return { ok: true };
}
var revokeToken = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("4978fb81296c8db465bbf7e156368cc8b158907e56d3817fc25aa520812d0809"));
function parseToken(raw) {
	const bearer = toBearerCredential(raw);
	if (!bearer) return null;
	if (bearer.startsWith(CATEGORY_PREFIX.agent_enclave_token)) {
		const match = AET_BEARER_REGEX.exec(bearer);
		if (!match) return null;
		return {
			prefix: match[1],
			token: bearer,
			category: "agent_enclave_token"
		};
	}
	if (bearer.includes(".")) return null;
	let category = "user_pat";
	let rest;
	const prefixed = Object.entries(CATEGORY_PREFIX).find(([kind, prefix]) => kind !== "agent_enclave_token" && bearer.startsWith(prefix));
	if (prefixed) {
		category = prefixed[0];
		rest = bearer.slice(prefixed[1].length);
	} else if (bearer.startsWith("pat_")) rest = bearer.slice(4);
	else return null;
	const idx = rest.indexOf("_");
	if (idx < 4) return null;
	if (rest.length <= idx + 8) return null;
	return {
		prefix: rest.slice(0, idx),
		token: bearer,
		category
	};
}
async function verifyBearer(rawToken) {
	const parsed = parseToken(rawToken);
	if (!parsed) return null;
	const hash = await sha256Hex(parsed.token);
	const cached = verifyCache.get(hash);
	if (cached && Date.now() - cached.ts < VERIFY_CACHE_TTL) return {
		userId: cached.userId,
		scopes: cached.scopes,
		tokenId: cached.tokenId,
		category: cached.category,
		agentId: cached.agentId
	};
	const row = (await db.select().from(apikey).where(and(or(eq(apikey.prefix, parsed.prefix), eq(apikey.start, parsed.prefix)), eq(apikey.enabled, true), eq(apikey.category, parsed.category))).limit(1)).at(0);
	if (!row) return null;
	if (!constantTimeEqual(hash, row.key)) return null;
	if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;
	if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 3e5) db.update(apikey).set({ lastUsedAt: /* @__PURE__ */ new Date() }).where(eq(apikey.id, row.id)).catch(() => null);
	const meta = parseMeta(row.metadata);
	const result = {
		userId: row.userId,
		scopes: parseStoredScopes(row.permissions),
		tokenId: row.id,
		category: asPatCategory(row.category),
		agentId: typeof meta?.agentId === "string" && meta.agentId ? meta.agentId : null
	};
	verifyCache.set(hash, {
		userId: result.userId,
		scopes: result.scopes,
		tokenId: result.tokenId,
		category: result.category ?? null,
		agentId: result.agentId ?? null,
		ts: Date.now()
	});
	return result;
}
/** Serves the stored unlock envelope to the authenticating agent key only. */
async function getEnclaveEnvelopeForPat(userId, patId) {
	const row = (await db.select().from(apikey).where(and(eq(apikey.id, patId), eq(apikey.userId, userId))).limit(1)).at(0);
	if (!row) throw tokenError("Token not found", 404);
	if (asPatCategory(row.category) !== "agent_enclave_token") throw tokenError("This endpoint requires an agent key", 403);
	const envelope = parseMeta(row.metadata)?.aet;
	if (!envelope || typeof envelope !== "object") throw tokenError("Agent key envelope is missing", 404);
	return {
		envelope,
		scopes: parseStoredScopes(row.permissions),
		expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null
	};
}
// src/server/flow-bindings.ts
function objectScopeKey(kind, id) {
	return `object:${String(kind || "").trim().toLowerCase()}:${String(id || "").trim()}`;
}
function workspaceScopeKey(workspaceId) {
	return `workspace:${String(workspaceId || "").trim()}`;
}
/**
* Scope precedence: object > workspace > user. The most specific row decides
* `enabled`; surfaces/config fall back through the chain when unset.
*/
function resolveFlowBinding(bindings, flowId, target) {
	const byScope = /* @__PURE__ */ new Map();
	for (const binding of bindings) if (binding.flowId === flowId) byScope.set(`${binding.scopeType}:${binding.scopeKey}`, binding);
	const chain = [["user", "user"]];
	if (target?.workspaceId) chain.push(["workspace", workspaceScopeKey(target.workspaceId)]);
	if (target?.entityKind && target.entityId) chain.push(["object", objectScopeKey(target.entityKind, target.entityId)]);
	let enabled = true;
	let surfaces = null;
	let config = {};
	let matchedScope = null;
	for (const [type, key] of chain) {
		const row = byScope.get(`${type}:${key}`);
		if (!row) continue;
		enabled = row.enabled;
		matchedScope = key;
		if (row.surfaces && !surfaces) surfaces = row.surfaces;
		if (row.config) config = {
			...config,
			...row.config
		};
	}
	return {
		enabled,
		surfaces,
		config,
		matchedScope
	};
}
function parseJson$1(raw) {
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
function parseSurfaces(raw) {
	if (!raw) return null;
	try {
		const list = JSON.parse(raw);
		if (!Array.isArray(list)) return null;
		const out = list.filter((value) => value === "web" || value === "mcp" || value === "api");
		return out.length > 0 ? out : null;
	} catch {
		return null;
	}
}
function mapRow$1(row) {
	return {
		id: row.id,
		userId: row.userId,
		flowId: row.flowId,
		scopeType: row.scopeType,
		scopeKey: row.scopeKey,
		enabled: Boolean(row.enabled),
		surfaces: parseSurfaces(row.surfaces),
		config: parseJson$1(row.config)
	};
}
var FlowBindingService = {
	async listForUser(userId) {
		return (await db.select().from(flowBindings).where(eq(flowBindings.userId, userId))).map(mapRow$1);
	},
	async upsert(params) {
		const now = (/* @__PURE__ */ new Date()).toISOString();
		const surfacesJson = params.surfaces === void 0 ? null : params.surfaces ? JSON.stringify(params.surfaces) : null;
		const configJson = params.config === void 0 ? null : params.config ? JSON.stringify(params.config) : null;
		const existing = (await db.select().from(flowBindings).where(and(eq(flowBindings.userId, params.userId), eq(flowBindings.flowId, params.flowId), eq(flowBindings.scopeType, params.scopeType), eq(flowBindings.scopeKey, params.scopeKey))).limit(1)).at(0);
		if (existing) {
			const update = { updatedAt: now };
			if (typeof params.enabled === "boolean") update.enabled = params.enabled;
			if (params.surfaces !== void 0) update.surfaces = surfacesJson;
			if (params.config !== void 0) update.config = configJson;
			await db.update(flowBindings).set(update).where(eq(flowBindings.id, existing.id));
			return mapRow$1({
				...existing,
				enabled: typeof params.enabled === "boolean" ? params.enabled : existing.enabled,
				surfaces: params.surfaces !== void 0 ? surfacesJson : existing.surfaces,
				config: params.config !== void 0 ? configJson : existing.config,
				updatedAt: now
			});
		}
		const created = {
			id: crypto.randomUUID(),
			userId: params.userId,
			flowId: params.flowId,
			scopeType: params.scopeType,
			scopeKey: params.scopeKey,
			enabled: params.enabled === void 0 ? true : params.enabled,
			surfaces: surfacesJson,
			config: configJson,
			createdAt: now,
			updatedAt: now
		};
		await db.insert(flowBindings).values(created);
		return mapRow$1(created);
	},
	async remove(params) {
		await db.delete(flowBindings).where(and(eq(flowBindings.userId, params.userId), eq(flowBindings.flowId, params.flowId), eq(flowBindings.scopeType, params.scopeType), eq(flowBindings.scopeKey, params.scopeKey)));
	},
	resolve: resolveFlowBinding
};
// src/server/flow-installs.ts
function buildFlowScopeKey(scope) {
	switch (scope.type) {
		case "user": return "user";
		case "all": return "all";
		case "kind": return `kind:${String(scope.kind || "").trim().toLowerCase()}`;
		case "object": return `object:${String(scope.kind || "").trim().toLowerCase()}:${String(scope.id || "").trim()}`;
		default: return "user";
	}
}
function normalizeScope(raw) {
	if (!raw || typeof raw !== "object") return { type: "user" };
	const scope = raw;
	if (scope.type === "all") return { type: "all" };
	if (scope.type === "kind") return {
		type: "kind",
		kind: String(scope.kind ?? "")
	};
	if (scope.type === "object") return {
		type: "object",
		kind: String(scope.kind ?? ""),
		id: String(scope.id ?? "")
	};
	return { type: "user" };
}
function toView(row) {
	return {
		id: row.id,
		flowId: row.flowId,
		installerId: row.installerId,
		scopeKey: row.scopeKey,
		scopeType: row.scopeType,
		status: "active",
		autoUpdate: Boolean(row.autoUpdate),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function loadFlowHeader(flowId) {
	const row = (await db.select({
		id: workflows.id,
		isPublic: workflows.isPublic,
		ownerId: workflows.ownerId,
		installCount: workflows.installCount
	}).from(workflows).where(or(eq(workflows.id, flowId), eq(workflows.workflowId, flowId))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		isPublic: Boolean(row.isPublic),
		ownerId: row.ownerId,
		installCount: row.installCount
	};
}
var FlowInstallService = {
	async findActive(flowId, installerId, scopeKey) {
		const row = (await db.select().from(flowInstalls).where(and(eq(flowInstalls.flowId, flowId), eq(flowInstalls.installerId, installerId), eq(flowInstalls.scopeKey, scopeKey), eq(flowInstalls.status, "installed"))).limit(1)).at(0);
		return row ? toView(row) : null;
	},
	async install(userId, flowId, scope) {
		const id = String(flowId || "").trim();
		if (!id) throw new ApiError(400, "flow id required in URL path");
		const flow = await loadFlowHeader(id);
		if (!flow) throw new ApiError(404, "Flow not found");
		if (!flow.isPublic && flow.ownerId !== userId) throw new ApiError(403, "This flow is private");
		const scopeKey = buildFlowScopeKey(scope);
		const existing = await this.findActive(flow.id, userId, scopeKey);
		if (existing) return {
			created: false,
			installId: existing.id,
			installCount: flow.installCount ?? null,
			scopeKey
		};
		const now = (/* @__PURE__ */ new Date()).toISOString();
		const installId = crypto.randomUUID();
		await db.insert(flowInstalls).values({
			id: installId,
			flowId: flow.id,
			installerId: userId,
			scopeKey,
			scopeType: scope.type,
			status: "installed",
			pinnedVersion: 1,
			autoUpdate: true,
			createdAt: now,
			updatedAt: now,
			userId,
			installedAt: now
		});
		await db.update(workflows).set({ installCount: sql`COALESCE(${workflows.installCount}, 0) + 1` }).where(eq(workflows.id, flow.id));
		return {
			created: true,
			installId,
			installCount: (flow.installCount ?? 0) + 1,
			scopeKey
		};
	},
	async listForInstaller(installerId) {
		return (await db.select().from(flowInstalls).where(and(eq(flowInstalls.installerId, installerId), eq(flowInstalls.status, "installed")))).map(toView);
	},
	async revoke(installId, installerId) {
		const flowId = (await db.select({ flowId: flowInstalls.flowId }).from(flowInstalls).where(eq(flowInstalls.id, installId)).limit(1)).at(0)?.flowId ?? null;
		await db.update(flowInstalls).set({
			status: "revoked",
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		}).where(and(eq(flowInstalls.id, installId), eq(flowInstalls.installerId, installerId)));
		return {
			success: true,
			flowId
		};
	}
};
// src/server/flow-runtime.ts
var DEFAULT_SURFACES = [
	"web",
	"mcp",
	"api"
];
var MAX_DEPTH = 3;
var MAX_FLOWS = 12;
function asRecord(value) {
	return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function asString(value) {
	return typeof value === "string" ? value : value == null ? "" : String(value);
}
function parseJson(value) {
	if (!value) return null;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}
function coerceSurfaces(value) {
	if (!Array.isArray(value)) return [...DEFAULT_SURFACES];
	const out = value.filter((entry) => entry === "web" || entry === "mcp" || entry === "api");
	return out.length > 0 ? out : [...DEFAULT_SURFACES];
}
function coerceTriggers(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((entry) => Boolean(entry) && typeof entry === "object").filter((entry) => typeof entry.type === "string").map((entry) => ({
		type: String(entry.type),
		entityKinds: Array.isArray(entry.entityKinds) ? entry.entityKinds.map(String) : void 0,
		tags: Array.isArray(entry.tags) ? entry.tags.map(String) : void 0,
		condition: typeof entry.condition === "string" ? entry.condition : void 0
	}));
}
function coerceSteps(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((entry) => Boolean(entry) && typeof entry === "object").filter((entry) => typeof entry.actionId === "string" || typeof entry.flowId === "string").map((entry) => ({
		actionId: typeof entry.actionId === "string" ? entry.actionId : void 0,
		flowId: typeof entry.flowId === "string" ? entry.flowId : void 0,
		params: entry.params ? asRecord(entry.params) : void 0,
		condition: typeof entry.condition === "string" ? entry.condition : void 0,
		continueOnError: entry.continueOnError === true
	}));
}
function normalizeFlowManifest(raw, fallbackSteps) {
	const manifest = asRecord(raw);
	const steps = coerceSteps(manifest.steps);
	return {
		kind: typeof manifest.kind === "string" ? manifest.kind : "automation",
		surfaces: coerceSurfaces(manifest.surfaces),
		triggers: coerceTriggers(manifest.triggers),
		steps: steps.length > 0 ? steps : coerceSteps(fallbackSteps)
	};
}
function manifestFromRow(row) {
	const metadata = asRecord(parseJson(row.metadata));
	if (metadata.manifest && typeof metadata.manifest === "object") return normalizeFlowManifest(metadata.manifest, parseJson(row.steps));
	const steps = parseJson(row.steps);
	const triggers = parseJson(row.triggers);
	if (Array.isArray(triggers) && triggers.length > 0) return normalizeFlowManifest({
		steps,
		triggers
	}, steps);
	if (coerceSteps(metadata.steps).length > 0) return normalizeFlowManifest({
		surfaces: metadata.surfaces,
		triggers: metadata.triggers,
		steps: metadata.steps
	}, steps);
	return normalizeFlowManifest(null, steps);
}
function toDefinition(row) {
	return {
		id: row.id,
		workflowId: row.workflowId,
		name: row.name,
		manifest: manifestFromRow(row)
	};
}
function getPath(scope, path) {
	if (!path) return void 0;
	let current = scope;
	for (const key of path.split(".")) {
		if (current == null || typeof current !== "object") return void 0;
		current = current[key];
	}
	return current;
}
var ALLOWED_ROOTS = /* @__PURE__ */ new Set([
	"object",
	"actor",
	"workspace",
	"config",
	"event",
	"inbox",
	"flow",
	"steps"
]);
var FORBIDDEN = /[;{}]|=>|\b(function|class|new|import|require|eval|globalThis|window|document|process|fetch|XMLHttpRequest)\b/;
function resolveToken(token, scope) {
	if (token === "true") return true;
	if (token === "false") return false;
	if (token === "null") return null;
	if (token === "undefined") return void 0;
	if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token);
	if (token.startsWith("\"") && token.endsWith("\"") || token.startsWith("'") && token.endsWith("'")) return token.slice(1, -1);
	const root = token.split(".")[0];
	if (!ALLOWED_ROOTS.has(root)) return void 0;
	return getPath(scope, token);
}
function stripParens(expr) {
	let out = expr;
	while (out.startsWith("(") && out.endsWith(")")) out = out.slice(1, -1).trim();
	return out;
}
function splitTopLevel(expr, operator) {
	const parts = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < expr.length; i += 1) {
		const ch = expr[i];
		if (ch === "(") depth += 1;
		else if (ch === ")") depth -= 1;
		else if (depth === 0 && expr.startsWith(operator, i)) {
			parts.push(expr.slice(start, i));
			i += operator.length - 1;
			start = i + 1;
		}
	}
	parts.push(expr.slice(start));
	return parts;
}
function evaluateBoolean(expr, scope) {
	const orParts = splitTopLevel(expr, "||");
	if (orParts.length > 1) return orParts.some((part) => evaluateBoolean(part, scope));
	const andParts = splitTopLevel(expr, "&&");
	if (andParts.length > 1) return andParts.every((part) => evaluateBoolean(part, scope));
	const trimmed = stripParens(expr.trim());
	if (trimmed.startsWith("!")) return !evaluateBoolean(trimmed.slice(1), scope);
	const match = trimmed.match(/^(.+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/);
	if (!match) return Boolean(resolveToken(trimmed, scope));
	const left = resolveToken(match[1].trim(), scope);
	const right = resolveToken(match[3].trim(), scope);
	const l = left;
	const r = right;
	switch (match[2]) {
		case "===": return left === right;
		case "!==": return left !== right;
		case "==": return left == right;
		case "!=": return left != right;
		case ">=": return l >= r;
		case "<=": return l <= r;
		case ">": return l > r;
		case "<": return l < r;
		default: return false;
	}
}
function evaluateFlowCondition(condition, scope) {
	const expr = String(condition ?? "").trim();
	if (!expr) return true;
	if (expr.length > 240 || FORBIDDEN.test(expr)) return false;
	if (!/^[\sA-Za-z0-9_.$'"<>=!&|()+\-*/%?:,[\]]+$/.test(expr)) return false;
	try {
		return Boolean(evaluateBoolean(expr, scope));
	} catch {
		return false;
	}
}
function interpolateFlowParams(value, scope) {
	if (typeof value === "string") return value.replace(/\{\{\s*([A-Za-z0-9_.$]+)\s*\}\}/g, (_match, path) => {
		const resolved = resolveToken(path, scope);
		if (resolved == null) return "";
		if (typeof resolved === "object") try {
			return JSON.stringify(resolved);
		} catch {
			return "";
		}
		return String(resolved);
	});
	if (Array.isArray(value)) return value.map((entry) => interpolateFlowParams(entry, scope));
	if (value && typeof value === "object") {
		const out = {};
		for (const [key, entry] of Object.entries(value)) out[key] = interpolateFlowParams(entry, scope);
		return out;
	}
	return value;
}
/** Shared trigger matcher used by the server surfaces. Manual runs bypass it. */
function matchesFlowTriggers(triggers, event) {
	const action = event.type.split(".").pop();
	return triggers.some((trigger) => {
		if (!(trigger.type === "manual" ? false : trigger.type === event.type || trigger.type.startsWith("object.") && trigger.type.endsWith(`.${action}`) || trigger.type === "object.updated" && event.type.endsWith(".updated") || trigger.type === "object.created" && event.type.endsWith(".created") || trigger.type === "object.deleted" && event.type.endsWith(".deleted"))) return false;
		if (trigger.entityKinds?.length && event.kind && !trigger.entityKinds.includes(event.kind)) return false;
		if (trigger.tags?.length) {
			const tags = event.row?.tags;
			const list = Array.isArray(tags) ? tags.map(String) : typeof tags === "string" ? tags.split(",").map((tag) => tag.trim()).filter(Boolean) : [];
			if (!trigger.tags.some((tag) => list.includes(tag))) return false;
		}
		return true;
	});
}
async function loadDefinitions(ids) {
	const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
	if (unique.length === 0) return /* @__PURE__ */ new Map();
	const rows = await db.select().from(workflows).where(inArray(workflows.id, unique));
	const byWorkflowId = await db.select().from(workflows).where(inArray(workflows.workflowId, unique));
	const out = /* @__PURE__ */ new Map();
	for (const row of [...rows, ...byWorkflowId]) {
		const definition = toDefinition(row);
		out.set(definition.id, definition);
		out.set(definition.workflowId, definition);
	}
	return out;
}
async function loadActiveFlows(userId, surface, target) {
	const installs = await FlowInstallService.listForInstaller(userId);
	const installedIds = [...new Set(installs.map((row) => String(row.flowId)))];
	if (installedIds.length === 0) return [];
	const [definitions, bindings] = await Promise.all([loadDefinitions(installedIds), FlowBindingService.listForUser(userId)]);
	const out = [];
	for (const id of installedIds) {
		const flow = definitions.get(id);
		if (!flow) continue;
		const resolved = resolveFlowBinding(bindings, flow.id, target);
		if (!resolved.enabled) continue;
		if (!(resolved.surfaces && resolved.surfaces.length > 0 ? resolved.surfaces : flow.manifest.surfaces.length > 0 ? flow.manifest.surfaces : DEFAULT_SURFACES).includes(surface)) continue;
		out.push({
			flow,
			config: resolved.config
		});
	}
	return out;
}
function jsonish(value) {
	if (value == null) return null;
	if (typeof value === "string") return value;
	try {
		return JSON.stringify(value);
	} catch {
		return null;
	}
}
async function findDirectConversation(actorId, recipientId) {
	const memberships = await db.select({
		conversationId: conversationMembers.conversationId,
		userId: conversationMembers.userId
	}).from(conversationMembers).where(inArray(conversationMembers.userId, [actorId, recipientId]));
	const byConversation = /* @__PURE__ */ new Map();
	for (const row of memberships) {
		const set = byConversation.get(row.conversationId) ?? /* @__PURE__ */ new Set();
		set.add(row.userId);
		byConversation.set(row.conversationId, set);
	}
	const both = [...byConversation.entries()].filter(([, members]) => members.has(actorId) && members.has(recipientId)).map(([id]) => id);
	if (both.length === 0) return null;
	return (await db.select({ id: conversations.id }).from(conversations).where(and(inArray(conversations.id, both), eq(conversations.type, "direct"))).limit(1)).at(0)?.id ?? null;
}
async function sendInboxMessage(params, scope) {
	const recipientId = asString(params.recipientId ?? params.to ?? params.userId).trim();
	const content = asString(params.content ?? params.message).trim();
	if (!recipientId || !content || recipientId === scope.userId) throw new Error("inbox.send: recipientId and content required");
	if ((await db.select({ id: user.id }).from(user).where(eq(user.id, recipientId)).limit(1)).length === 0) throw new Error("inbox.send: recipient not found");
	let conversationId = await findDirectConversation(scope.userId, recipientId);
	if (!conversationId) {
		conversationId = crypto.randomUUID();
		const now = (/* @__PURE__ */ new Date()).toISOString();
		await db.insert(conversations).values({
			id: conversationId,
			creatorId: scope.userId,
			type: "direct",
			participantCount: 2,
			isDeleted: false,
			createdAt: now,
			updatedAt: now
		});
		await db.insert(conversationMembers).values([{
			id: crypto.randomUUID(),
			conversationId,
			userId: scope.userId,
			role: "owner",
			joinedAt: Date.now()
		}, {
			id: crypto.randomUUID(),
			conversationId,
			userId: recipientId,
			role: "member",
			joinedAt: Date.now()
		}]);
	}
	const { sendChatMessageCore } = await Promise.resolve().then(() => chats_exports);
	const message = await sendChatMessageCore(scope.userId, conversationId, content, "Flow", params.channelId ? String(params.channelId) : null);
	return {
		conversationId,
		messageId: message.id
	};
}
async function notifySelf(params, scope) {
	const title = asString(params.title || "Kylrix update").slice(0, 180);
	const body = asString(params.body ?? params.message).slice(0, 8e3);
	const type = asString(params.type || "flow").slice(0, 64);
	await db.insert(notifications).values({
		id: crypto.randomUUID(),
		originatorId: scope.userId,
		targets: JSON.stringify([scope.userId]),
		targetPointer: params.ctaUrl ? String(params.ctaUrl) : null,
		type,
		metadata: JSON.stringify({
			title,
			body
		}),
		isRead: false,
		createdAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	if (body) import("./telegram-CbeQk7h2.js").then((n) => n.s).then(({ dispatchTelegramNotification }) => dispatchTelegramNotification(scope.userId, `<b>${title}</b>\n${body}`)).catch(() => void 0);
	return { delivered: true };
}
async function latestDigest(scope) {
	const [ideaRows, goalRows] = await Promise.all([db.select({
		id: ideas.id,
		title: ideas.title,
		isTrashed: ideas.isTrashed
	}).from(ideas).where(eq(ideas.userId, scope.userId)).orderBy(desc(ideas.createdAt)).limit(5), db.select({
		id: goals.id,
		title: goals.title,
		status: goals.status,
		isTrashed: goals.isTrashed
	}).from(goals).where(eq(goals.userId, scope.userId)).orderBy(desc(goals.createdAt)).limit(5)]);
	const idea = ideaRows.find((row) => !row.isTrashed) ?? null;
	const goal = goalRows.find((row) => !row.isTrashed) ?? null;
	const base = (process.env.PUBLIC_APP_URL || "https://www.kylrix.space").replace(/\/+$/, "");
	return {
		title: "Your latest idea and goal",
		body: [idea?.title ? `Latest idea: ${idea.title}` : "No ideas saved yet.", goal?.title ? `Latest goal: ${goal.title}${goal.status ? ` (${goal.status})` : ""}` : "No goals saved yet."].join("\n"),
		ctaUrl: idea?.id ? `${base}/idea/${idea.id}` : goal?.id ? `${base}/goal/${goal.id}` : `${base}/app`,
		idea,
		goal
	};
}
async function createIdeaFromFlow(params, scope) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = params.id ? String(params.id) : crypto.randomUUID();
	await db.insert(ideas).values({
		id,
		userId: scope.userId,
		title: asString(params.title) || "Untitled idea",
		content: asString(params.content),
		isWorkspace: Boolean(scope.workspaceId),
		workspaceId: scope.workspaceId,
		category: params.category ? String(params.category) : null,
		tags: jsonish(params.tags),
		format: params.format ? String(params.format) : null,
		metadata: jsonish(params.metadata),
		createdAt: now,
		updatedAt: now
	});
	return { id };
}
async function updateIdeaFromFlow(params, scope) {
	const id = asString(params.id || scope.object?.id).trim();
	if (!id) throw new Error("objects.idea.update: id required");
	const set = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (typeof params.title === "string") set.title = params.title;
	if (typeof params.content === "string") set.content = params.content;
	if (typeof params.summary === "string") set.summary = params.summary;
	if (typeof params.category === "string") set.category = params.category;
	if (typeof params.format === "string") set.format = params.format;
	if (params.tags !== void 0) set.tags = jsonish(params.tags);
	if (params.metadata !== void 0) set.metadata = jsonish(params.metadata);
	if (typeof params.isPinned === "boolean") set.isPinned = params.isPinned;
	await db.update(ideas).set(set).where(and(eq(ideas.id, id), eq(ideas.userId, scope.userId)));
	return { id };
}
async function createGoalFromFlow(params, scope) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = params.id ? String(params.id) : crypto.randomUUID();
	await db.insert(goals).values({
		id,
		userId: scope.userId,
		title: asString(params.title) || "Untitled goal",
		description: asString(params.description),
		status: params.status ? String(params.status) : "todo",
		priority: params.priority ? String(params.priority) : "medium",
		dueDate: params.dueDate ? String(params.dueDate) : null,
		isWorkspace: Boolean(scope.workspaceId),
		workspaceId: scope.workspaceId,
		projectId: scope.workspaceId,
		tags: jsonish(params.tags),
		metadata: jsonish(params.metadata),
		createdAt: now,
		updatedAt: now
	});
	return { id };
}
async function updateGoalFromFlow(params, scope) {
	const id = asString(params.id || scope.object?.id).trim();
	if (!id) throw new Error("objects.goal.update: id required");
	const set = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (typeof params.title === "string") set.title = params.title;
	if (typeof params.description === "string") set.description = params.description;
	if (typeof params.status === "string") set.status = params.status;
	if (typeof params.priority === "string") set.priority = params.priority;
	if (typeof params.dueDate === "string") set.dueDate = params.dueDate;
	if (params.tags !== void 0) set.tags = jsonish(params.tags);
	if (params.metadata !== void 0) set.metadata = jsonish(params.metadata);
	await db.update(goals).set(set).where(and(eq(goals.id, id), eq(goals.userId, scope.userId)));
	return { id };
}
async function createFormFromFlow(params, scope) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = params.id ? String(params.id) : crypto.randomUUID();
	await db.insert(forms).values({
		id,
		userId: scope.userId,
		title: asString(params.title) || "Untitled form",
		description: asString(params.description),
		fields: jsonish(params.fields),
		schemaJson: jsonish(params.schema ?? params.schemaJson),
		status: params.status ? String(params.status) : "draft",
		isWorkspace: Boolean(scope.workspaceId),
		workspaceId: scope.workspaceId,
		createdAt: now,
		updatedAt: now
	});
	return { id };
}
async function createEventFromFlow(params, scope) {
	const startTime = asString(params.startTime ?? params.start);
	const endTime = asString(params.endTime ?? params.end ?? startTime);
	if (!startTime || !endTime) throw new Error("objects.event.create: startTime and endTime required");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = params.id ? String(params.id) : crypto.randomUUID();
	await db.insert(events).values({
		id,
		creatorId: scope.userId,
		title: asString(params.title) || "Untitled event",
		description: asString(params.description),
		startTime,
		endTime,
		location: params.location ? String(params.location) : null,
		isAllDay: params.isAllDay === true,
		meetingUrl: params.meetingUrl ? String(params.meetingUrl) : null,
		isWorkspace: Boolean(scope.workspaceId),
		workspaceId: scope.workspaceId,
		createdAt: now,
		updatedAt: now
	});
	return { id };
}
async function runAction(actionId, params, scope) {
	switch (actionId) {
		case "inbox.send":
		case "inbox.notify": return sendInboxMessage(params, scope);
		case "notify.user": return notifySelf(params, scope);
		case "data.latest_digest": return latestDigest(scope);
		case "objects.idea.create": return createIdeaFromFlow(params, scope);
		case "objects.idea.update": return updateIdeaFromFlow(params, scope);
		case "objects.goal.create": return createGoalFromFlow(params, scope);
		case "objects.goal.update": return updateGoalFromFlow(params, scope);
		case "objects.form.create": return createFormFromFlow(params, scope);
		case "objects.event.create": return createEventFromFlow(params, scope);
		case "workspace.notify":
		case "ui.toast":
		case "ui.notify":
		case "ui.navigate": return { ok: true };
		default: throw new Error(`Action not available on ${scope.surface}: ${actionId}`);
	}
}
var SERVER_FLOW_ACTIONS = /* @__PURE__ */ new Set([
	"inbox.send",
	"inbox.notify",
	"notify.user",
	"data.latest_digest",
	"objects.idea.create",
	"objects.idea.update",
	"objects.goal.create",
	"objects.goal.update",
	"objects.form.create",
	"objects.event.create",
	"workspace.notify",
	"ui.toast",
	"ui.notify",
	"ui.navigate"
]);
async function executeFlow(userId, surface, flow, input, config, flowsById, depth) {
	if (depth > MAX_DEPTH) return;
	const runId = crypto.randomUUID();
	const started = Date.now();
	const stepResults = [];
	const scopeData = {
		object: input.row ?? (input.kind && input.id ? {
			id: input.id,
			kind: input.kind
		} : null),
		actor: null,
		workspace: input.workspaceId ? { id: input.workspaceId } : null,
		config,
		event: null,
		flow: {
			id: flow.id,
			name: flow.name
		},
		inbox: null,
		steps: stepResults
	};
	const scope = {
		userId,
		workspaceId: input.workspaceId ?? null,
		surface,
		object: input.kind && input.id ? {
			kind: input.kind,
			id: input.id,
			row: input.row ?? void 0
		} : null,
		config,
		depth,
		runId,
		flowId: flow.id
	};
	let status = "ok";
	let error = null;
	for (const step of flow.manifest.steps) {
		if (step.condition && !evaluateFlowCondition(step.condition, scopeData)) continue;
		try {
			const targetFlowId = step.flowId || (step.actionId === "flow.run" ? asString(asRecord(step.params).flowId) : "");
			if (targetFlowId) {
				const nested = flowsById.get(targetFlowId);
				if (nested) await executeFlow(userId, surface, nested, input, config, flowsById, depth + 1);
				continue;
			}
			const actionId = String(step.actionId ?? "");
			if (!actionId) continue;
			if (!SERVER_FLOW_ACTIONS.has(actionId)) {
				status = status === "error" ? status : "skipped";
				error = `Action not available on ${surface}: ${actionId}`;
				continue;
			}
			const result = await runAction(actionId, interpolateFlowParams(asRecord(step.params), scopeData), scope);
			stepResults.push(result);
			if (status === "skipped") status = "ok";
		} catch (err) {
			status = "error";
			error = err instanceof Error ? err.message : String(err);
			if (!step.continueOnError) break;
		}
	}
	try {
		await db.insert(flowRuns).values({
			id: runId,
			userId,
			flowId: flow.id,
			trigger: input.type,
			surface,
			status,
			entityKind: input.kind ?? null,
			entityId: input.id ?? null,
			workspaceId: input.workspaceId ?? null,
			input: JSON.stringify({
				type: input.type,
				id: input.id
			}).slice(0, 4e3),
			output: status === "ok" ? JSON.stringify({ runId }) : null,
			error,
			durationMs: Date.now() - started,
			createdAt: (/* @__PURE__ */ new Date()).toISOString()
		});
	} catch {}
}
/** Fire-and-forget flow dispatch; callers never await failures. */
function emitFlowEvent(surface, userId, kind, action, id, row, workspaceId) {
	dispatchServerFlowEvent({
		userId,
		surface,
		type: `${kind}.${action}`,
		kind,
		id,
		row,
		workspaceId: workspaceId ?? null
	});
}
/** API/MCP/web writes fire installed flows; never breaks the write path. */
async function dispatchServerFlowEvent(input) {
	try {
		if (!input.userId) return;
		const target = {
			workspaceId: input.workspaceId ?? null,
			entityKind: input.kind ?? null,
			entityId: input.id ?? null
		};
		const active = (await loadActiveFlows(input.userId, input.surface, target)).slice(0, MAX_FLOWS);
		if (active.length === 0) return;
		const flowsById = /* @__PURE__ */ new Map();
		for (const { flow } of active) flowsById.set(flow.id, flow);
		for (const { flow, config } of active) {
			if (!matchesFlowTriggers(flow.manifest.triggers, input)) continue;
			executeFlow(input.userId, input.surface, flow, input, config, flowsById, 0).catch(() => null);
		}
	} catch {}
}
/** Explicit manual run from MCP/API. Enforces install, binding and surface rules. */
async function runServerFlow(input) {
	if (!input.userId || !input.flowId) return {
		ran: false,
		reason: "userId and flowId required"
	};
	const target = {
		workspaceId: input.workspaceId ?? null,
		entityKind: input.kind ?? null,
		entityId: input.id ?? null
	};
	const active = await loadActiveFlows(input.userId, input.surface, target);
	const match = active.find((entry) => entry.flow.id === input.flowId);
	if (!match) return {
		ran: false,
		reason: "Flow not installed, disabled, or not allowed on this surface"
	};
	const flowsById = /* @__PURE__ */ new Map();
	for (const entry of active) flowsById.set(entry.flow.id, entry.flow);
	await executeFlow(input.userId, input.surface, match.flow, {
		userId: input.userId,
		surface: input.surface,
		type: input.trigger || "manual",
		kind: input.kind,
		id: input.id,
		row: input.row ?? null,
		workspaceId: input.workspaceId ?? null
	}, match.config, flowsById, 0);
	return { ran: true };
}
// src/server/scheduler.ts
var SCHEDULABLE_TOOLS = /* @__PURE__ */ new Set([
	"notify.user",
	"notify.telegram",
	"flow.run"
]);
var MAX_PARAMS_BYTES = 16384;
var MAX_RESULT_BYTES = 8192;
var MAX_ERROR_BYTES = 2048;
var MAX_HORIZON_MS = 316224e5;
var MIN_INTERVAL_SECONDS = 60;
var MAX_INTERVAL_SECONDS = 31622400;
var LEASE_MS = 12e4;
var RETENTION_MS = 2592e6;
async function withRetry(fn, attempts = 3) {
	let lastError;
	for (let attempt = 1; attempt <= attempts; attempt += 1) try {
		return await fn();
	} catch (error) {
		lastError = error;
		if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
	}
	throw lastError;
}
function trimJson(value, maxBytes) {
	let text = "";
	try {
		text = JSON.stringify(value ?? null);
	} catch {
		text = JSON.stringify(String(value));
	}
	return text.length > maxBytes ? text.slice(0, maxBytes) : text;
}
function parseJsonObject(raw) {
	try {
		const parsed = JSON.parse(raw || "{}");
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}
function parseJsonValue(raw) {
	if (!raw) return null;
	try {
		return JSON.parse(raw);
	} catch {
		return raw;
	}
}
function mapRow(row) {
	return {
		id: row.id,
		userId: row.userId,
		toolId: row.toolId,
		params: parseJsonObject(row.params),
		status: row.status,
		nextRunAt: row.nextRunAt,
		intervalSeconds: row.intervalSeconds ?? null,
		attempts: row.attempts,
		maxAttempts: row.maxAttempts,
		leaseUntil: row.leaseUntil ?? null,
		lastError: row.lastError ?? null,
		result: parseJsonValue(row.result),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		completedAt: row.completedAt ?? null
	};
}
function parseRunAt(value) {
	const parsed = value instanceof Date ? value.getTime() : typeof value === "number" ? value : new Date(String(value)).getTime();
	if (!Number.isFinite(parsed)) throw new Error("Invalid runAt date.");
	const now = Date.now();
	if (parsed < now - 6e4) throw new Error("runAt must not be in the past.");
	if (parsed > now + MAX_HORIZON_MS) throw new Error("runAt is too far in the future (max 1 year).");
	return parsed;
}
function normalizeInterval(value) {
	if (value == null) return null;
	const seconds = Math.floor(Number(value));
	if (!Number.isFinite(seconds) || seconds <= 0) return null;
	return Math.min(Math.max(seconds, MIN_INTERVAL_SECONDS), MAX_INTERVAL_SECONDS);
}
function assertSchedulableTool(toolId) {
	if (!toolId) throw new Error("toolId is required.");
	if (SCHEDULABLE_TOOLS.has(toolId)) return;
	if (toolId.startsWith("scheduler.")) throw new Error("Scheduler tools cannot schedule themselves.");
	throw new Error(`Unknown tool: ${toolId}`);
}
async function createScheduledJob(input) {
	const userId = String(input.userId || "").trim();
	if (!userId) throw new Error("Unauthorized");
	const toolId = String(input.toolId || "").trim();
	assertSchedulableTool(toolId);
	const params = input.params && typeof input.params === "object" ? input.params : {};
	let rawParams = "";
	try {
		rawParams = JSON.stringify(params);
	} catch {
		throw new Error("Job params must be JSON serializable.");
	}
	if (rawParams.length > MAX_PARAMS_BYTES) throw new Error("Job params are too large.");
	const runAt = parseRunAt(input.runAt);
	const intervalSeconds = normalizeInterval(input.intervalSeconds);
	const maxAttempts = Math.min(Math.max(Math.floor(Number(input.maxAttempts) || 5), 1), 10);
	const now = Date.now();
	const job = {
		id: crypto.randomUUID(),
		userId,
		toolId,
		params,
		status: "pending",
		nextRunAt: runAt,
		intervalSeconds,
		attempts: 0,
		maxAttempts,
		leaseUntil: null,
		lastError: null,
		result: null,
		createdAt: now,
		updatedAt: now,
		completedAt: null
	};
	await withRetry(() => db.insert(scheduledJobs).values({
		id: job.id,
		userId,
		toolId,
		params: rawParams,
		status: "pending",
		nextRunAt: runAt,
		intervalSeconds,
		attempts: 0,
		maxAttempts,
		createdAt: now,
		updatedAt: now
	}));
	return job;
}
async function listScheduledJobs(userId, limit = 50) {
	return (await withRetry(() => db.select().from(scheduledJobs).where(eq(scheduledJobs.userId, String(userId))).orderBy(desc(scheduledJobs.nextRunAt)).limit(Math.min(Math.max(limit, 1), 100)))).map(mapRow);
}
async function cancelScheduledJob(userId, jobId) {
	const now = Date.now();
	return (await withRetry(() => db.update(scheduledJobs).set({
		status: "cancelled",
		leaseUntil: null,
		updatedAt: now,
		completedAt: now
	}).where(and(eq(scheduledJobs.id, String(jobId)), eq(scheduledJobs.userId, String(userId)), inArray(scheduledJobs.status, [
		"pending",
		"failed",
		"running"
	]))).returning({ id: scheduledJobs.id }))).length > 0;
}
async function rescheduleJob(userId, jobId, runAt) {
	const nextRunAt = parseRunAt(runAt);
	const now = Date.now();
	return (await withRetry(() => db.update(scheduledJobs).set({
		nextRunAt,
		status: "pending",
		attempts: 0,
		leaseUntil: null,
		lastError: null,
		updatedAt: now
	}).where(and(eq(scheduledJobs.id, String(jobId)), eq(scheduledJobs.userId, String(userId)), inArray(scheduledJobs.status, [
		"pending",
		"failed",
		"cancelled"
	]))).returning({ id: scheduledJobs.id }))).length > 0;
}
async function deliverUserNotification(userId, title, body, type, ctaUrl) {
	await db.insert(notifications).values({
		id: crypto.randomUUID(),
		originatorId: userId,
		targets: JSON.stringify([userId]),
		targetPointer: ctaUrl,
		type,
		metadata: JSON.stringify({
			title,
			body
		}),
		isRead: false,
		createdAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	if (body) import("./telegram-CbeQk7h2.js").then((n) => n.s).then(({ dispatchTelegramNotification }) => dispatchTelegramNotification(userId, `<b>${title}</b>\n${body}`, {
		title,
		ctaUrl,
		ctaText: "Open"
	})).catch(() => void 0);
}
async function executeScheduledJob(job) {
	const params = job.params;
	if (job.toolId === "notify.user") {
		const title = String(params.title || "Kylrix update").slice(0, 180);
		const body = String(params.body || params.message || "").slice(0, 8e3);
		if (!body) throw new Error("notify.user requires a body.");
		await deliverUserNotification(job.userId, title, body, String(params.type || "scheduled").slice(0, 64), params.ctaUrl ? String(params.ctaUrl) : null);
		return { delivered: true };
	}
	if (job.toolId === "notify.telegram") {
		const text = String(params.text || params.body || params.message || "");
		if (!text) throw new Error("notify.telegram requires text.");
		const { dispatchTelegramNotification } = await import("./telegram-CbeQk7h2.js").then((n) => n.s);
		if (!await dispatchTelegramNotification(job.userId, text)) throw new Error("Telegram is not connected or delivery failed.");
		return { delivered: true };
	}
	if (job.toolId === "flow.run") {
		const flowId = String(params.flowId || "").trim();
		if (!flowId) throw new Error("flow.run requires a flowId.");
		const result = await runServerFlow({
			userId: job.userId,
			surface: "api",
			flowId,
			trigger: "schedule",
			workspaceId: params.workspaceId ? String(params.workspaceId) : null
		});
		if (!result.ran) throw new Error(result.reason || `Flow ${flowId} did not run.`);
		return {
			flowId,
			ran: true
		};
	}
	throw new Error(`Unknown tool: ${job.toolId}`);
}
async function completeJob(job, data) {
	const now = Date.now();
	if (job.intervalSeconds) {
		const nextRunAt = Math.max(now + job.intervalSeconds * 1e3, job.nextRunAt + job.intervalSeconds * 1e3);
		await db.update(scheduledJobs).set({
			status: "pending",
			result: trimJson(data, MAX_RESULT_BYTES),
			lastError: null,
			attempts: 0,
			leaseUntil: null,
			nextRunAt,
			updatedAt: now,
			completedAt: now
		}).where(eq(scheduledJobs.id, job.id));
		return;
	}
	await db.update(scheduledJobs).set({
		status: "succeeded",
		result: trimJson(data, MAX_RESULT_BYTES),
		lastError: null,
		leaseUntil: null,
		updatedAt: now,
		completedAt: now
	}).where(eq(scheduledJobs.id, job.id));
}
async function failJob(job, error) {
	const now = Date.now();
	const message = error instanceof Error ? error.message : String(error);
	if (job.attempts >= job.maxAttempts) {
		await db.update(scheduledJobs).set({
			status: "failed",
			lastError: message.slice(0, MAX_ERROR_BYTES),
			leaseUntil: null,
			updatedAt: now,
			completedAt: now
		}).where(eq(scheduledJobs.id, job.id));
		return;
	}
	const backoffMs = Math.min(6e4 * Math.pow(2, Math.max(job.attempts - 1, 0)), 36e5);
	await db.update(scheduledJobs).set({
		status: "pending",
		lastError: message.slice(0, MAX_ERROR_BYTES),
		leaseUntil: null,
		nextRunAt: now + backoffMs,
		updatedAt: now
	}).where(eq(scheduledJobs.id, job.id));
}
async function runDueScheduledJobs(options = {}) {
	const limit = Math.min(Math.max(Math.floor(options.limit || 8), 1), 25);
	const budgetMs = Math.min(Math.max(Math.floor(options.budgetMs || 4e4), 1e3), 55e3);
	const now = Date.now();
	const candidates = await withRetry(() => db.select({ id: scheduledJobs.id }).from(scheduledJobs).where(and(eq(scheduledJobs.status, "pending"), lte(scheduledJobs.nextRunAt, now), or(isNull(scheduledJobs.leaseUntil), lt(scheduledJobs.leaseUntil, now)))).orderBy(asc(scheduledJobs.nextRunAt)).limit(limit));
	if (candidates.length === 0) return {
		leased: 0,
		executed: 0,
		failed: 0,
		released: 0
	};
	const leased = (await withRetry(() => db.update(scheduledJobs).set({
		status: "running",
		leaseUntil: now + LEASE_MS,
		attempts: sql`${scheduledJobs.attempts} + 1`,
		updatedAt: now
	}).where(and(inArray(scheduledJobs.id, candidates.map((row) => row.id)), eq(scheduledJobs.status, "pending"))).returning())).map(mapRow);
	const started = Date.now();
	let executed = 0;
	let failed = 0;
	const pendingIds = [];
	for (let i = 0; i < leased.length; i += 1) {
		if (Date.now() - started > budgetMs) {
			pendingIds.push(...leased.slice(i).map((row) => row.id));
			break;
		}
		const job = leased[i];
		try {
			await completeJob(job, await executeScheduledJob(job));
			executed += 1;
		} catch (error) {
			console.warn(`[scheduler] job ${job.id} (${job.toolId}) failed:`, error);
			await failJob(job, error);
			failed += 1;
		}
	}
	let released = 0;
	if (pendingIds.length > 0) released = (await db.update(scheduledJobs).set({
		status: "pending",
		leaseUntil: null,
		updatedAt: Date.now()
	}).where(and(inArray(scheduledJobs.id, pendingIds), eq(scheduledJobs.status, "running"))).returning({ id: scheduledJobs.id })).length;
	try {
		const stale = await db.select({ id: scheduledJobs.id }).from(scheduledJobs).where(and(inArray(scheduledJobs.status, [
			"succeeded",
			"cancelled",
			"failed"
		]), lt(scheduledJobs.updatedAt, now - RETENTION_MS))).limit(100);
		if (stale.length > 0) await db.delete(scheduledJobs).where(inArray(scheduledJobs.id, stale.map((row) => row.id)));
	} catch {}
	return {
		leased: leased.length,
		executed,
		failed,
		released
	};
}
// src/server/reminders.ts
var REMINDER_LEAD_MS = 6e5;
var MIN_LEAD_MS = 6e4;
function parseMetadata(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}
function withoutReminder(metadata) {
	const next = { ...metadata };
	delete next.reminderJobId;
	delete next.reminderDueMs;
	delete next.reminderTitle;
	delete next.reminderRunAt;
	delete next.reminderSource;
	delete next.scheduled;
	return next;
}
/** Automatic reminders are on unless the user explicitly turned them off. */
function isReminderEnabled(raw) {
	return parseMetadata(raw).scheduled !== false;
}
/**
* One auto reminder per goal at `dueDate - 10m`. Completed, trashed, and
* overdue goals keep no pending job (overdue must not hot-loop). Routine
* autosaves are no-ops when the deadline and title are unchanged.
*/
async function syncGoalReminder(userId, goalId) {
	try {
		const goal = (await db.select({
			title: goals.title,
			status: goals.status,
			dueDate: goals.dueDate,
			isTrashed: goals.isTrashed,
			metadata: goals.metadata
		}).from(goals).where(eq(goals.id, goalId)).limit(1)).at(0);
		if (!goal) return;
		const metadata = parseMetadata(goal.metadata);
		const existingJobId = typeof metadata.reminderJobId === "string" ? metadata.reminderJobId : null;
		const dueMs = goal.dueDate ? Date.parse(goal.dueDate) : NaN;
		const now = Date.now();
		const optedOut = metadata.scheduled === false;
		if (!(!optedOut && Number.isFinite(dueMs) && goal.status !== "done" && !goal.isTrashed && dueMs > now)) {
			if (existingJobId) await cancelScheduledJob(userId, existingJobId);
			const cleaned = withoutReminder(metadata);
			const next = optedOut ? {
				...cleaned,
				scheduled: false
			} : cleaned;
			if (JSON.stringify(next) !== JSON.stringify(metadata)) await db.update(goals).set({ metadata: JSON.stringify(next) }).where(eq(goals.id, goalId));
			return;
		}
		if (existingJobId && metadata.reminderDueMs === dueMs && metadata.reminderTitle === goal.title) return;
		if (existingJobId) await cancelScheduledJob(userId, existingJobId);
		const runAt = Math.max(dueMs - REMINDER_LEAD_MS, now + MIN_LEAD_MS);
		const job = await createScheduledJob({
			userId,
			toolId: "notify.user",
			params: {
				title: "Goal due soon",
				body: `${goal.title} is due ${new Date(dueMs).toISOString()}`,
				type: "reminder",
				ctaUrl: `/goal/${goalId}`,
				ctaText: "Open goal"
			},
			runAt
		});
		await db.update(goals).set({ metadata: JSON.stringify({
			...withoutReminder(metadata),
			scheduled: true,
			reminderJobId: job.id,
			reminderDueMs: dueMs,
			reminderTitle: goal.title,
			reminderRunAt: runAt,
			reminderSource: "auto"
		}) }).where(eq(goals.id, goalId));
	} catch (error) {
		console.warn("[reminders] goal reminder sync skipped:", error);
	}
}
var INACTIVE_EVENT_STATUSES = /* @__PURE__ */ new Set([
	"done",
	"completed",
	"cancelled",
	"canceled"
]);
/**
* One auto reminder per event at `startTime - 10m`. Deleted, trashed,
* finished, and already-started events keep no pending job so overdue
* items never hot-loop.
*/
async function syncEventReminder(userId, eventId) {
	try {
		const event = (await db.select({
			title: events.title,
			startTime: events.startTime,
			status: events.status,
			isTrash: events.isTrash,
			isDeleted: events.isDeleted,
			metadata: events.metadata
		}).from(events).where(eq(events.id, eventId)).limit(1)).at(0);
		if (!event) return;
		const metadata = parseMetadata(event.metadata);
		const existingJobId = typeof metadata.reminderJobId === "string" ? metadata.reminderJobId : null;
		const startMs = Date.parse(event.startTime);
		const now = Date.now();
		const optedOut = metadata.scheduled === false;
		if (!(!optedOut && Number.isFinite(startMs) && !event.isTrash && !event.isDeleted && !INACTIVE_EVENT_STATUSES.has(String(event.status ?? "").toLowerCase()) && startMs > now)) {
			if (existingJobId) await cancelScheduledJob(userId, existingJobId);
			const cleaned = withoutReminder(metadata);
			const next = optedOut ? {
				...cleaned,
				scheduled: false
			} : cleaned;
			if (JSON.stringify(next) !== JSON.stringify(metadata)) await db.update(events).set({ metadata: JSON.stringify(next) }).where(eq(events.id, eventId));
			return;
		}
		if (existingJobId && metadata.reminderDueMs === startMs && metadata.reminderTitle === event.title) return;
		if (existingJobId) await cancelScheduledJob(userId, existingJobId);
		const runAt = Math.max(startMs - REMINDER_LEAD_MS, now + MIN_LEAD_MS);
		const job = await createScheduledJob({
			userId,
			toolId: "notify.user",
			params: {
				title: "Event starting soon",
				body: `${event.title} starts ${new Date(startMs).toISOString()}`,
				type: "reminder",
				ctaUrl: `/event/${eventId}`,
				ctaText: "Open event"
			},
			runAt
		});
		await db.update(events).set({ metadata: JSON.stringify({
			...withoutReminder(metadata),
			scheduled: true,
			reminderJobId: job.id,
			reminderDueMs: startMs,
			reminderTitle: event.title,
			reminderRunAt: runAt,
			reminderSource: "auto"
		}) }).where(eq(events.id, eventId));
	} catch (error) {
		console.warn("[reminders] event reminder sync skipped:", error);
	}
}
/** Turn the automatic deadline reminder on or off for a goal. */
async function setGoalReminderEnabled(userId, goalId, enabled) {
	const row = (await db.select({ metadata: goals.metadata }).from(goals).where(eq(goals.id, goalId)).limit(1)).at(0);
	if (!row) return;
	const metadata = parseMetadata(row.metadata);
	const existingJobId = typeof metadata.reminderJobId === "string" ? metadata.reminderJobId : null;
	if (existingJobId) await cancelScheduledJob(userId, existingJobId);
	const cleaned = withoutReminder(metadata);
	const next = enabled ? cleaned : {
		...cleaned,
		scheduled: false
	};
	await db.update(goals).set({ metadata: JSON.stringify(next) }).where(eq(goals.id, goalId));
	if (enabled) await syncGoalReminder(userId, goalId);
}
/** Turn the automatic start reminder on or off for an event. */
async function setEventReminderEnabled(userId, eventId, enabled) {
	const row = (await db.select({ metadata: events.metadata }).from(events).where(eq(events.id, eventId)).limit(1)).at(0);
	if (!row) return;
	const metadata = parseMetadata(row.metadata);
	const existingJobId = typeof metadata.reminderJobId === "string" ? metadata.reminderJobId : null;
	if (existingJobId) await cancelScheduledJob(userId, existingJobId);
	const cleaned = withoutReminder(metadata);
	const next = enabled ? cleaned : {
		...cleaned,
		scheduled: false
	};
	await db.update(events).set({ metadata: JSON.stringify(next) }).where(eq(events.id, eventId));
	if (enabled) await syncEventReminder(userId, eventId);
}
// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/_blake.js
/**
* Internal blake permutation table.
* Rows `0..9` serve BLAKE2s, rows `0..11` serve BLAKE2b with `10..11 = 0..1`, and Blake1 also
* reuses the later rows shown below. Blake1 expands rounds `10..15` as `SIGMA[i % 10]`, so rows
* `10..15` intentionally repeat rows `0..5` for the 14-round (256) and 16-round (512) variants.
*/
var BSIGMA = /* @__PURE__ */ (() => {
	const hex = "0123456789abcdefea489fd61c02b753b8c052fdae3671947931dcbe265a40f8905724afe1bc683d2c6a0b834d75fe19c51fed4a0763928bdb7ec13950f4862a6fe9b308c2d714a5a2847615fb9e3cd0";
	const t = /* @__PURE__ */ new Uint8Array(256);
	for (let i = 0; i < 256; i++) t[i] = parseInt(hex[i % 160], 16);
	return t;
})();
// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/blake2.js
/**
* blake2b (64-bit) & blake2s (8 to 32-bit) hash functions.
* BLAKE2s is generally faster in JS because the language has no native u64 arithmetic.
* @module
*/
var B2_KEYS = [
	"dkLen",
	"key",
	"salt",
	"personalization"
];
var B2B_IV = /* @__PURE__ */ Int32Array.from([
	0xf3bcc908,
	0x6a09e667,
	0x84caa73b,
	0xbb67ae85,
	0xfe94f82b,
	0x3c6ef372,
	0x5f1d36f1,
	0xa54ff53a,
	0xade682d1,
	0x510e527f,
	725511199,
	0x9b05688c,
	0xfb41bd6b,
	528734635,
	327033209,
	0x5be0cd19
]);
var BSIGMA2 = /* @__PURE__ */ (() => {
	const t = /* @__PURE__ */ new Uint8Array(192);
	for (let i = 0; i < 192; i++) t[i] = BSIGMA[i] << 1;
	return t;
})();
var swapWordsIfBE = swap32IfBE;
function checkBlake2Opts(outputLen, opts = {}, keyLen, saltLen, persLen) {
	anumber(keyLen);
	if (outputLen <= 0 || outputLen > keyLen) throw new Error("\"dkLen\" must be 1.." + keyLen + ", got " + outputLen);
	const { key, salt, personalization } = opts;
	if (key !== void 0 && (key.length < 1 || key.length > keyLen)) throw new Error("\"key\" expected to be undefined or of length=1.." + keyLen);
	if (salt !== void 0) abytes(salt, saltLen, "salt");
	if (personalization !== void 0) abytes(personalization, persLen, "personalization");
}
/** Internal base class for BLAKE2. */
var _BLAKE2 = class {
	S;
	buffer;
	buffer32;
	words;
	finished = false;
	destroyed = false;
	length = 0;
	pos = 0;
	blockLen;
	outputLen;
	canXOF = false;
	constructor(blockLen, outputLen, words) {
		anumber(blockLen);
		anumber(outputLen);
		this.blockLen = blockLen;
		this.outputLen = outputLen;
		this.buffer = new Uint8Array(blockLen);
		this.words = words || Uint32Array;
		this.buffer32 = new this.words(this.buffer.buffer, 0, blockLen >>> 2);
	}
	update(data) {
		aexists(this);
		abytes(data);
		const { blockLen, buffer, buffer32 } = this;
		const len = data.length;
		const offset = data.byteOffset;
		const buf = data.buffer;
		for (let pos = 0; pos < len;) {
			if (this.pos === blockLen) {
				swapWordsIfBE(buffer32);
				this.compress(buffer32, 0, false);
				swapWordsIfBE(buffer32);
				this.pos = 0;
			}
			const take = Math.min(blockLen - this.pos, len - pos);
			const dataOffset = offset + pos;
			if (take === blockLen && !(dataOffset % 4) && pos + take < len) {
				const data32 = new this.words(buf, dataOffset, Math.floor((len - pos) / 4));
				swapWordsIfBE(data32);
				for (let pos32 = 0; pos + blockLen < len; pos32 += buffer32.length, pos += blockLen) {
					this.length += blockLen;
					this.compress(data32, pos32, false);
				}
				swapWordsIfBE(data32);
				continue;
			}
			buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
			this.pos += take;
			this.length += take;
			pos += take;
		}
		return this;
	}
	digestInto(out) {
		aexists(this);
		aoutput(out, this);
		if (out.byteOffset & 3) throw new RangeError("\"output\" expected 4-byte aligned byteOffset, got " + out.byteOffset);
		const { pos, buffer32 } = this;
		this.finished = true;
		this.buffer.fill(0, pos);
		swapWordsIfBE(buffer32);
		this.compress(buffer32, 0, true);
		swapWordsIfBE(buffer32);
		const state = this.get();
		const out32 = out === this.buffer ? buffer32 : u32(out);
		const full = Math.floor(this.outputLen / 4);
		for (let i = 0; i < full; i++) out32[i] = swap8IfBE(state[i]);
		const tail = this.outputLen % 4;
		if (!tail) return;
		const off = full * 4;
		const word = state[full];
		for (let i = 0; i < tail; i++) out[off + i] = word >>> 8 * i;
	}
	digest() {
		const { buffer, outputLen } = this;
		this.digestInto(buffer);
		const res = buffer.slice(0, outputLen);
		this.destroy();
		return res;
	}
	_cloneInto(to) {
		const { buffer, length, finished, destroyed, outputLen, pos } = this;
		to ||= new this.constructor({ dkLen: outputLen });
		if (this.S) to.S.set(this.S);
		to.buffer.set(buffer);
		to.destroyed = destroyed;
		to.finished = finished;
		to.length = length;
		to.pos = pos;
		to.outputLen = outputLen;
		return to;
	}
	clone() {
		return this._cloneInto();
	}
};
/** Internal blake2b hash class with state stored as LE u32 low/high halves. */
var _BLAKE2b = class extends _BLAKE2 {
	S = B2B_IV.slice();
	constructor(opts = {}) {
		opts = checkOpts({}, opts, "opts", B2_KEYS);
		const olen = opts.dkLen === void 0 ? 64 : opts.dkLen;
		super(128, olen, Int32Array);
		checkBlake2Opts(olen, opts, 64, 16, 16);
		let { key, personalization, salt } = opts;
		let keyLength = 0;
		if (key !== void 0) {
			abytes(key, void 0, "key");
			keyLength = key.length;
		}
		const H = this.S;
		H[0] ^= this.outputLen | keyLength << 8 | 16842752;
		if (salt !== void 0) {
			const slt = u32(copyBytes(salt));
			for (let i = 0; i < 4; i++) H[8 + i] ^= swap8IfBE(slt[i]);
		}
		if (personalization !== void 0) {
			const pers = u32(copyBytes(personalization));
			for (let i = 0; i < 4; i++) H[12 + i] ^= swap8IfBE(pers[i]);
		}
		if (key !== void 0) {
			const tmp = new Uint8Array(this.blockLen);
			tmp.set(key);
			this.update(tmp);
			clean(tmp);
		}
	}
	get() {
		return this.S;
	}
	compress(msg, offset, isLast) {
		const length = this.length, H = this.S;
		let v0l = H[0], v0h = H[1];
		let v1l = H[2], v1h = H[3];
		let v2l = H[4], v2h = H[5];
		let v3l = H[6], v3h = H[7];
		let v4l = H[8], v4h = H[9];
		let v5l = H[10], v5h = H[11];
		let v6l = H[12], v6h = H[13];
		let v7l = H[14], v7h = H[15];
		let v8l = B2B_IV[0], v8h = B2B_IV[1];
		let v9l = B2B_IV[2], v9h = B2B_IV[3];
		let v10l = B2B_IV[4], v10h = B2B_IV[5];
		let v11l = B2B_IV[6], v11h = B2B_IV[7];
		let v12l = B2B_IV[8] ^ (length | 0), v12h = B2B_IV[9] ^ (length / 4294967296 | 0);
		let v13l = B2B_IV[10], v13h = B2B_IV[11];
		let v14l = isLast ? ~B2B_IV[12] : B2B_IV[12], v14h = isLast ? ~B2B_IV[13] : B2B_IV[13];
		let v15l = B2B_IV[14], v15h = B2B_IV[15];
		let xh = 0, xl = 0, m = 0;
		const S = BSIGMA2;
		for (let j = 0; j < 192; j += 16) {
			m = S[j];
			xl = v0l + v4l | 0;
			xh = +(xl >>> 0 < v0l >>> 0);
			v0l = xl + msg[offset + m] | 0;
			xh = xh + +(v0l >>> 0 < xl >>> 0) | 0;
			v0h = ((v0h + v4h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v12h ^ v0h;
			xl = v12l ^ v0l;
			v12h = xl;
			v12l = xh;
			xl = v8l + v12l | 0;
			v8h = (v8h + v12h | 0) + +(xl >>> 0 < v8l >>> 0) | 0;
			v8l = xl;
			xh = v4h ^ v8h;
			xl = v4l ^ v8l;
			v4h = xh >>> 24 | xl << 8;
			v4l = xh << 8 | xl >>> 24;
			m = S[j + 1];
			xl = v0l + v4l | 0;
			xh = +(xl >>> 0 < v0l >>> 0);
			v0l = xl + msg[offset + m] | 0;
			xh = xh + +(v0l >>> 0 < xl >>> 0) | 0;
			v0h = ((v0h + v4h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v12h ^ v0h;
			xl = v12l ^ v0l;
			v12h = xh >>> 16 | xl << 16;
			v12l = xh << 16 | xl >>> 16;
			xl = v8l + v12l | 0;
			v8h = (v8h + v12h | 0) + +(xl >>> 0 < v8l >>> 0) | 0;
			v8l = xl;
			xh = v4h ^ v8h;
			xl = v4l ^ v8l;
			v4h = xh << 1 | xl >>> 31;
			v4l = xh >>> 31 | xl << 1;
			m = S[j + 2];
			xl = v1l + v5l | 0;
			xh = +(xl >>> 0 < v1l >>> 0);
			v1l = xl + msg[offset + m] | 0;
			xh = xh + +(v1l >>> 0 < xl >>> 0) | 0;
			v1h = ((v1h + v5h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v13h ^ v1h;
			xl = v13l ^ v1l;
			v13h = xl;
			v13l = xh;
			xl = v9l + v13l | 0;
			v9h = (v9h + v13h | 0) + +(xl >>> 0 < v9l >>> 0) | 0;
			v9l = xl;
			xh = v5h ^ v9h;
			xl = v5l ^ v9l;
			v5h = xh >>> 24 | xl << 8;
			v5l = xh << 8 | xl >>> 24;
			m = S[j + 3];
			xl = v1l + v5l | 0;
			xh = +(xl >>> 0 < v1l >>> 0);
			v1l = xl + msg[offset + m] | 0;
			xh = xh + +(v1l >>> 0 < xl >>> 0) | 0;
			v1h = ((v1h + v5h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v13h ^ v1h;
			xl = v13l ^ v1l;
			v13h = xh >>> 16 | xl << 16;
			v13l = xh << 16 | xl >>> 16;
			xl = v9l + v13l | 0;
			v9h = (v9h + v13h | 0) + +(xl >>> 0 < v9l >>> 0) | 0;
			v9l = xl;
			xh = v5h ^ v9h;
			xl = v5l ^ v9l;
			v5h = xh << 1 | xl >>> 31;
			v5l = xh >>> 31 | xl << 1;
			m = S[j + 4];
			xl = v2l + v6l | 0;
			xh = +(xl >>> 0 < v2l >>> 0);
			v2l = xl + msg[offset + m] | 0;
			xh = xh + +(v2l >>> 0 < xl >>> 0) | 0;
			v2h = ((v2h + v6h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v14h ^ v2h;
			xl = v14l ^ v2l;
			v14h = xl;
			v14l = xh;
			xl = v10l + v14l | 0;
			v10h = (v10h + v14h | 0) + +(xl >>> 0 < v10l >>> 0) | 0;
			v10l = xl;
			xh = v6h ^ v10h;
			xl = v6l ^ v10l;
			v6h = xh >>> 24 | xl << 8;
			v6l = xh << 8 | xl >>> 24;
			m = S[j + 5];
			xl = v2l + v6l | 0;
			xh = +(xl >>> 0 < v2l >>> 0);
			v2l = xl + msg[offset + m] | 0;
			xh = xh + +(v2l >>> 0 < xl >>> 0) | 0;
			v2h = ((v2h + v6h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v14h ^ v2h;
			xl = v14l ^ v2l;
			v14h = xh >>> 16 | xl << 16;
			v14l = xh << 16 | xl >>> 16;
			xl = v10l + v14l | 0;
			v10h = (v10h + v14h | 0) + +(xl >>> 0 < v10l >>> 0) | 0;
			v10l = xl;
			xh = v6h ^ v10h;
			xl = v6l ^ v10l;
			v6h = xh << 1 | xl >>> 31;
			v6l = xh >>> 31 | xl << 1;
			m = S[j + 6];
			xl = v3l + v7l | 0;
			xh = +(xl >>> 0 < v3l >>> 0);
			v3l = xl + msg[offset + m] | 0;
			xh = xh + +(v3l >>> 0 < xl >>> 0) | 0;
			v3h = ((v3h + v7h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v15h ^ v3h;
			xl = v15l ^ v3l;
			v15h = xl;
			v15l = xh;
			xl = v11l + v15l | 0;
			v11h = (v11h + v15h | 0) + +(xl >>> 0 < v11l >>> 0) | 0;
			v11l = xl;
			xh = v7h ^ v11h;
			xl = v7l ^ v11l;
			v7h = xh >>> 24 | xl << 8;
			v7l = xh << 8 | xl >>> 24;
			m = S[j + 7];
			xl = v3l + v7l | 0;
			xh = +(xl >>> 0 < v3l >>> 0);
			v3l = xl + msg[offset + m] | 0;
			xh = xh + +(v3l >>> 0 < xl >>> 0) | 0;
			v3h = ((v3h + v7h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v15h ^ v3h;
			xl = v15l ^ v3l;
			v15h = xh >>> 16 | xl << 16;
			v15l = xh << 16 | xl >>> 16;
			xl = v11l + v15l | 0;
			v11h = (v11h + v15h | 0) + +(xl >>> 0 < v11l >>> 0) | 0;
			v11l = xl;
			xh = v7h ^ v11h;
			xl = v7l ^ v11l;
			v7h = xh << 1 | xl >>> 31;
			v7l = xh >>> 31 | xl << 1;
			m = S[j + 8];
			xl = v0l + v5l | 0;
			xh = +(xl >>> 0 < v0l >>> 0);
			v0l = xl + msg[offset + m] | 0;
			xh = xh + +(v0l >>> 0 < xl >>> 0) | 0;
			v0h = ((v0h + v5h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v15h ^ v0h;
			xl = v15l ^ v0l;
			v15h = xl;
			v15l = xh;
			xl = v10l + v15l | 0;
			v10h = (v10h + v15h | 0) + +(xl >>> 0 < v10l >>> 0) | 0;
			v10l = xl;
			xh = v5h ^ v10h;
			xl = v5l ^ v10l;
			v5h = xh >>> 24 | xl << 8;
			v5l = xh << 8 | xl >>> 24;
			m = S[j + 9];
			xl = v0l + v5l | 0;
			xh = +(xl >>> 0 < v0l >>> 0);
			v0l = xl + msg[offset + m] | 0;
			xh = xh + +(v0l >>> 0 < xl >>> 0) | 0;
			v0h = ((v0h + v5h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v15h ^ v0h;
			xl = v15l ^ v0l;
			v15h = xh >>> 16 | xl << 16;
			v15l = xh << 16 | xl >>> 16;
			xl = v10l + v15l | 0;
			v10h = (v10h + v15h | 0) + +(xl >>> 0 < v10l >>> 0) | 0;
			v10l = xl;
			xh = v5h ^ v10h;
			xl = v5l ^ v10l;
			v5h = xh << 1 | xl >>> 31;
			v5l = xh >>> 31 | xl << 1;
			m = S[j + 10];
			xl = v1l + v6l | 0;
			xh = +(xl >>> 0 < v1l >>> 0);
			v1l = xl + msg[offset + m] | 0;
			xh = xh + +(v1l >>> 0 < xl >>> 0) | 0;
			v1h = ((v1h + v6h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v12h ^ v1h;
			xl = v12l ^ v1l;
			v12h = xl;
			v12l = xh;
			xl = v11l + v12l | 0;
			v11h = (v11h + v12h | 0) + +(xl >>> 0 < v11l >>> 0) | 0;
			v11l = xl;
			xh = v6h ^ v11h;
			xl = v6l ^ v11l;
			v6h = xh >>> 24 | xl << 8;
			v6l = xh << 8 | xl >>> 24;
			m = S[j + 11];
			xl = v1l + v6l | 0;
			xh = +(xl >>> 0 < v1l >>> 0);
			v1l = xl + msg[offset + m] | 0;
			xh = xh + +(v1l >>> 0 < xl >>> 0) | 0;
			v1h = ((v1h + v6h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v12h ^ v1h;
			xl = v12l ^ v1l;
			v12h = xh >>> 16 | xl << 16;
			v12l = xh << 16 | xl >>> 16;
			xl = v11l + v12l | 0;
			v11h = (v11h + v12h | 0) + +(xl >>> 0 < v11l >>> 0) | 0;
			v11l = xl;
			xh = v6h ^ v11h;
			xl = v6l ^ v11l;
			v6h = xh << 1 | xl >>> 31;
			v6l = xh >>> 31 | xl << 1;
			m = S[j + 12];
			xl = v2l + v7l | 0;
			xh = +(xl >>> 0 < v2l >>> 0);
			v2l = xl + msg[offset + m] | 0;
			xh = xh + +(v2l >>> 0 < xl >>> 0) | 0;
			v2h = ((v2h + v7h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v13h ^ v2h;
			xl = v13l ^ v2l;
			v13h = xl;
			v13l = xh;
			xl = v8l + v13l | 0;
			v8h = (v8h + v13h | 0) + +(xl >>> 0 < v8l >>> 0) | 0;
			v8l = xl;
			xh = v7h ^ v8h;
			xl = v7l ^ v8l;
			v7h = xh >>> 24 | xl << 8;
			v7l = xh << 8 | xl >>> 24;
			m = S[j + 13];
			xl = v2l + v7l | 0;
			xh = +(xl >>> 0 < v2l >>> 0);
			v2l = xl + msg[offset + m] | 0;
			xh = xh + +(v2l >>> 0 < xl >>> 0) | 0;
			v2h = ((v2h + v7h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v13h ^ v2h;
			xl = v13l ^ v2l;
			v13h = xh >>> 16 | xl << 16;
			v13l = xh << 16 | xl >>> 16;
			xl = v8l + v13l | 0;
			v8h = (v8h + v13h | 0) + +(xl >>> 0 < v8l >>> 0) | 0;
			v8l = xl;
			xh = v7h ^ v8h;
			xl = v7l ^ v8l;
			v7h = xh << 1 | xl >>> 31;
			v7l = xh >>> 31 | xl << 1;
			m = S[j + 14];
			xl = v3l + v4l | 0;
			xh = +(xl >>> 0 < v3l >>> 0);
			v3l = xl + msg[offset + m] | 0;
			xh = xh + +(v3l >>> 0 < xl >>> 0) | 0;
			v3h = ((v3h + v4h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v14h ^ v3h;
			xl = v14l ^ v3l;
			v14h = xl;
			v14l = xh;
			xl = v9l + v14l | 0;
			v9h = (v9h + v14h | 0) + +(xl >>> 0 < v9l >>> 0) | 0;
			v9l = xl;
			xh = v4h ^ v9h;
			xl = v4l ^ v9l;
			v4h = xh >>> 24 | xl << 8;
			v4l = xh << 8 | xl >>> 24;
			m = S[j + 15];
			xl = v3l + v4l | 0;
			xh = +(xl >>> 0 < v3l >>> 0);
			v3l = xl + msg[offset + m] | 0;
			xh = xh + +(v3l >>> 0 < xl >>> 0) | 0;
			v3h = ((v3h + v4h | 0) + msg[offset + m + 1] | 0) + xh | 0;
			xh = v14h ^ v3h;
			xl = v14l ^ v3l;
			v14h = xh >>> 16 | xl << 16;
			v14l = xh << 16 | xl >>> 16;
			xl = v9l + v14l | 0;
			v9h = (v9h + v14h | 0) + +(xl >>> 0 < v9l >>> 0) | 0;
			v9l = xl;
			xh = v4h ^ v9h;
			xl = v4l ^ v9l;
			v4h = xh << 1 | xl >>> 31;
			v4l = xh >>> 31 | xl << 1;
		}
		H[0] ^= v0l ^ v8l;
		H[1] ^= v0h ^ v8h;
		H[2] ^= v1l ^ v9l;
		H[3] ^= v1h ^ v9h;
		H[4] ^= v2l ^ v10l;
		H[5] ^= v2h ^ v10h;
		H[6] ^= v3l ^ v11l;
		H[7] ^= v3h ^ v11h;
		H[8] ^= v4l ^ v12l;
		H[9] ^= v4h ^ v12h;
		H[10] ^= v5l ^ v13l;
		H[11] ^= v5h ^ v13h;
		H[12] ^= v6l ^ v14l;
		H[13] ^= v6h ^ v14h;
		H[14] ^= v7l ^ v15l;
		H[15] ^= v7h ^ v15h;
	}
	destroy() {
		this.destroyed = true;
		clean(this.buffer32, this.S);
	}
};
/**
* Blake2b hash function. 64-bit.
* @param msg - message that would be hashed
* @param opts - Optional output, MAC, salt, and personalization settings.
*   `dkLen` must be 1..64 bytes; `salt` and `personalization`, if present,
*   must be 16 bytes each. See {@link Blake2Opts}.
* @returns Digest bytes.
* @example
* Hash a message with Blake2b.
* ```ts
* blake2b(new Uint8Array([97, 98, 99]));
* ```
* @example
* Hash a message with Blake2b while selecting output, MAC, salt, and personalization settings.
* ```ts
* blake2b(new Uint8Array([97, 98, 99]), {
*   dkLen: 32,
*   key: new Uint8Array(32),
*   salt: new Uint8Array(16),
*   personalization: new Uint8Array(16),
* });
* ```
*/
var blake2b = /* @__PURE__ */ _createHasher((opts) => new _BLAKE2b(opts));
// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/argon2.js
/**
* Argon2 KDF from RFC 9106. Can be used to create a key from password and salt.
* We suggest to use Scrypt. JS Argon is 3-4x slower than native code because of 64-bitness:
* * argon uses uint64, but JS doesn't have fast uint64array: each u64 lives as two u32 halves
* * u64 multiply-high is emulated; the exact high half is recovered from a f64 product (see `P`)
* * the permutation `P` keeps its whole 16-word state in 32 u32 locals per register group,
*   with the four independent G chains interleaved so the CPU can overlap their latency chains;
*   one half-round of code runs twice, with the diagonal step reached by renaming locals
* @module
*/
var AT = {
	Argon2d: 0,
	Argon2i: 1,
	Argon2id: 2
};
var ARGON2_SYNC_POINTS = 4;
var abytesOrZero = (buf, errorTitle = "") => {
	if (buf === void 0) return Uint8Array.of();
	return kdfInputToBytes(buf, errorTitle);
};
var A2_BUF = /* @__PURE__ */ new Int32Array(768);
var fHi = (a, b, rl) => ((a >>> 0) + .5) * 4656612873077393e-25 * ((b >>> 0) + .5) - (rl ^ -0x80000000) * 23283064365386963e-26 | 0;
function P(s, d) {
	s &= 511;
	d &= 1023;
	let rl = 0, xl = 0, xh = 0;
	let V00l = A2_BUF[s], V00h = A2_BUF[s + 1];
	let V01l = A2_BUF[s + 2], V01h = A2_BUF[s + 3];
	let V02l = A2_BUF[s + 4], V02h = A2_BUF[s + 5];
	let V03l = A2_BUF[s + 6], V03h = A2_BUF[s + 7];
	let V04l = A2_BUF[s + 8], V04h = A2_BUF[s + 9];
	let V05l = A2_BUF[s + 10], V05h = A2_BUF[s + 11];
	let V06l = A2_BUF[s + 12], V06h = A2_BUF[s + 13];
	let V07l = A2_BUF[s + 14], V07h = A2_BUF[s + 15];
	let V08l = A2_BUF[s + 16], V08h = A2_BUF[s + 17];
	let V09l = A2_BUF[s + 18], V09h = A2_BUF[s + 19];
	let V10l = A2_BUF[s + 20], V10h = A2_BUF[s + 21];
	let V11l = A2_BUF[s + 22], V11h = A2_BUF[s + 23];
	let V12l = A2_BUF[s + 24], V12h = A2_BUF[s + 25];
	let V13l = A2_BUF[s + 26], V13h = A2_BUF[s + 27];
	let V14l = A2_BUF[s + 28], V14h = A2_BUF[s + 29];
	let V15l = A2_BUF[s + 30], V15h = A2_BUF[s + 31];
	for (let r = 0;; r++) {
		rl = (V00l + V04l | 0) + (Math.imul(V00l, V04l) << 1) | 0;
		V00h = (V00h + V04h | 0) + fHi(V00l, V04l, rl) | 0;
		V00l = rl;
		xh = V12h ^ V00h;
		V12h = V12l ^ V00l;
		V12l = xh;
		rl = (V01l + V05l | 0) + (Math.imul(V01l, V05l) << 1) | 0;
		V01h = (V01h + V05h | 0) + fHi(V01l, V05l, rl) | 0;
		V01l = rl;
		xh = V13h ^ V01h;
		V13h = V13l ^ V01l;
		V13l = xh;
		rl = (V02l + V06l | 0) + (Math.imul(V02l, V06l) << 1) | 0;
		V02h = (V02h + V06h | 0) + fHi(V02l, V06l, rl) | 0;
		V02l = rl;
		xh = V14h ^ V02h;
		V14h = V14l ^ V02l;
		V14l = xh;
		rl = (V03l + V07l | 0) + (Math.imul(V03l, V07l) << 1) | 0;
		V03h = (V03h + V07h | 0) + fHi(V03l, V07l, rl) | 0;
		V03l = rl;
		xh = V15h ^ V03h;
		V15h = V15l ^ V03l;
		V15l = xh;
		rl = (V08l + V12l | 0) + (Math.imul(V08l, V12l) << 1) | 0;
		V08h = (V08h + V12h | 0) + fHi(V08l, V12l, rl) | 0;
		V08l = rl;
		xh = V04h ^ V08h;
		xl = V04l ^ V08l;
		V04h = xh >>> 24 | xl << 8;
		V04l = xh << 8 | xl >>> 24;
		rl = (V09l + V13l | 0) + (Math.imul(V09l, V13l) << 1) | 0;
		V09h = (V09h + V13h | 0) + fHi(V09l, V13l, rl) | 0;
		V09l = rl;
		xh = V05h ^ V09h;
		xl = V05l ^ V09l;
		V05h = xh >>> 24 | xl << 8;
		V05l = xh << 8 | xl >>> 24;
		rl = (V10l + V14l | 0) + (Math.imul(V10l, V14l) << 1) | 0;
		V10h = (V10h + V14h | 0) + fHi(V10l, V14l, rl) | 0;
		V10l = rl;
		xh = V06h ^ V10h;
		xl = V06l ^ V10l;
		V06h = xh >>> 24 | xl << 8;
		V06l = xh << 8 | xl >>> 24;
		rl = (V11l + V15l | 0) + (Math.imul(V11l, V15l) << 1) | 0;
		V11h = (V11h + V15h | 0) + fHi(V11l, V15l, rl) | 0;
		V11l = rl;
		xh = V07h ^ V11h;
		xl = V07l ^ V11l;
		V07h = xh >>> 24 | xl << 8;
		V07l = xh << 8 | xl >>> 24;
		rl = (V00l + V04l | 0) + (Math.imul(V00l, V04l) << 1) | 0;
		V00h = (V00h + V04h | 0) + fHi(V00l, V04l, rl) | 0;
		V00l = rl;
		xh = V12h ^ V00h;
		xl = V12l ^ V00l;
		V12h = xh >>> 16 | xl << 16;
		V12l = xh << 16 | xl >>> 16;
		rl = (V01l + V05l | 0) + (Math.imul(V01l, V05l) << 1) | 0;
		V01h = (V01h + V05h | 0) + fHi(V01l, V05l, rl) | 0;
		V01l = rl;
		xh = V13h ^ V01h;
		xl = V13l ^ V01l;
		V13h = xh >>> 16 | xl << 16;
		V13l = xh << 16 | xl >>> 16;
		rl = (V02l + V06l | 0) + (Math.imul(V02l, V06l) << 1) | 0;
		V02h = (V02h + V06h | 0) + fHi(V02l, V06l, rl) | 0;
		V02l = rl;
		xh = V14h ^ V02h;
		xl = V14l ^ V02l;
		V14h = xh >>> 16 | xl << 16;
		V14l = xh << 16 | xl >>> 16;
		rl = (V03l + V07l | 0) + (Math.imul(V03l, V07l) << 1) | 0;
		V03h = (V03h + V07h | 0) + fHi(V03l, V07l, rl) | 0;
		V03l = rl;
		xh = V15h ^ V03h;
		xl = V15l ^ V03l;
		V15h = xh >>> 16 | xl << 16;
		V15l = xh << 16 | xl >>> 16;
		rl = (V08l + V12l | 0) + (Math.imul(V08l, V12l) << 1) | 0;
		V08h = (V08h + V12h | 0) + fHi(V08l, V12l, rl) | 0;
		V08l = rl;
		xh = V04h ^ V08h;
		xl = V04l ^ V08l;
		V04h = xh << 1 | xl >>> 31;
		V04l = xh >>> 31 | xl << 1;
		rl = (V09l + V13l | 0) + (Math.imul(V09l, V13l) << 1) | 0;
		V09h = (V09h + V13h | 0) + fHi(V09l, V13l, rl) | 0;
		V09l = rl;
		xh = V05h ^ V09h;
		xl = V05l ^ V09l;
		V05h = xh << 1 | xl >>> 31;
		V05l = xh >>> 31 | xl << 1;
		rl = (V10l + V14l | 0) + (Math.imul(V10l, V14l) << 1) | 0;
		V10h = (V10h + V14h | 0) + fHi(V10l, V14l, rl) | 0;
		V10l = rl;
		xh = V06h ^ V10h;
		xl = V06l ^ V10l;
		V06h = xh << 1 | xl >>> 31;
		V06l = xh >>> 31 | xl << 1;
		rl = (V11l + V15l | 0) + (Math.imul(V11l, V15l) << 1) | 0;
		V11h = (V11h + V15h | 0) + fHi(V11l, V15l, rl) | 0;
		V11l = rl;
		xh = V07h ^ V11h;
		xl = V07l ^ V11l;
		V07h = xh << 1 | xl >>> 31;
		V07l = xh >>> 31 | xl << 1;
		if (r) break;
		xl = V04l;
		V04l = V05l;
		V05l = V06l;
		V06l = V07l;
		V07l = xl;
		xh = V04h;
		V04h = V05h;
		V05h = V06h;
		V06h = V07h;
		V07h = xh;
		xl = V08l;
		V08l = V10l;
		V10l = xl;
		xl = V09l;
		V09l = V11l;
		V11l = xl;
		xh = V08h;
		V08h = V10h;
		V10h = xh;
		xh = V09h;
		V09h = V11h;
		V11h = xh;
		xl = V15l;
		V15l = V14l;
		V14l = V13l;
		V13l = V12l;
		V12l = xl;
		xh = V15h;
		V15h = V14h;
		V14h = V13h;
		V13h = V12h;
		V12h = xh;
	}
	A2_BUF[d] = V00l;
	A2_BUF[d + 1] = V00h;
	A2_BUF[d + 2] = V01l;
	A2_BUF[d + 3] = V01h;
	A2_BUF[d + 32] = V02l;
	A2_BUF[d + 33] = V02h;
	A2_BUF[d + 34] = V03l;
	A2_BUF[d + 35] = V03h;
	A2_BUF[d + 64] = V07l;
	A2_BUF[d + 65] = V07h;
	A2_BUF[d + 66] = V04l;
	A2_BUF[d + 67] = V04h;
	A2_BUF[d + 96] = V05l;
	A2_BUF[d + 97] = V05h;
	A2_BUF[d + 98] = V06l;
	A2_BUF[d + 99] = V06h;
	A2_BUF[d + 128] = V10l;
	A2_BUF[d + 129] = V10h;
	A2_BUF[d + 130] = V11l;
	A2_BUF[d + 131] = V11h;
	A2_BUF[d + 160] = V08l;
	A2_BUF[d + 161] = V08h;
	A2_BUF[d + 162] = V09l;
	A2_BUF[d + 163] = V09h;
	A2_BUF[d + 192] = V13l;
	A2_BUF[d + 193] = V13h;
	A2_BUF[d + 194] = V14l;
	A2_BUF[d + 195] = V14h;
	A2_BUF[d + 224] = V15l;
	A2_BUF[d + 225] = V15h;
	A2_BUF[d + 226] = V12l;
	A2_BUF[d + 227] = V12h;
}
function block(x, xPos, yPos, outPos, xorOut) {
	xPos &= 0x3fffffff;
	yPos &= 0x3fffffff;
	outPos &= 0x3fffffff;
	for (let i = 0; i < 256; i += 4) {
		A2_BUF[i] = x[xPos + i] ^ x[yPos + i];
		A2_BUF[i + 1] = x[xPos + i + 1] ^ x[yPos + i + 1];
		A2_BUF[i + 2] = x[xPos + i + 2] ^ x[yPos + i + 2];
		A2_BUF[i + 3] = x[xPos + i + 3] ^ x[yPos + i + 3];
	}
	P(0, 256);
	P(32, 260);
	P(64, 264);
	P(96, 268);
	P(128, 272);
	P(160, 276);
	P(192, 280);
	P(224, 284);
	P(256, 512);
	P(288, 516);
	P(320, 520);
	P(352, 524);
	P(384, 528);
	P(416, 532);
	P(448, 536);
	P(480, 540);
	if (xorOut) for (let i = 0; i < 256; i += 4) {
		x[outPos + i] ^= A2_BUF[i] ^ A2_BUF[512 + i];
		x[outPos + i + 1] ^= A2_BUF[i + 1] ^ A2_BUF[513 + i];
		x[outPos + i + 2] ^= A2_BUF[i + 2] ^ A2_BUF[514 + i];
		x[outPos + i + 3] ^= A2_BUF[i + 3] ^ A2_BUF[515 + i];
	}
	else for (let i = 0; i < 256; i += 4) {
		x[outPos + i] = A2_BUF[i] ^ A2_BUF[512 + i];
		x[outPos + i + 1] = A2_BUF[i + 1] ^ A2_BUF[513 + i];
		x[outPos + i + 2] = A2_BUF[i + 2] ^ A2_BUF[514 + i];
		x[outPos + i + 3] = A2_BUF[i + 3] ^ A2_BUF[515 + i];
	}
}
function Hp(A, dkLen) {
	const A8 = u8(A);
	const T = /* @__PURE__ */ new Uint32Array(1);
	const T8 = u8(T);
	T[0] = swap8IfBE(dkLen);
	const first = blake2b.create({ dkLen: Math.min(dkLen, 64) });
	let V;
	try {
		V = first.update(T8).update(A8).digest();
	} catch (error) {
		first.destroy();
		throw error;
	}
	if (dkLen <= 64) return V;
	let out;
	try {
		out = new Uint8Array(dkLen);
		out.set(V.subarray(0, 32));
		let pos = 32;
		const init = blake2b.create();
		const Vh = blake2b.create();
		try {
			for (; dkLen - pos > 64; pos += 32) {
				init._cloneInto(Vh).update(V).digestInto(V);
				out.set(V.subarray(0, 32), pos);
			}
		} finally {
			Vh.destroy();
			init.destroy();
		}
		const last = blake2b.create({ dkLen: dkLen - pos });
		try {
			last.update(V).digestInto(out.subarray(pos));
		} finally {
			last.destroy();
		}
		return out;
	} catch (error) {
		if (out) clean(out);
		throw error;
	} finally {
		clean(V, T);
	}
}
function indexAlpha(r, s, laneLen, segmentLen, index, randL, sameLane = false) {
	let area;
	if (r === 0) {
		if (s === 0) area = index - 1;
		else if (sameLane) area = s * segmentLen + index - 1;
		else area = s * segmentLen + (index == 0 ? -1 : 0);
	} else if (sameLane) area = laneLen - segmentLen + index - 1;
	else area = laneLen - segmentLen + (index == 0 ? -1 : 0);
	const startPos = r !== 0 && s !== 3 ? (s + 1) * segmentLen : 0;
	const randLow = Math.imul(randL, randL);
	const randHigh = (randL * randL - (randLow >>> 0)) * 23283064365386963e-26 + .5 >>> 0;
	const areaLow = Math.imul(area, randHigh);
	const areaHigh = (area * randHigh - (areaLow >>> 0)) * 23283064365386963e-26 + .5 | 0;
	const pos = startPos + (area - 1 - areaHigh);
	return pos >= laneLen ? pos - laneLen : pos;
}
var maxUint32 = 4294967296;
var ARGON2_DEFAULT_MEMORY = 1048576;
var ARGON2_DEFAULT_MAXMEM = 0x40000000;
function isU32(num) {
	return Number.isSafeInteger(num) && num >= 0 && num < maxUint32;
}
var ARGON2_KEYS = [
	"t",
	"m",
	"p",
	"version",
	"key",
	"personalization",
	"dkLen",
	"asyncTick",
	"maxmem",
	"onProgress"
];
function argon2Opts(opts = {}) {
	opts = checkOpts({}, opts, "opts", ARGON2_KEYS);
	const merged = Object.assign(Object.create(null), {
		t: 3,
		m: ARGON2_DEFAULT_MEMORY,
		p: 1,
		version: 19,
		dkLen: 32,
		maxmem: ARGON2_DEFAULT_MAXMEM,
		asyncTick: 10
	});
	for (let [k, v] of Object.entries(opts)) if (v !== void 0) merged[k] = v;
	const { dkLen, p, m, t, version, onProgress, asyncTick } = merged;
	anumber(dkLen, "dkLen");
	anumber(p, "p");
	anumber(m, "m");
	anumber(t, "t");
	if (!isU32(dkLen) || dkLen < 4) throw new RangeError("\"dkLen\" must be 4..");
	_checkOutputLength(dkLen, "dkLen");
	if (!isU32(p) || p < 1 || p >= Math.pow(2, 24)) throw new RangeError("\"p\" must be 1..2^24");
	if (!isU32(m)) throw new RangeError("\"m\" must be 0..2^32");
	if (!isU32(t) || t < 1) throw new RangeError("\"t\" (iterations) must be 1..2^32");
	if (onProgress !== void 0 && typeof onProgress !== "function") throw new TypeError("\"onProgress\" must be a function");
	anumber(asyncTick, "asyncTick");
	if (!isU32(m) || m < 8 * p) throw new RangeError("\"m\" (memory) must be at least 8*p bytes");
	anumber(version, "version");
	if (version !== 16 && version !== 19) throw new RangeError("\"version\" must be 0x10 or 0x13, got " + version);
	return merged;
}
function argon2InitialHash(password, salt, type, opts) {
	const ownedInputs = [];
	const BUF = /* @__PURE__ */ new Uint32Array(1);
	const BUF8 = u8(BUF);
	let h;
	let H0;
	let succeeded = false;
	const rememberOwned = (input, bytes) => {
		if (typeof input === "string") ownedInputs.push(bytes);
		return bytes;
	};
	try {
		const passwordBytes = rememberOwned(password, kdfInputToBytes(password, "password"));
		const saltBytes = rememberOwned(salt, kdfInputToBytes(salt, "salt"));
		if (!isU32(passwordBytes.length)) throw new RangeError("\"password\" must be less of length 1..4Gb");
		if (!isU32(saltBytes.length) || saltBytes.length < 8) throw new RangeError("\"salt\" must be of length 8..4Gb");
		if (!Object.values(AT).includes(type)) throw new Error("\"type\" was invalid");
		let { p, dkLen, m, t, version, key, personalization, maxmem, onProgress, asyncTick } = argon2Opts(opts);
		const keyInput = key;
		key = rememberOwned(keyInput, abytesOrZero(keyInput, "key"));
		const personalizationInput = personalization;
		personalization = rememberOwned(personalizationInput, abytesOrZero(personalizationInput, "personalization"));
		if (!isU32(key.length)) throw new RangeError("\"key\" must be of length 0..4Gb");
		if (!isU32(personalization.length)) throw new RangeError("\"personalization\" must be of length 0..4Gb");
		h = blake2b.create();
		for (let item of [
			p,
			dkLen,
			m,
			t,
			version,
			type
		]) {
			BUF[0] = swap8IfBE(item);
			h.update(BUF8);
		}
		for (let i of [
			passwordBytes,
			saltBytes,
			key,
			personalization
		]) {
			BUF[0] = swap8IfBE(i.length);
			h.update(BUF8).update(i);
		}
		H0 = /* @__PURE__ */ new Uint32Array(18);
		h.digestInto(u8(H0));
		succeeded = true;
		return {
			H0,
			p,
			dkLen,
			m,
			t,
			version,
			maxmem,
			onProgress,
			asyncTick
		};
	} finally {
		if (h) h.destroy();
		clean(BUF, ...ownedInputs);
		if (!succeeded && H0) clean(H0);
	}
}
function argon2Init(password, salt, type, opts) {
	const { H0, p, dkLen, m, t, version, maxmem, onProgress, asyncTick } = argon2InitialHash(password, salt, type, opts);
	let B;
	try {
		const lanes = p;
		const mP = 4 * p * Math.floor(m / (ARGON2_SYNC_POINTS * p));
		const laneLen = Math.floor(mP / p);
		const segmentLen = Math.floor(laneLen / ARGON2_SYNC_POINTS);
		const memUsed = mP * 1024;
		anumber(maxmem, "maxmem");
		if (!isU32(maxmem)) throw new RangeError("\"maxmem\" expected <2**32, got " + maxmem);
		if (memUsed > maxmem) throw new RangeError("\"maxmem\" limit was hit: memUsed(mP*1024)=" + memUsed + ", maxmem=" + maxmem);
		if (dkLen > maxmem) throw new RangeError("\"maxmem\" limit was hit: dkLen=" + dkLen + ", maxmem=" + maxmem);
		B = new Int32Array(memUsed / 4);
		for (let l = 0; l < p; l++) {
			const i = 256 * laneLen * l;
			H0[17] = swap8IfBE(l);
			for (let j = 0; j < 2; j++) {
				H0[16] = swap8IfBE(j);
				const block = Hp(H0, 1024);
				try {
					B.set(swap32IfBE(u32(block)), i + j * 256);
				} finally {
					clean(block);
				}
			}
		}
		let perBlock;
		if (onProgress) {
			const totalBlock = t * ARGON2_SYNC_POINTS * p * segmentLen - 2 * p;
			const callbackPer = Math.max(Math.floor(totalBlock / 1e4), 1);
			let blockCnt = 0;
			perBlock = () => {
				blockCnt++;
				if (onProgress && (!(blockCnt % callbackPer) || blockCnt === totalBlock)) onProgress(blockCnt / totalBlock);
			};
		}
		return {
			type,
			mP,
			p,
			t,
			version,
			B,
			laneLen,
			lanes,
			segmentLen,
			dkLen,
			perBlock,
			asyncTick
		};
	} catch (error) {
		if (B) clean(B);
		throw error;
	} finally {
		clean(H0);
	}
}
function argon2Output(B, p, laneLen, dkLen) {
	const B_final = /* @__PURE__ */ new Uint32Array(256);
	try {
		for (let l = 0; l < p; l++) for (let j = 0; j < 256; j++) B_final[j] ^= B[256 * (laneLen * l + laneLen - 1) + j];
		return Hp(swap32IfBE(B_final), dkLen);
	} finally {
		clean(B_final);
	}
}
async function argon2Async(type, password, salt, opts) {
	const address = /* @__PURE__ */ new Int32Array(1024);
	const ctx = argon2Init(password, salt, type, opts);
	const { mP, p, t, version, B, laneLen, lanes, segmentLen, perBlock, asyncTick } = ctx;
	try {
		address[262] = mP;
		address[264] = t;
		address[266] = type;
		let ts = Date.now();
		for (let r = 0; r < t; r++) {
			const xorOut = r > 0 && version === 19;
			address[256] = r;
			for (let s = 0; s < ARGON2_SYNC_POINTS; s++) {
				address[260] = s;
				const dataIndependent = type == AT.Argon2i || type == AT.Argon2id && r === 0 && s < 2;
				for (let l = 0; l < p; l++) {
					address[258] = l;
					address[268] = 0;
					let startPos = 0;
					if (r === 0 && s === 0) {
						startPos = 2;
						if (dataIndependent) {
							address[268]++;
							block(address, 256, 512, 768, false);
							block(address, 768, 512, 0, false);
						}
					}
					const laneStart = l * laneLen;
					const laneEnd = laneStart + laneLen - 1;
					let offset = laneStart + s * segmentLen + startPos;
					let prev = offset === laneStart ? laneEnd : offset - 1;
					for (let index = startPos; index < segmentLen; index++, offset++) {
						if (perBlock) {
							clean(A2_BUF);
							perBlock();
						}
						let randL, randH;
						if (dataIndependent) {
							const i128 = index & 127;
							if (i128 === 0) {
								address[268]++;
								block(address, 256, 512, 768, false);
								block(address, 768, 512, 0, false);
							}
							randL = address[2 * i128] >>> 0;
							randH = address[2 * i128 + 1] >>> 0;
						} else {
							const T = 256 * prev;
							randL = B[T] >>> 0;
							randH = B[T + 1] >>> 0;
						}
						const refLane = r === 0 && s === 0 ? l : lanes === 1 ? 0 : randH % lanes;
						const refPos = indexAlpha(r, s, laneLen, segmentLen, index, randL, refLane === l);
						const refBlock = laneLen * refLane + refPos;
						block(B, 256 * prev, 256 * refBlock, offset * 256, xorOut);
						prev = offset;
						const diff = Date.now() - ts;
						if (diff >= 0 && diff < asyncTick) continue;
						clean(A2_BUF);
						await nextTick();
						ts = Date.now();
					}
				}
			}
		}
		return argon2Output(B, p, laneLen, ctx.dkLen);
	} finally {
		clean(A2_BUF, address, B);
	}
}
/**
* Argon2id async, combining i+d, the most popular version from RFC 9106.
* @param password - password or input key material
* @param salt - unique salt value
* @param opts - Argon2 cost and optional tuning parameters. See {@link ArgonOpts}.
* @returns Promise resolving to derived key bytes.
* @throws On wrong argument types. {@link TypeError}
* @throws On wrong argument ranges or values. {@link RangeError}
* @example
* Derive a key with Argon2id asynchronously.
* ```ts
* await argon2idAsync('password', 'salt1234', { t: 1, m: 8, p: 1, dkLen: 32 });
* ```
*/
var argon2idAsync = (password, salt, opts = {}) => argon2Async(AT.Argon2id, password, salt, opts);
// src/lib/vault-crypto.ts
var IV_LENGTH = 16;
var ARGON2_SALT_LENGTH = 32;
var VAULT_ENCRYPTED_FIELDS = [
	"name",
	"url",
	"username",
	"password",
	"notes",
	"customFields",
	"cardNumber",
	"cardholderName",
	"cardExpiry",
	"cardCVV",
	"cardPIN"
];
function looksEncrypted(value) {
	if (typeof value !== "string") return false;
	const trimmed = value.trim();
	if (trimmed.length < 24) return false;
	return /^[A-Za-z0-9+/=]+$/.test(trimmed);
}
function base64ToBytes(value) {
	const normalized = value.trim().replace(/-/g, "+").replace(/_/g, "/");
	const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
	return bytes;
}
function parseKeyToBytes(input) {
	let trimmed = input.trim();
	try {
		trimmed = decodeURIComponent(trimmed);
	} catch {}
	if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
		const bytes = /* @__PURE__ */ new Uint8Array(32);
		for (let index = 0; index < 32; index += 1) bytes[index] = Number.parseInt(trimmed.slice(index * 2, index * 2 + 2), 16);
		return bytes;
	}
	return base64ToBytes(trimmed);
}
function parseSalt(input) {
	const trimmed = input.trim();
	if (/^[0-9a-fA-F]{32,64}$/.test(trimmed)) {
		const bytes = new Uint8Array(trimmed.length / 2);
		for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(trimmed.slice(index * 2, index * 2 + 2), 16);
		return bytes;
	}
	try {
		const bytes = base64ToBytes(trimmed);
		if (bytes.length > 0) return bytes;
	} catch {}
	return new TextEncoder().encode(trimmed);
}
async function importAesKey(bytes, usages) {
	return crypto.subtle.importKey("raw", bytes, {
		name: "AES-GCM",
		length: 256
	}, false, usages);
}
async function decryptBytes(ciphertextBase64, key) {
	const combined = base64ToBytes(ciphertextBase64);
	if (combined.length <= IV_LENGTH) throw new Error("Ciphertext too short for AES-GCM decryption");
	const iv = new Uint8Array(combined.subarray(0, IV_LENGTH));
	const data = new Uint8Array(combined.subarray(IV_LENGTH));
	const decrypted = await crypto.subtle.decrypt({
		name: "AES-GCM",
		iv
	}, key, data);
	return new Uint8Array(decrypted);
}
function bytesToBase64(bytes) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}
async function encryptFieldWithKey(plaintext, key) {
	const iv = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16));
	const data = new TextEncoder().encode(plaintext);
	const encrypted = await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv
	}, key, data);
	const combined = new Uint8Array(16 + encrypted.byteLength);
	combined.set(iv, 0);
	combined.set(new Uint8Array(encrypted), 16);
	return bytesToBase64(combined);
}
async function resolveDek(mekKey, existingWrappedDek) {
	if (existingWrappedDek && existingWrappedDek.trim()) try {
		return {
			dekKey: await importAesKey(await decryptBytes(existingWrappedDek.trim(), mekKey), ["encrypt", "decrypt"]),
			wrappedDek: existingWrappedDek.trim()
		};
	} catch {}
	const fresh = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32));
	return {
		dekKey: await importAesKey(fresh, ["encrypt", "decrypt"]),
		wrappedDek: await encryptFieldWithKey(bytesToBase64(fresh), mekKey)
	};
}
async function sealFields(input, fields, mekBytes, existingWrappedDek) {
	const { dekKey, wrappedDek } = await resolveDek(await importAesKey(mekBytes, ["encrypt", "decrypt"]), existingWrappedDek);
	const encryptedFields = {};
	for (const field of fields) {
		const value = input[field];
		if (value === void 0) continue;
		if (value === null || !value.trim()) {
			encryptedFields[field] = null;
			continue;
		}
		encryptedFields[field] = await encryptFieldWithKey(value, dekKey);
	}
	return {
		encryptedFields,
		wrappedDek
	};
}
async function decryptFieldWithKey(ciphertextBase64, key) {
	const bytes = await decryptBytes(ciphertextBase64, key);
	return new TextDecoder().decode(bytes);
}
async function wrappedDekKey(row, mekKey) {
	if (!row.dek || !row.dek.trim()) return null;
	try {
		return await importAesKey(await decryptBytes(row.dek.trim(), mekKey), ["decrypt"]);
	} catch {
		return null;
	}
}
async function unsealFields(row, fields, mekBytes) {
	const mekKey = await importAesKey(mekBytes, ["decrypt"]);
	const key = await wrappedDekKey(row, mekKey) ?? mekKey;
	const result = {};
	for (const field of fields) {
		const value = row[field];
		if (typeof value !== "string" || !value.trim()) {
			result[field] = null;
			continue;
		}
		try {
			result[field] = await decryptFieldWithKey(value, key);
		} catch {
			result[field] = value;
		}
	}
	return result;
}
async function unsealVaultRow(row, mekBytes) {
	return unsealFields(row, VAULT_ENCRYPTED_FIELDS, mekBytes);
}
function paramsIndicateArgon(params) {
	if (typeof params === "string") return params.includes("Argon2id");
	if (params && typeof params === "object" && "algo" in params) return params.algo === "Argon2id";
	return false;
}
async function createMekForPassword(password) {
	const salt = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32));
	const derived = await argon2idAsync(password, salt, {
		t: 3,
		m: 65536,
		p: 4,
		dkLen: 32
	});
	const kekKey = await importAesKey(new Uint8Array(derived), ["encrypt", "decrypt"]);
	const mekBytes = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32));
	return {
		mekBytes,
		wrappedKey: await encryptFieldWithKey(bytesToBase64(mekBytes), kekKey),
		salt: bytesToBase64(salt),
		params: JSON.stringify({
			algo: "Argon2id",
			memory: 65536,
			iterations: 3,
			parallelism: 4
		})
	};
}
async function deriveMekFromMasterPassword(input) {
	if (!input.password || !input.salt || !input.wrappedKey) return null;
	const saltBytes = parseSalt(input.salt);
	const isArgon = Boolean(input.isArgon || saltBytes.length === ARGON2_SALT_LENGTH || paramsIndicateArgon(input.params));
	const wrapped = parseKeyToBytes(input.wrappedKey);
	if (wrapped.length <= IV_LENGTH) return null;
	const iv = new Uint8Array(wrapped.subarray(0, IV_LENGTH));
	const ciphertext = new Uint8Array(wrapped.subarray(IV_LENGTH));
	const tryDecrypt = async (rawKey) => {
		const key = await importAesKey(rawKey, ["decrypt"]);
		const decrypted = await crypto.subtle.decrypt({
			name: "AES-GCM",
			iv
		}, key, ciphertext);
		return new Uint8Array(decrypted);
	};
	if (isArgon) try {
		const hash = await argon2idAsync(input.password, saltBytes, {
			t: 3,
			m: 65536,
			p: 4,
			dkLen: 32
		});
		return await tryDecrypt(new Uint8Array(hash));
	} catch {}
	const baseMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(input.password), { name: "PBKDF2" }, false, ["deriveBits"]);
	for (const iterations of [6e5, 1e5]) try {
		const bits = await crypto.subtle.deriveBits({
			name: "PBKDF2",
			salt: saltBytes,
			iterations,
			hash: "SHA-256"
		}, baseMaterial, 256);
		return await tryDecrypt(new Uint8Array(bits));
	} catch {}
	return null;
}
async function unwrapDekBase64(row, mekBytes) {
	const wrapped = typeof row.dek === "string" ? row.dek.trim() : "";
	if (!wrapped) return null;
	try {
		return bytesToBase64(await decryptBytes(wrapped, await importAesKey(mekBytes, ["decrypt"])));
	} catch {
		return null;
	}
}
function encodeDekFragment(rawBase64) {
	return rawBase64.trim().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decodeDekFragment(fragment) {
	let value = fragment.trim();
	try {
		value = decodeURIComponent(value);
	} catch {}
	value = value.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "+");
	const pad = (4 - value.length % 4) % 4;
	return value + "=".repeat(pad);
}
async function decryptWithDek(ciphertextBase64, dekBase64) {
	try {
		return await decryptFieldWithKey(ciphertextBase64, await importAesKey(base64ToBytes(dekBase64), ["decrypt"]));
	} catch {
		return null;
	}
}
// src/server/api-v1.ts
var api_v1_exports = /* @__PURE__ */ __exportAll({ apiCreateWorkspace: () => apiCreateWorkspace });
var LIST_LIMIT = 200;
var TOTP_SEALED_FIELDS = [
	"issuer",
	"accountName",
	"url",
	"secretKey"
];
/** API/MCP writes fire installed flows; web writes are handled client-side. */
function emitFlowWrite(surface, userId, kind, action, id, row, workspaceId) {
	dispatchServerFlowEvent({
		userId,
		surface,
		type: `${kind}.${action}`,
		kind,
		id,
		row,
		workspaceId: workspaceId ?? null
	});
}
var SEARCH_LIMIT = 25;
function parseTags(raw) {
	if (!raw) return [];
	try {
		const value = JSON.parse(raw);
		if (Array.isArray(value)) return value.filter((tag) => typeof tag === "string");
	} catch {}
	return raw.split(",").map((tag) => tag.trim()).filter(Boolean);
}
function str(value, max = 2e5) {
	return typeof value === "string" ? value.slice(0, max) : "";
}
function optionalStr(value, max = 500) {
	return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}
function bool(value) {
	return value === true || value === 1 || value === "true";
}
function scopeOk(scopes, resource, field) {
	return scopes.includes(`${resource}:${field}`) || scopes.includes(`${resource}:write`);
}
async function apiProfile(userId, actor) {
	const row = (await db.select({
		id: user.id,
		name: user.name,
		email: user.email,
		username: user.username,
		displayUsername: user.displayUsername
	}).from(user).where(eq(user.id, userId)).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Account not found");
	const billing = await apiBillingStatus(userId);
	return {
		id: row.id,
		auth: "pat",
		scopes: [...actor?.scopes ?? []],
		patId: actor?.tokenId ?? null,
		tier: billing.tier,
		name: row.name,
		email: row.email,
		username: row.username,
		displayUsername: row.displayUsername ?? row.username
	};
}
var ApiError = class extends Error {
	status;
	constructor(status, message) {
		super(message);
		this.status = status;
	}
};
var authAttempts = /* @__PURE__ */ new Map();
function authThrottle(key, max, windowMs) {
	if (authAttempts.size > 5e3) authAttempts.clear();
	const now = Date.now();
	const entry = authAttempts.get(key);
	if (!entry || entry.resetAt <= now) {
		authAttempts.set(key, {
			count: 1,
			resetAt: now + windowMs
		});
		return 0;
	}
	entry.count += 1;
	return entry.count > max ? Math.ceil((entry.resetAt - now) / 1e3) : 0;
}
async function apiAuthStatus(email) {
	if (!email) return {
		signupEnabled: true,
		authMethods: [
			"pat",
			"oauth2",
			"email_password"
		]
	};
	const normalized = email.trim().toLowerCase();
	if (authThrottle(`status:${normalized}`, 10, 6e4) > 0) throw new ApiError(429, "Too many attempts. Wait a minute and try again.");
	return {
		exists: (await db.select({ id: user.id }).from(user).where(eq(user.email, normalized)).limit(1)).length > 0,
		signupEnabled: true
	};
}
var DEFAULT_FEEDBACK_FORM_ID = "6aae3dab003a7247b90a";
function normalizeFeedbackCategory(value) {
	const raw = String(value ?? "").trim().toLowerCase();
	if (raw === "bug" || raw === "bug report" || raw === "issue") return "Bug Report";
	if (raw === "feature" || raw === "feature request") return "Feature Request";
	if (raw === "performance" || raw === "performance issue") return "Performance Issue";
	return "General Feedback";
}
function normalizeFeedbackModules(value) {
	if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean).slice(0, 10);
	if (typeof value === "string") return value.split(",").map((entry) => entry.trim()).filter(Boolean).slice(0, 10);
	return [];
}
async function apiSubmitFeedback(body, submitterId, clientKey) {
	if (authThrottle(`feedback:${clientKey}`, 12, 6e4) > 0) throw new ApiError(429, "Too many reports. Try again in a minute.");
	const details = (str(body.details, 2e4) || str(body.message, 2e4)).trim();
	if (!details) throw new ApiError(400, "A summary or details field is required");
	const title = str(body.title, 200).trim() || details.split("\n")[0].replace(/\s+/g, " ").slice(0, 120) || "Agent report";
	const category = normalizeFeedbackCategory(body.category);
	const modules = normalizeFeedbackModules(body.modules ?? body.module);
	const metadata = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
	const payload = {
		f_category: category,
		f_title: title.slice(0, 200),
		f_details: details.slice(0, 2e4),
		_ghost: {
			...metadata,
			identity_id: submitterId ?? "Anonymous",
			submission_source: str(body.source, 48) || "api"
		}
	};
	if (modules.length > 0) payload.f_module = modules;
	const formId = process.env.FEEDBACK_FORM_ID ?? DEFAULT_FEEDBACK_FORM_ID;
	const id = crypto.randomUUID();
	await db.insert(formResponses).values({
		id,
		formId,
		respondentId: submitterId,
		dataJson: JSON.stringify(payload),
		createdAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	return {
		id,
		formId
	};
}
async function apiListObjects(userId, opts = {}) {
	const filters = [eq(workspaceObjects.userId, userId)];
	if (opts.workspaceId) filters.push(eq(workspaceObjects.workspaceId, opts.workspaceId));
	return (await db.select().from(workspaceObjects).where(and(...filters)).orderBy(desc(workspaceObjects.createdAt)).limit(Math.min(LIST_LIMIT, Math.max(1, opts.limit ?? 50)))).map((row) => ({
		id: row.id,
		workspaceId: row.workspaceId,
		entityKind: row.entityKind,
		entityId: row.entityId,
		userId: row.userId,
		createdAt: row.createdAt
	}));
}
async function apiListIdentities(userId) {
	return (await db.select({
		id: account.id,
		providerId: account.providerId,
		accountId: account.accountId,
		createdAt: account.createdAt
	}).from(account).where(eq(account.userId, userId)).limit(50)).filter((row) => row.providerId && row.providerId !== "appwrite").map((row) => ({
		id: row.id,
		provider: row.providerId.toLowerCase(),
		accountId: row.accountId,
		connected: true,
		createdAt: row.createdAt
	}));
}
async function apiSyncHandshake(userId, tokenId) {
	const rows = await db.select({ total: count() }).from(keychain).where(eq(keychain.userId, userId));
	const keychainCount = Number(rows.at(0)?.total ?? 0);
	return {
		authenticated: true,
		tokenId,
		serverTime: (/* @__PURE__ */ new Date()).toISOString(),
		node: {
			isCloud: false,
			isSelfHosted: true,
			isKylrixCloud: false,
			nodeVersion: "1.0.0",
			capabilities: [
				"account_sync",
				"keychain_sync",
				"notes_sync",
				"goals_sync"
			]
		},
		account: {
			userId,
			hasKeychain: keychainCount > 0,
			keychainCount
		}
	};
}
async function apiSyncAccount(userId, body) {
	const accountObj = body.account && typeof body.account === "object" ? body.account : {};
	const rawEntries = Array.isArray(body.keychain) ? body.keychain : Array.isArray(accountObj.keychain) ? accountObj.keychain : [];
	const existing = await db.select().from(keychain).where(eq(keychain.userId, userId)).limit(50);
	const byType = new Map(existing.map((row) => [row.type, row]));
	let replicatedKeychain = false;
	let syncedKeychainCount = 0;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	for (const raw of rawEntries) {
		if (!raw || typeof raw !== "object") continue;
		const entry = raw;
		const wrapped = str(entry.encryptedPayload) || str(entry.wrappedKey);
		const salt = str(entry.nonce) || str(entry.salt);
		if (!wrapped || !salt) continue;
		const type = (str(entry.type, 40) || "password").trim();
		const account = (str(entry.account, 120) || type).trim();
		const params = typeof entry.params === "string" ? entry.params : JSON.stringify(entry.params ?? {
			algo: "Argon2id",
			memory: 65536,
			iterations: 3,
			parallelism: 4
		});
		const existingRow = byType.get(type);
		if (!existingRow) {
			await db.insert(keychain).values({
				id: `keychain_${userId}_${type}`,
				userId,
				account,
				type,
				encryptedPayload: wrapped,
				nonce: salt,
				metadata: params,
				createdAt: now,
				updatedAt: now
			});
			replicatedKeychain = true;
			syncedKeychainCount += 1;
			continue;
		}
		if (existingRow.encryptedPayload !== wrapped || existingRow.nonce !== salt) {
			await db.update(keychain).set({
				encryptedPayload: wrapped,
				nonce: salt,
				metadata: params,
				updatedAt: now
			}).where(and(eq(keychain.id, existingRow.id), eq(keychain.userId, userId)));
			replicatedKeychain = true;
		}
		syncedKeychainCount += 1;
	}
	return {
		success: true,
		targetUserId: userId,
		email: String(accountObj.email ?? body.email ?? "").trim().toLowerCase() || void 0,
		replicatedAccount: false,
		replicatedKeychain,
		syncedKeychainCount,
		node: {
			isCloud: false,
			isSelfHosted: true
		}
	};
}
var BILLING_TIER_RANK = {
	FREE: 0,
	CONTRIBUTOR: 1,
	PRO: 2,
	TEAMS: 3,
	ORG: 4,
	LIFETIME: 5
};
function normalizeBillingTier(value) {
	const t = String(value ?? "").trim().toUpperCase().replace(/[-\s]+/g, "_");
	if (!t || t === "FREE" || t === "BASIC" || t === "STARTER") return "FREE";
	if (t.includes("CONTRIBUTOR")) return "CONTRIBUTOR";
	if (t.includes("LIFETIME")) return "LIFETIME";
	if (t === "ORG" || t === "ORGANIZATION" || t.includes("_ORG") || t.startsWith("ORG_")) return "ORG";
	if (t === "TEAM" || t.includes("TEAM")) return "TEAMS";
	if (t === "PRO" || t.includes("PRO")) return "PRO";
	return "FREE";
}
function billingMeta(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
function subscriptionExpiry(row) {
	const meta = billingMeta(row.metadata);
	const candidates = [
		row.currentPeriodEnd,
		meta.expiresAt,
		meta.currentPeriodEnd
	];
	let latest = Number.NEGATIVE_INFINITY;
	for (const candidate of candidates) {
		if (typeof candidate !== "string" || !candidate) continue;
		const ms = new Date(candidate).getTime();
		if (Number.isFinite(ms) && ms > latest) latest = ms;
	}
	return Number.isFinite(latest) ? new Date(latest).toISOString() : null;
}
function subscriptionTier(row, now = Date.now()) {
	if (String(row.status).trim().toLowerCase() !== "active") return "FREE";
	const meta = billingMeta(row.metadata);
	let tier = normalizeBillingTier(row.tier);
	if (tier === "FREE") tier = normalizeBillingTier(row.plan);
	if (tier === "FREE") tier = normalizeBillingTier(meta.plan ?? meta.planId);
	if (meta.contributorGrant === true) tier = "CONTRIBUTOR";
	if (tier === "FREE") return "FREE";
	if (tier === "LIFETIME") return "LIFETIME";
	const expiry = subscriptionExpiry(row);
	if (expiry && new Date(expiry).getTime() <= now) return "FREE";
	return tier;
}
async function apiBillingStatus(userId) {
	const now = Date.now();
	let tier = "FREE";
	let expiresAt = null;
	const userRow = (await db.select({
		isContributor: user.isContributor,
		lastChecked: user.contributorLastCheckedAt
	}).from(user).where(eq(user.id, userId)).limit(1)).at(0);
	if (userRow?.isContributor) {
		const checkedMs = userRow.lastChecked ? new Date(userRow.lastChecked).getTime() : NaN;
		const contributorExpiry = Number.isFinite(checkedMs) ? new Date(checkedMs + 2592e6).toISOString() : null;
		if (!contributorExpiry || new Date(contributorExpiry).getTime() > now) {
			tier = "CONTRIBUTOR";
			expiresAt = contributorExpiry;
		}
	}
	const subs = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(10);
	for (const sub of subs) {
		const subTier = subscriptionTier(sub, now);
		if (subTier === "FREE") continue;
		const subExpiry = subTier === "LIFETIME" ? null : subscriptionExpiry(sub);
		if (tier === "FREE" || BILLING_TIER_RANK[subTier] > BILLING_TIER_RANK[tier]) {
			tier = subTier;
			expiresAt = subExpiry;
		} else if (subTier === tier && subExpiry) {
			const currentMs = expiresAt ? new Date(expiresAt).getTime() : Number.NEGATIVE_INFINITY;
			if (new Date(subExpiry).getTime() > currentMs) expiresAt = subExpiry;
		}
	}
	const transactions = await db.select().from(billingTransactions).where(eq(billingTransactions.userId, userId)).orderBy(desc(billingTransactions.createdAt)).limit(20).catch(() => []);
	return {
		authenticated: true,
		userId,
		active: tier !== "FREE",
		isPro: tier !== "FREE",
		tier,
		expiresAt: tier === "LIFETIME" ? null : expiresAt,
		source: tier === "FREE" ? "none" : "subscription_row",
		transactions: transactions.map((tx) => ({
			id: tx.id,
			plan: tx.plan || "pro",
			amountUsd: tx.amountUsd || "$0.00",
			status: tx.status || "completed",
			provider: tx.provider || "crypto",
			createdAt: tx.createdAt
		}))
	};
}
function collaboratorStatus(row) {
	if (row.status) return row.status;
	return row.accepted ? "accepted" : "pending";
}
var COLLAB_TYPE_ALIASES = {
	idea: "note",
	task: "goal",
	secret: "vault",
	credential: "vault",
	project: "workspace",
	workflow: "flow",
	agentsession: "agent_session",
	session: "agent_session"
};
function canonicalCollaboratorType(raw) {
	const key = String(raw || "").trim().toLowerCase();
	return COLLAB_TYPE_ALIASES[key] ?? key;
}
function normalizeCollaboratorPermission(value) {
	const v = String(value ?? "").trim().toLowerCase();
	if (v === "read" || v === "viewer" || v === "view" || v === "readonly") return "viewer";
	if (v === "admin" || v === "manage" || v === "owner") return "admin";
	return "editor";
}
async function loadCollabResource(resourceType, resourceId) {
	const type = canonicalCollaboratorType(resourceType);
	if (!resourceId) return null;
	try {
		switch (type) {
			case "note": {
				const row = (await db.select({
					ownerId: ideas.userId,
					title: ideas.title
				}).from(ideas).where(eq(ideas.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title
				} : null;
			}
			case "goal": {
				const row = (await db.select({
					ownerId: goals.userId,
					title: goals.title
				}).from(goals).where(eq(goals.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title
				} : null;
			}
			case "event": {
				const row = (await db.select({
					ownerId: events.creatorId,
					title: events.title
				}).from(events).where(eq(events.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title
				} : null;
			}
			case "form": {
				const row = (await db.select({
					ownerId: forms.userId,
					title: forms.title
				}).from(forms).where(eq(forms.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title
				} : null;
			}
			case "vault": {
				const row = (await db.select({
					ownerId: vaultItems.userId,
					title: vaultItems.title
				}).from(vaultItems).where(eq(vaultItems.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title
				} : null;
			}
			case "totp": {
				const row = (await db.select({
					ownerId: totpSecrets.userId,
					title: totpSecrets.account
				}).from(totpSecrets).where(eq(totpSecrets.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title
				} : null;
			}
			case "workspace": {
				const row = (await db.select({
					ownerId: workspaces.ownerId,
					creatorId: workspaces.creatorId,
					title: workspaces.name
				}).from(workspaces).where(eq(workspaces.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId ?? row.creatorId,
					title: row.title
				} : null;
			}
			case "flow": {
				const row = (await db.select({
					ownerId: workflows.ownerId,
					title: workflows.name
				}).from(workflows).where(eq(workflows.workflowId, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId ?? "",
					title: row.title
				} : null;
			}
			case "agent_session": {
				const row = (await db.select({
					ownerId: agenticSessions.userId,
					title: agenticSessions.sessionTitle
				}).from(agenticSessions).where(eq(agenticSessions.id, resourceId)).limit(1)).at(0);
				return row ? {
					type,
					ownerId: row.ownerId,
					title: row.title ?? ""
				} : null;
			}
			default: return null;
		}
	} catch {
		return null;
	}
}
async function collaboratorAccess(userId, resource, resourceId) {
	if (resource.ownerId === userId) return {
		canManage: true,
		isMember: true
	};
	if (resource.type === "workspace") {
		const member = (await db.select({ role: workspaceMembers.role }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, resourceId), eq(workspaceMembers.userId, userId))).limit(1)).at(0);
		if (member && (member.role === "owner" || member.role === "admin")) return {
			canManage: true,
			isMember: true
		};
	}
	const selfRow = (await db.select().from(collaborators).where(and(eq(collaborators.resourceId, resourceId), eq(collaborators.userId, userId))).limit(1)).at(0);
	return {
		canManage: selfRow ? normalizeCollaboratorPermission(selfRow.permission) === "admin" : false,
		isMember: Boolean(selfRow)
	};
}
async function collaboratorTitles(rows) {
	const idsByType = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const type = canonicalCollaboratorType(row.resourceType);
		const set = idsByType.get(type) ?? /* @__PURE__ */ new Set();
		set.add(row.resourceId);
		idsByType.set(type, set);
	}
	const titles = /* @__PURE__ */ new Map();
	await Promise.all([...idsByType.entries()].map(async ([type, ids]) => {
		const list = [...ids];
		try {
			switch (type) {
				case "note":
					for (const row of await db.select({
						id: ideas.id,
						title: ideas.title
					}).from(ideas).where(inArray(ideas.id, list))) titles.set(row.id, row.title);
					break;
				case "goal":
					for (const row of await db.select({
						id: goals.id,
						title: goals.title
					}).from(goals).where(inArray(goals.id, list))) titles.set(row.id, row.title);
					break;
				case "event":
					for (const row of await db.select({
						id: events.id,
						title: events.title
					}).from(events).where(inArray(events.id, list))) titles.set(row.id, row.title);
					break;
				case "form":
					for (const row of await db.select({
						id: forms.id,
						title: forms.title
					}).from(forms).where(inArray(forms.id, list))) titles.set(row.id, row.title);
					break;
				case "vault":
					for (const row of await db.select({
						id: vaultItems.id,
						title: vaultItems.title
					}).from(vaultItems).where(inArray(vaultItems.id, list))) titles.set(row.id, row.title);
					break;
				case "totp":
					for (const row of await db.select({
						id: totpSecrets.id,
						title: totpSecrets.account
					}).from(totpSecrets).where(inArray(totpSecrets.id, list))) titles.set(row.id, row.title);
					break;
				case "workspace":
					for (const row of await db.select({
						id: workspaces.id,
						title: workspaces.name
					}).from(workspaces).where(inArray(workspaces.id, list))) titles.set(row.id, row.title);
					break;
				case "flow":
					for (const row of await db.select({
						id: workflows.workflowId,
						title: workflows.name
					}).from(workflows).where(inArray(workflows.workflowId, list))) titles.set(row.id, row.title);
					break;
				case "agent_session": for (const row of await db.select({
					id: agenticSessions.id,
					title: agenticSessions.sessionTitle
				}).from(agenticSessions).where(inArray(agenticSessions.id, list))) titles.set(row.id, row.title ?? "");
			}
		} catch {}
	}));
	return titles;
}
async function apiListSharedWithMe(userId) {
	const rows = await db.select().from(collaborators).where(eq(collaborators.userId, userId)).orderBy(desc(collaborators.invitedAt)).limit(LIST_LIMIT);
	const titles = await collaboratorTitles(rows);
	const shared = rows.map((row) => ({
		id: row.id,
		resourceId: row.resourceId,
		resourceType: canonicalCollaboratorType(row.resourceType),
		ownerId: row.inviterId,
		inviterId: row.inviterId,
		permission: normalizeCollaboratorPermission(row.permission),
		status: collaboratorStatus(row),
		accepted: Boolean(row.accepted),
		invitedAt: row.invitedAt,
		createdAt: row.invitedAt,
		title: titles.get(row.resourceId) ?? ""
	}));
	return {
		shared,
		items: shared,
		count: shared.length
	};
}
async function apiListResourceCollaborators(userId, resourceType, resourceId) {
	const resource = await loadCollabResource(resourceType, resourceId);
	if (!resource) throw new ApiError(404, "Resource not found");
	const access = await collaboratorAccess(userId, resource, resourceId);
	if (!access.isMember) throw new ApiError(403, "You do not have access to this resource");
	const rows = await db.select().from(collaborators).where(eq(collaborators.resourceId, resourceId)).orderBy(desc(collaborators.invitedAt)).limit(LIST_LIMIT);
	const userIds = [...new Set(rows.map((row) => row.userId))];
	const profiles = userIds.length ? await db.select({
		id: user.id,
		name: user.name,
		username: user.username
	}).from(user).where(inArray(user.id, userIds)) : [];
	const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
	const collaboratorsOut = rows.map((row) => {
		const profile = profileMap.get(row.userId);
		return {
			id: row.id,
			userId: row.userId,
			targetUserId: row.userId,
			displayName: profile?.name || profile?.username || null,
			username: profile?.username ?? null,
			permission: normalizeCollaboratorPermission(row.permission),
			status: collaboratorStatus(row),
			accepted: Boolean(row.accepted),
			invitedAt: row.invitedAt,
			createdAt: row.invitedAt
		};
	});
	return {
		collaborators: collaboratorsOut,
		items: collaboratorsOut,
		canManage: access.canManage
	};
}
async function apiInviteCollaborator(userId, body) {
	const resourceType = canonicalCollaboratorType(String(body.resourceType ?? ""));
	const resourceId = str(body.resourceId, 200).trim();
	const targetUserId = str(body.targetUserId, 100).trim();
	if (!resourceType || !resourceId) throw new ApiError(400, "resourceType and resourceId are required");
	if (!targetUserId) throw new ApiError(400, "targetUserId is required");
	if (targetUserId === userId) throw new ApiError(400, "You cannot invite yourself");
	const resource = await loadCollabResource(resourceType, resourceId);
	if (!resource) throw new ApiError(404, "Resource not found");
	if (!(await collaboratorAccess(userId, resource, resourceId)).canManage) throw new ApiError(403, "Only the owner or an admin collaborator can invite");
	if (!(await db.select({ id: user.id }).from(user).where(eq(user.id, targetUserId)).limit(1)).at(0)) throw new ApiError(400, "Recipient not found");
	const permission = normalizeCollaboratorPermission(body.permission ?? "write");
	const existing = (await db.select().from(collaborators).where(and(eq(collaborators.resourceId, resourceId), eq(collaborators.userId, targetUserId))).limit(1)).at(0);
	if (existing) {
		await db.update(collaborators).set({
			permission,
			inviterId: userId
		}).where(eq(collaborators.id, existing.id));
		return {
			id: existing.id,
			resourceType,
			resourceId,
			targetUserId,
			permission,
			status: collaboratorStatus(existing),
			alreadyCollaborator: Boolean(existing.accepted)
		};
	}
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(collaborators).values({
		id,
		resourceType,
		resourceId,
		userId: targetUserId,
		permission,
		inviterId: userId,
		status: "pending",
		invitedAt: now,
		accepted: false
	});
	return {
		id,
		resourceType,
		resourceId,
		targetUserId,
		permission,
		status: "pending",
		invitedAt: now
	};
}
async function apiRespondCollaborator(userId, body) {
	const resourceType = canonicalCollaboratorType(String(body.resourceType ?? ""));
	const resourceId = str(body.resourceId, 200).trim();
	if (!resourceType || !resourceId) throw new ApiError(400, "resourceType and resourceId are required");
	const accept = body.accept !== false;
	const rows = await db.update(collaborators).set({
		accepted: accept,
		status: accept ? "accepted" : "declined"
	}).where(and(eq(collaborators.resourceId, resourceId), eq(collaborators.userId, userId))).returning({ id: collaborators.id });
	if (rows.length === 0) throw new ApiError(404, "Invitation not found");
	return {
		success: true,
		status: accept ? "accepted" : "declined",
		count: rows.length
	};
}
async function apiRemoveCollaborator(userId, body) {
	const resourceType = canonicalCollaboratorType(String(body.resourceType ?? ""));
	const resourceId = str(body.resourceId, 200).trim();
	const targetUserId = str(body.targetUserId, 100).trim();
	if (!resourceType || !resourceId || !targetUserId) throw new ApiError(400, "resourceType, resourceId, and targetUserId are required");
	const resource = await loadCollabResource(resourceType, resourceId);
	if (!resource) throw new ApiError(404, "Resource not found");
	if (!(await collaboratorAccess(userId, resource, resourceId)).canManage && targetUserId !== userId) throw new ApiError(403, "Only the owner or an admin collaborator can remove others");
	const rows = await db.delete(collaborators).where(and(eq(collaborators.resourceId, resourceId), eq(collaborators.userId, targetUserId))).returning({ id: collaborators.id });
	if (rows.length === 0) throw new ApiError(404, "Collaborator not found");
	return {
		success: true,
		removed: rows.length
	};
}
async function apiSignUp(body) {
	const email = str(body.email, 320).trim().toLowerCase();
	const password = str(body.password, 200);
	const name = str(body.name, 120).trim() || email.split("@")[0] || "Kylrix user";
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Valid email address is required.");
	if (password.length < 8) throw new ApiError(400, "Password must be at least 8 characters.");
	if (authThrottle(`signup:${email}`, 5, 36e5) > 0) throw new ApiError(429, "Too many attempts. Wait a few minutes and try again.");
	if ((await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1)).length > 0) throw new ApiError(409, "An account with this email already exists. Please sign in.");
	const userId = (await auth.api.signUpEmail({ body: {
		email,
		password,
		name
	} })).user.id;
	if (!userId) throw new ApiError(500, "Account creation did not return a user");
	const pat = await createTokenForUser(userId, {
		name: "CLI Key",
		scopes: [...PAT_SCOPES],
		expiresInDays: 0
	});
	return {
		user: {
			id: userId,
			email,
			name
		},
		token: pat.token,
		pat,
		hint: "Use Authorization: Bearer <token> or x-api-key: <token> for subsequent API/MCP calls."
	};
}
async function apiSignIn(body) {
	const email = str(body.email, 320).trim().toLowerCase();
	const password = str(body.password, 200);
	if (!email || !password) throw new ApiError(400, "Email and password are required.");
	if (authThrottle(`signin:${email}`, 10, 6e4) > 0) throw new ApiError(429, "Too many attempts. Wait a minute and try again.");
	let signedIn = null;
	try {
		signedIn = await auth.api.signInEmail({ body: {
			email,
			password
		} });
	} catch {
		throw new ApiError(401, "Invalid email or password.");
	}
	const userId = signedIn.user.id;
	if (!userId) throw new ApiError(401, "Invalid email or password.");
	const name = signedIn.user.name || email;
	const pat = await createTokenForUser(userId, {
		name: "CLI Session",
		scopes: [...PAT_SCOPES],
		expiresInDays: 0
	});
	return {
		user: {
			id: userId,
			email: signedIn.user.email || email,
			name
		},
		token: pat.token,
		pat,
		hint: "Use Authorization: Bearer <token> for subsequent API/MCP calls."
	};
}
async function apiListWorkspaces(userId) {
	const ids = await myWorkspaceIds(userId);
	if (ids.length === 0) return [];
	return db.select({
		id: workspaces.id,
		name: workspaces.name,
		description: workspaces.description,
		isAgentic: workspaces.isAgentic
	}).from(workspaces).where(inArray(workspaces.id, ids));
}
function boundedLimit(limit) {
	if (typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0) return LIST_LIMIT;
	return Math.min(LIST_LIMIT, Math.floor(limit));
}
async function assertWorkspaceAccess(userId, workspaceId) {
	if (!await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You do not have access to that workspace");
}
async function ideaScope(userId) {
	const wsIds = await myWorkspaceIds(userId);
	return wsIds.length > 0 ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds)) : eq(ideas.userId, userId);
}
async function goalScope(userId) {
	const wsIds = await myWorkspaceIds(userId);
	return wsIds.length > 0 ? or(eq(goals.userId, userId), inArray(goals.workspaceId, wsIds)) : eq(goals.userId, userId);
}
async function apiListIdeas(userId, opts = {}) {
	const workspaceId = opts.workspaceId?.trim() || null;
	if (workspaceId) await assertWorkspaceAccess(userId, workspaceId);
	const scope = workspaceId ? eq(ideas.workspaceId, workspaceId) : and(eq(ideas.userId, userId), isNull(ideas.workspaceId), or(isNull(ideas.isWorkspace), eq(ideas.isWorkspace, false)));
	return (await db.select().from(ideas).where(and(scope, eq(ideas.isTrashed, false))).orderBy(desc(ideas.isPinned), desc(ideas.updatedAt)).limit(boundedLimit(opts.limit))).map((row) => ({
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
}
async function apiCreateIdea(userId, body, surface = "api") {
	const title = str(body.title, 206).trim();
	const content = str(body.content);
	if (!title && !content.trim()) throw new ApiError(400, "Add a title or some content first");
	const workspaceId = optionalStr(body.workspaceId, 120);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You do not have access to that workspace");
	const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string") : [];
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	const resolvedTitle = title || content.trim().split("\n")[0];
	await db.insert(ideas).values({
		id,
		userId,
		title: resolvedTitle.slice(0, 206),
		content,
		tags: tags.length > 0 ? JSON.stringify(tags) : null,
		isWorkspace: Boolean(workspaceId),
		workspaceId,
		createdAt: now,
		updatedAt: now
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "note",
		entityId: id,
		userId,
		createdAt: now
	});
	emitFlowWrite(surface, userId, "note", "created", id, {
		id,
		title: resolvedTitle,
		content,
		tags,
		workspaceId
	}, workspaceId);
	return {
		id,
		title: resolvedTitle,
		content,
		tags,
		workspaceId,
		createdAt: now,
		updatedAt: now
	};
}
async function apiGetIdea(userId, id) {
	const scope = await ideaScope(userId);
	const row = (await db.select().from(ideas).where(and(eq(ideas.id, id), scope, eq(ideas.isTrashed, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Idea not found");
	return {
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
	};
}
async function loadWritableIdea(userId, id) {
	const row = (await db.select().from(ideas).where(eq(ideas.id, id)).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Idea not found");
	if (row.userId !== userId) {
		if (!row.workspaceId || !await canWriteToWorkspace(userId, row.workspaceId)) throw new ApiError(403, "You do not have access to that idea");
	}
	return row;
}
async function apiUpdateIdea(userId, id, body, surface = "api") {
	const row = await loadWritableIdea(userId, id);
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (body.title !== void 0) patch.title = str(body.title, 206).trim() || row.title;
	if (body.content !== void 0) patch.content = str(body.content);
	if (body.isPinned !== void 0) patch.isPinned = bool(body.isPinned);
	if (body.tags !== void 0) {
		const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string") : [];
		patch.tags = JSON.stringify(tags);
	}
	await db.update(ideas).set(patch).where(eq(ideas.id, id));
	emitFlowWrite(surface, userId, "note", "updated", id, {
		...row,
		...patch
	}, row.workspaceId);
	return {
		id,
		updatedAt: patch.updatedAt
	};
}
async function apiDeleteIdea(userId, id, surface = "api") {
	const row = await loadWritableIdea(userId, id);
	await db.update(ideas).set({
		isTrashed: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(ideas.id, id));
	emitFlowWrite(surface, userId, "note", "deleted", id, {
		...row,
		isTrashed: true
	}, row.workspaceId);
	return {
		id,
		trashed: true,
		success: true
	};
}
async function apiListGoals(userId, opts = {}) {
	const workspaceId = opts.workspaceId?.trim() || null;
	if (workspaceId) await assertWorkspaceAccess(userId, workspaceId);
	const status = [
		"todo",
		"in_progress",
		"done",
		"blocked"
	].includes(opts.status ?? "") ? opts.status : null;
	const scope = workspaceId ? eq(goals.workspaceId, workspaceId) : and(eq(goals.userId, userId), isNull(goals.workspaceId), or(isNull(goals.isWorkspace), eq(goals.isWorkspace, false)));
	return (await db.select().from(goals).where(and(scope, eq(goals.isTrashed, false), status ? eq(goals.status, status) : void 0)).orderBy(desc(goals.updatedAt)).limit(boundedLimit(opts.limit))).map((row) => ({
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		status: row.status,
		priority: row.priority ?? "medium",
		dueDate: row.dueDate,
		completedAt: row.completedAt,
		tags: parseTags(row.tags),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
}
async function apiCreateGoal(userId, body, surface = "api") {
	const title = str(body.title, 206).trim();
	if (!title) throw new ApiError(400, "Give the goal a title");
	const workspaceId = optionalStr(body.workspaceId, 120);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You do not have access to that workspace");
	const status = [
		"todo",
		"in_progress",
		"done",
		"blocked"
	].includes(str(body.status)) ? str(body.status) : "todo";
	const priority = [
		"low",
		"medium",
		"high"
	].includes(str(body.priority)) ? str(body.priority) : "medium";
	const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string") : [];
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(goals).values({
		id,
		userId,
		title,
		description: str(body.description, 2e4),
		status,
		priority,
		dueDate: optionalStr(body.dueDate, 60),
		isWorkspace: Boolean(workspaceId),
		workspaceId,
		tags: tags.length > 0 ? JSON.stringify(tags) : null,
		createdAt: now,
		updatedAt: now
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "goal",
		entityId: id,
		userId,
		createdAt: now
	});
	await syncGoalReminder(userId, id);
	emitFlowWrite(surface, userId, "goal", "created", id, {
		id,
		title,
		status,
		priority,
		workspaceId
	}, workspaceId);
	return {
		id,
		title,
		status,
		priority,
		workspaceId,
		createdAt: now,
		updatedAt: now
	};
}
async function apiGetGoal(userId, id) {
	const scope = await goalScope(userId);
	const row = (await db.select().from(goals).where(and(eq(goals.id, id), scope, eq(goals.isTrashed, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Goal not found");
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		status: row.status,
		priority: row.priority ?? "medium",
		dueDate: row.dueDate,
		completedAt: row.completedAt,
		tags: parseTags(row.tags),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function loadWritableGoal(userId, id) {
	const row = (await db.select().from(goals).where(eq(goals.id, id)).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Goal not found");
	if (row.userId !== userId) {
		if (!row.workspaceId || !await canWriteToWorkspace(userId, row.workspaceId)) throw new ApiError(403, "You do not have access to that goal");
	}
	return row;
}
async function apiUpdateGoal(userId, id, body, surface = "api") {
	const row = await loadWritableGoal(userId, id);
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const patch = { updatedAt: now };
	if (body.title !== void 0) patch.title = str(body.title, 206).trim() || row.title;
	if (body.description !== void 0) patch.description = str(body.description, 2e4);
	if (body.status !== void 0 && [
		"todo",
		"in_progress",
		"done",
		"blocked"
	].includes(str(body.status))) {
		patch.status = str(body.status);
		patch.completedAt = str(body.status) === "done" ? now : null;
	}
	if (body.priority !== void 0 && [
		"low",
		"medium",
		"high"
	].includes(str(body.priority))) patch.priority = str(body.priority);
	if (body.dueDate !== void 0) patch.dueDate = optionalStr(body.dueDate, 60);
	if (body.tags !== void 0) {
		const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string") : [];
		patch.tags = JSON.stringify(tags);
	}
	await db.update(goals).set(patch).where(eq(goals.id, id));
	await syncGoalReminder(userId, id);
	emitFlowWrite(surface, userId, "goal", "updated", id, {
		...row,
		...patch
	}, row.workspaceId);
	return {
		id,
		title: row.title,
		updatedAt: now
	};
}
async function apiDeleteGoal(userId, id, surface = "api") {
	const row = await loadWritableGoal(userId, id);
	await db.update(goals).set({
		isTrashed: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(goals.id, id));
	await syncGoalReminder(userId, id);
	emitFlowWrite(surface, userId, "goal", "deleted", id, {
		...row,
		isTrashed: true
	}, row.workspaceId);
	return {
		id,
		trashed: true,
		success: true
	};
}
async function apiListEvents(userId, opts = {}) {
	const workspaceId = opts.workspaceId?.trim() || null;
	if (workspaceId) await assertWorkspaceAccess(userId, workspaceId);
	const scope = workspaceId ? eq(events.workspaceId, workspaceId) : and(eq(events.creatorId, userId), isNull(events.workspaceId), or(isNull(events.isWorkspace), eq(events.isWorkspace, false)));
	return (await db.select().from(events).where(and(scope, eq(events.isTrash, false), eq(events.isDeleted, false))).orderBy(desc(events.startTime)).limit(boundedLimit(opts.limit))).map((row) => ({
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
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
}
async function apiCreateEvent(userId, body, surface = "api") {
	const title = str(body.title, 206).trim();
	if (!title) throw new ApiError(400, "Give the event a title");
	const startTime = optionalStr(body.startTime, 60);
	if (!startTime) throw new ApiError(400, "An event needs a start time");
	const workspaceId = optionalStr(body.workspaceId, 120);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You do not have access to that workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(events).values({
		id,
		creatorId: userId,
		title,
		description: str(body.description, 2e4),
		startTime,
		endTime: optionalStr(body.endTime, 60) ?? startTime,
		location: optionalStr(body.location, 300),
		meetingUrl: optionalStr(body.meetingUrl, 500),
		isAllDay: bool(body.isAllDay),
		isWorkspace: Boolean(workspaceId),
		workspaceId,
		isDeleted: false,
		isTrash: false,
		createdAt: now,
		updatedAt: now
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "event",
		entityId: id,
		userId,
		createdAt: now
	});
	await syncEventReminder(userId, id);
	emitFlowWrite(surface, userId, "event", "created", id, {
		id,
		title,
		startTime,
		workspaceId
	}, workspaceId);
	return {
		id,
		title,
		startTime,
		workspaceId,
		createdAt: now,
		updatedAt: now
	};
}
async function loadEventForWrite(userId, id) {
	const row = (await db.select().from(events).where(eq(events.id, id)).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Event not found");
	const owns = row.creatorId === userId;
	const canEdit = row.workspaceId ? await canWriteToWorkspace(userId, row.workspaceId) : false;
	if (!owns && !canEdit) throw new ApiError(403, "You do not have access to this event");
	return row;
}
async function apiGetEvent(userId, id) {
	const wsIds = await myWorkspaceIds(userId);
	const scope = wsIds.length > 0 ? or(eq(events.creatorId, userId), inArray(events.workspaceId, wsIds)) : eq(events.creatorId, userId);
	const row = (await db.select().from(events).where(and(eq(events.id, id), scope, eq(events.isTrash, false), eq(events.isDeleted, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Event not found");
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
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function apiUpdateEvent(userId, id, body, surface = "api") {
	const existing = await loadEventForWrite(userId, id);
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (body.title !== void 0) {
		const title = str(body.title, 206).trim();
		if (!title) throw new ApiError(400, "Give the event a title");
		patch.title = title;
	}
	if (body.description !== void 0) patch.description = str(body.description, 2e4);
	if (body.startTime !== void 0) {
		const startTime = optionalStr(body.startTime, 60);
		if (!startTime) throw new ApiError(400, "An event needs a start time");
		patch.startTime = startTime;
	}
	if (body.endTime !== void 0) {
		const endTime = optionalStr(body.endTime, 60);
		if (endTime) patch.endTime = endTime;
	}
	if (body.location !== void 0) {
		const location = optionalStr(body.location, 300);
		if (location) patch.location = location;
	}
	if (body.meetingUrl !== void 0) {
		const meetingUrl = optionalStr(body.meetingUrl, 500);
		if (meetingUrl) patch.meetingUrl = meetingUrl;
	}
	if (body.isAllDay !== void 0) patch.isAllDay = bool(body.isAllDay);
	await db.update(events).set(patch).where(eq(events.id, existing.id));
	await syncEventReminder(userId, existing.id);
	const updated = await apiGetEvent(userId, existing.id);
	emitFlowWrite(surface, userId, "event", "updated", existing.id, updated, existing.workspaceId);
	return updated;
}
async function apiDeleteEvent(userId, id, surface = "api") {
	const existing = await loadEventForWrite(userId, id);
	await db.update(events).set({
		isTrash: true,
		isDeleted: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(events.id, existing.id));
	await syncEventReminder(userId, existing.id);
	emitFlowWrite(surface, userId, "event", "deleted", existing.id, {
		...existing,
		isTrash: true,
		isDeleted: true
	}, existing.workspaceId);
	return {
		id: existing.id,
		trashed: true,
		success: true
	};
}
function tagView(row) {
	const meta = parseJsonMeta(row.metadata);
	return {
		id: row.id,
		name: row.name || row.tag || row.id,
		color: row.color || metaString(meta, "color"),
		description: metaString(meta, "description") ?? "",
		usageCount: Number(row.usageCount) || 0,
		isPublic: Boolean(row.isPublic),
		isGuest: Boolean(row.isGuest),
		createdAt: row.createdAt
	};
}
async function derivedTagSummaries(userId) {
	const [ideaRows, goalRows] = await Promise.all([db.select({ tags: ideas.tags }).from(ideas).where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false))).limit(2e3), db.select({ tags: goals.tags }).from(goals).where(and(eq(goals.userId, userId), eq(goals.isTrashed, false))).limit(2e3)]);
	const counts = /* @__PURE__ */ new Map();
	const bump = (tag, kind) => {
		const key = tag.toLowerCase();
		const existing = counts.get(key) ?? {
			tag,
			ideas: 0,
			goals: 0,
			total: 0
		};
		existing[kind] += 1;
		existing.total += 1;
		counts.set(key, existing);
	};
	for (const row of ideaRows) for (const tag of parseTags(row.tags)) bump(tag, "ideas");
	for (const row of goalRows) for (const tag of parseTags(row.tags)) bump(tag, "goals");
	return [...counts.values()].sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag));
}
async function apiListTags(userId) {
	const rows = await db.select().from(tags).where(eq(tags.userId, userId)).orderBy(desc(tags.createdAt)).limit(200);
	if (rows.length > 0) return rows.map((row) => tagView(row));
	return (await derivedTagSummaries(userId)).map((summary) => ({
		id: summary.tag.toLowerCase(),
		name: summary.tag,
		color: null,
		description: "",
		usageCount: summary.total,
		isPublic: false,
		isGuest: false,
		createdAt: null
	}));
}
async function apiCreateTag(userId, body) {
	const name = str(body.name, 100).trim();
	if (!name) throw new ApiError(400, "Tag name is required");
	const nameLower = name.toLowerCase();
	const found = (await db.select().from(tags).where(and(eq(tags.userId, userId), eq(tags.nameLower, nameLower))).limit(1)).at(0);
	if (found) return tagView(found);
	const color = optionalStr(body.color, 32) ?? "#A855F7";
	const description = optionalStr(body.description, 500) ?? "";
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(tags).values({
		id,
		name,
		nameLower,
		userId,
		metadata: JSON.stringify({
			color,
			description
		}),
		isPublic: bool(body.isPublic),
		isGuest: bool(body.isGuest),
		usageCount: 0,
		isTrash: false,
		createdAt: now,
		tag: name,
		color
	});
	return tagView((await db.select().from(tags).where(eq(tags.id, id)).limit(1))[0]);
}
async function apiDeleteTag(userId, id) {
	if ((await db.select({ id: tags.id }).from(tags).where(and(eq(tags.id, id), eq(tags.userId, userId))).limit(1)).length === 0) throw new ApiError(404, "Tag not found");
	await db.delete(tags).where(and(eq(tags.id, id), eq(tags.userId, userId)));
	return {
		id,
		deleted: true,
		success: true
	};
}
function threadView(row) {
	return {
		id: row.id,
		title: row.title || "Thread",
		creatorId: row.creatorId,
		ownerId: row.creatorId,
		targetKind: row.targetKind,
		targetId: row.targetId,
		isLocked: Boolean(row.isLocked),
		isPublic: true,
		legacyNoteId: null,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
function threadMessageView(row) {
	return {
		id: row.id,
		threadId: row.threadId,
		senderId: row.senderId,
		content: row.content,
		metadata: row.metadata,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function apiListThreads(userId, opts = {}) {
	const limit = Math.min(200, Math.max(1, opts.limit ?? 50));
	if (opts.parentKind && opts.parentId) {
		const kind = opts.parentKind.trim().toLowerCase();
		const parentId = opts.parentId.trim();
		return (await db.select().from(threads).where(and(eq(threads.targetKind, kind), or(eq(threads.targetId, parentId), like(threads.targetId, `${kind}:${parentId}:%`)))).orderBy(desc(threads.updatedAt)).limit(limit)).map((row) => threadView(row));
	}
	return (await db.select().from(threads).where(eq(threads.creatorId, userId)).orderBy(desc(threads.updatedAt)).limit(limit)).map((row) => threadView(row));
}
async function apiEnsureThread(userId, body) {
	const parentKind = (optionalStr(body.parentKind, 40) ?? optionalStr(body.parent_kind, 40) ?? optionalStr(body.targetKind, 40) ?? "").trim().toLowerCase();
	const parentId = (optionalStr(body.parentId, 191) ?? optionalStr(body.parent_id, 191) ?? "").trim();
	if (!parentKind || !parentId) throw new ApiError(400, "parentKind and parentId are required");
	const channel = (optionalStr(body.channel, 40) ?? "general").trim().toLowerCase() || "general";
	const scopeKey = `${parentKind}:${parentId}:${channel}`;
	if (scopeKey.length > 191) throw new ApiError(400, "Thread scope key is too long");
	const existing = await db.select().from(threads).where(eq(threads.targetId, scopeKey)).limit(1);
	if (existing.length > 0) return {
		thread: threadView(existing[0]),
		created: false
	};
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	const title = optionalStr(body.title, 255)?.trim() || `${parentKind} ${channel === "discuss" ? "discussion" : "thread"}`;
	await db.insert(threads).values({
		id,
		creatorId: userId,
		targetKind: parentKind,
		targetId: scopeKey,
		title,
		isLocked: false,
		createdAt: now,
		updatedAt: now
	});
	return {
		thread: threadView((await db.select().from(threads).where(eq(threads.id, id)).limit(1))[0]),
		created: true
	};
}
async function apiGetThread(userId, id) {
	const row = (await db.select().from(threads).where(eq(threads.id, id)).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Thread not found");
	return threadView(row);
}
async function apiListThreadMessages(userId, threadId, limit = 100) {
	await apiGetThread(userId, threadId);
	return (await db.select().from(threadMessages).where(eq(threadMessages.threadId, threadId)).orderBy(asc(threadMessages.createdAt)).limit(Math.min(200, Math.max(1, limit)))).map((row) => threadMessageView(row));
}
async function apiSendThreadMessage(userId, threadId, body) {
	await apiGetThread(userId, threadId);
	const content = str(body.content, 2e4) || str(body.text, 2e4);
	if (!content.trim()) throw new ApiError(400, "content required");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(threadMessages).values({
		id,
		threadId,
		senderId: userId,
		content: content.trim(),
		metadata: normalizedMetadata(body.metadata),
		createdAt: now,
		updatedAt: now
	});
	await db.update(threads).set({ updatedAt: now }).where(eq(threads.id, threadId));
	return threadMessageView((await db.select().from(threadMessages).where(eq(threadMessages.id, id)).limit(1))[0]);
}
async function apiSearch(userId, query) {
	const q = query.trim();
	if (!q) return {
		ideas: [],
		goals: [],
		events: []
	};
	const pattern = `%${q.replace(/[%_]/g, "")}%`;
	const [ideaRows, goalRows, eventRows] = await Promise.all([
		db.select().from(ideas).where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false), or(like(ideas.title, pattern), like(ideas.content, pattern)))).limit(SEARCH_LIMIT),
		db.select().from(goals).where(and(eq(goals.userId, userId), eq(goals.isTrashed, false), or(like(goals.title, pattern), like(goals.description, pattern)))).limit(SEARCH_LIMIT),
		db.select().from(events).where(and(eq(events.creatorId, userId), eq(events.isTrash, false), or(like(events.title, pattern), like(events.description, pattern)))).limit(SEARCH_LIMIT)
	]);
	return {
		ideas: ideaRows.map((row) => ({
			id: row.id,
			title: row.title,
			summary: row.summary
		})),
		goals: goalRows.map((row) => ({
			id: row.id,
			title: row.title,
			status: row.status
		})),
		events: eventRows.map((row) => ({
			id: row.id,
			title: row.title,
			startTime: row.startTime
		}))
	};
}
async function apiListAgentSessions(userId, opts = {}) {
	const workspaceId = opts.workspaceId?.trim() || null;
	const scope = opts.scope === "workspace" || opts.scope === "personal" ? opts.scope : "all";
	const harness = opts.harness?.trim() || null;
	const filters = [eq(agenticSessions.userId, userId)];
	if (scope === "workspace") {
		if (workspaceId) {
			await assertWorkspaceAccess(userId, workspaceId);
			filters.push(eq(agenticSessions.workspaceId, workspaceId));
		} else filters.push(eq(agenticSessions.isWorkspace, true));
	} else if (scope === "personal") filters.push(isNull(agenticSessions.workspaceId), eq(agenticSessions.isWorkspace, false));
	if (harness) filters.push(eq(agenticSessions.harness, harness));
	return (await db.select().from(agenticSessions).where(and(...filters)).orderBy(desc(agenticSessions.updatedAt)).limit(boundedLimit(opts.limit))).map((row) => ({
		id: row.id,
		title: row.sessionTitle ?? "",
		harness: row.harness,
		status: row.status,
		isPinned: Boolean(row.isPinned),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	}));
}
async function apiCreateAgentSession(userId, body) {
	const title = str(body.title, 120).trim() || "New session";
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(agenticSessions).values({
		id,
		userId,
		chatHistory: "[]",
		sessionTitle: title,
		harness: str(body.harness, 40) || "api",
		status: "active",
		isPinned: false,
		isWorkspace: false,
		createdAt: now,
		updatedAt: now
	});
	return {
		id,
		title,
		createdAt: now
	};
}
async function apiGetAgentSession(userId, id) {
	const row = (await db.select().from(agenticSessions).where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Session not found");
	return {
		id: row.id,
		title: row.sessionTitle ?? "",
		harness: row.harness,
		status: row.status,
		isPinned: Boolean(row.isPinned),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function apiUpdateAgentSession(userId, id, body) {
	const existing = await apiGetAgentSession(userId, id);
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (body.title !== void 0) patch.sessionTitle = str(body.title, 120).trim() || "Untitled session";
	if (body.isPinned !== void 0) patch.isPinned = bool(body.isPinned);
	if (body.status !== void 0) patch.status = optionalStr(body.status, 40) ?? existing.status;
	await db.update(agenticSessions).set(patch).where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)));
	return apiGetAgentSession(userId, id);
}
async function apiDeleteAgentSession(userId, id) {
	await apiGetAgentSession(userId, id);
	await db.delete(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, id));
	await db.delete(agenticSessions).where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)));
	return {
		id,
		deleted: true,
		success: true
	};
}
async function apiListAgentMessages(userId, sessionId) {
	if ((await db.select({ id: agenticSessions.id }).from(agenticSessions).where(and(eq(agenticSessions.id, sessionId), eq(agenticSessions.userId, userId))).limit(1)).length === 0) throw new ApiError(404, "Session not found");
	return (await db.select().from(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, sessionId)).orderBy(agenticSessionMessages.createdAt).limit(500)).map((row) => ({
		id: row.id,
		role: row.role,
		content: row.content,
		source: row.source,
		author: row.author,
		createdAt: row.createdAt
	}));
}
async function apiPostAgentMessage(userId, sessionId, body) {
	const content = str(body.content);
	if (!content.trim()) throw new ApiError(400, "Write a message first");
	try {
		return await appendAgentMessage(userId, sessionId, content, "api");
	} catch {
		throw new ApiError(404, "Session not found");
	}
}
function agentSessionView(row) {
	return {
		id: row.id,
		title: row.sessionTitle ?? "",
		harness: row.harness,
		status: row.status,
		isPinned: Boolean(row.isPinned),
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
function parseHistoryEntries(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === "object") : [];
	} catch {
		return [];
	}
}
async function apiCreateHarnessSession(userId, body) {
	const harness = (str(body.harness, 64) || str(body.name, 64)).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 64);
	if (!harness) throw new ApiError(400, "harness required (e.g. claude-code, codex)");
	const workspaceId = optionalStr(body.workspaceId, 100) ?? optionalStr(body.projectId, 100);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You cannot write to this workspace");
	const title = str(body.title, 200).trim() || `[${harness}] mirror`;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	const seed = [{
		role: "system",
		content: `Harness mirror session for ${harness}. Read-only prompts/tool calls land here.`,
		at: now
	}];
	const prompt = str(body.prompt).trim();
	if (prompt) seed.push({
		role: "user",
		content: prompt.slice(0, 12e3),
		at: now
	});
	await db.insert(agenticSessions).values({
		id,
		userId,
		harness,
		chatHistory: JSON.stringify(seed),
		sessionTitle: title,
		status: "active",
		isPinned: false,
		isWorkspace: Boolean(workspaceId),
		workspaceId: workspaceId ?? null,
		projectId: workspaceId ?? null,
		createdAt: now,
		updatedAt: now
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "agent_session",
		entityId: id,
		userId,
		createdAt: now
	});
	return {
		id,
		title,
		context: title,
		harness,
		mode: "mirror",
		writable: false,
		createdAt: now
	};
}
async function apiAppendHarnessMirror(userId, sessionId, body) {
	const session = await loadOwnedSession(userId, sessionId);
	if (!session) throw new ApiError(404, "Session not found");
	if (!session.harness) throw new ApiError(400, "Not a harness session");
	const transcript = body.transcript;
	const transcriptText = typeof transcript === "string" ? transcript : Array.isArray(transcript) ? transcript.map((entry) => {
		if (typeof entry === "string") return entry;
		if (entry && typeof entry === "object") {
			const record = entry;
			const text = typeof record.content === "string" ? record.content : "";
			const role = typeof record.role === "string" ? `${record.role}: ` : "";
			return text ? `${role}${text}` : JSON.stringify(record);
		}
		return "";
	}).filter(Boolean).join("\n") : "";
	const content = str(body.content, 12e3) || str(body.prompt, 12e3) || str(body.response, 12e3) || str(transcriptText, 12e3) || str(body.log, 12e3);
	const toolCalls = body.toolCalls ?? body.tool_calls ?? null;
	if (!content.trim() && !toolCalls) throw new ApiError(400, "content or toolCalls required");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const history = parseHistoryEntries(session.chatHistory);
	history.push({
		role: str(body.role, 32) || "assistant",
		content,
		toolCalls,
		at: now
	});
	while (history.length > 200) history.shift();
	await db.update(agenticSessions).set({
		chatHistory: JSON.stringify(history),
		updatedAt: now
	}).where(eq(agenticSessions.id, sessionId));
	const role = str(body.role, 32) || "assistant";
	const allowedRoles = /* @__PURE__ */ new Set([
		"user",
		"assistant",
		"system",
		"tool",
		"agent"
	]);
	try {
		await db.insert(agenticSessionMessages).values({
			id: crypto.randomUUID(),
			sessionId,
			userId,
			role: allowedRoles.has(role) ? role : "assistant",
			content: content || JSON.stringify(toolCalls),
			source: `harness:${session.harness}`,
			author: session.harness,
			createdAt: now,
			updatedAt: now
		});
	} catch {}
	return {
		id: sessionId,
		appended: true,
		count: history.length
	};
}
async function apiListAgentCheckpoints(userId, sessionId, opts = {}) {
	if (!await loadOwnedSession(userId, sessionId)) throw new ApiError(404, "Session not found");
	return listCheckpoints(sessionId, opts);
}
async function apiCreateAgentCheckpoint(userId, sessionId, body) {
	const session = await loadOwnedSession(userId, sessionId);
	if (!session) throw new ApiError(404, "Session not found");
	const summary = str(body.summary) || str(body.content) || str(body.message);
	if (!summary.trim()) throw new ApiError(400, "summary required");
	const state = {
		...body.state && typeof body.state === "object" ? body.state : {},
		...body.status ? { status: String(body.status).slice(0, 64) } : {},
		...body.next ? { next: String(body.next).slice(0, 2e3) } : {},
		...Array.isArray(body.decisions) ? { decisions: body.decisions.map(String) } : {},
		...Array.isArray(body.open) ? { open: body.open.map(String) } : {},
		...Array.isArray(body.blockers) ? { blockers: body.blockers.map(String) } : {},
		...Array.isArray(body.files) ? { files: body.files.map(String) } : {},
		...body.tests ? { tests: String(body.tests).slice(0, 1e3) } : {},
		...body.repo ? { repo: String(body.repo).slice(0, 300) } : {},
		...body.branch ? { branch: String(body.branch).slice(0, 200) } : {},
		...body.commit ? { commit: String(body.commit).slice(0, 100) } : {}
	};
	const hasState = Object.keys(state).length > 0;
	const { checkpoint, deduped } = await createCheckpoint({
		sessionId,
		userId,
		workspaceId: session.workspaceId ?? session.projectId ?? null,
		kind: normalizeCheckpointKind(body.kind),
		title: body.title ? String(body.title) : null,
		summary,
		state: hasState ? state : null,
		refs: body.refs && typeof body.refs === "object" ? body.refs : null,
		repo: body.repo ? String(body.repo) : state.repo ?? null,
		branch: body.branch ? String(body.branch) : state.branch ?? null,
		commit: body.commit ? String(body.commit) : state.commit ?? null,
		harness: body.harness ? String(body.harness) : session.harness,
		author: body.author ? String(body.author) : null,
		dedupeKey: body.dedupeKey !== void 0 || body.dedupe_key !== void 0 ? String(body.dedupeKey ?? body.dedupe_key) : null
	});
	return {
		checkpoint,
		deduped
	};
}
async function apiGetAgentBrief(userId, sessionId) {
	const session = await loadOwnedSession(userId, sessionId);
	if (!session) throw new ApiError(404, "Session not found");
	const brief = getSessionBrief(session);
	return {
		sessionId,
		brief,
		checkpointsThrough: brief?.throughSeq ?? 0
	};
}
async function apiResumeAgentSession(userId, opts = {}) {
	let sessionId = opts.sessionId ? String(opts.sessionId) : null;
	if (!sessionId && opts.repo) sessionId = await findLatestSessionIdForRepo(userId, opts.repo);
	if (!sessionId && opts.workspaceId) sessionId = await findLatestSessionIdForWorkspace(userId, String(opts.workspaceId));
	if (!sessionId) sessionId = (await db.select({ id: agenticSessions.id }).from(agenticSessions).where(eq(agenticSessions.userId, userId)).orderBy(desc(agenticSessions.updatedAt)).limit(1)).at(0)?.id ?? null;
	if (!sessionId) throw new ApiError(404, "No agent session found for this repo or workspace");
	let session = await loadOwnedSession(userId, sessionId);
	if (!session) throw new ApiError(404, "Session not found");
	let brief = getSessionBrief(session);
	const result = await summarizeSessionCheckpoints(session);
	if (result.brief) brief = result.brief;
	let delta = result.summarized;
	if (result.created) session = await loadOwnedSession(userId, sessionId) ?? session;
	if (delta.length === 0) {
		const sinceSeq = Number(opts.sinceSeq) > 0 ? Number(opts.sinceSeq) : brief?.throughSeq ?? 0;
		delta = await listCheckpoints(sessionId, {
			sinceSeq,
			limit: 50
		});
	}
	const recent = await listRecentCheckpoints(sessionId, 10);
	const wsId = session.workspaceId ?? session.projectId ?? null;
	const workspaceTitle = await workspaceTitleFor(wsId);
	return {
		session: agentSessionView(session),
		brief,
		checkpoints: delta,
		recent,
		workspace: wsId ? {
			id: wsId,
			title: workspaceTitle
		} : null,
		handoff: buildHandoffMarkdown({
			session,
			brief,
			checkpoints: delta.length > 0 ? delta : recent,
			workspaceTitle
		})
	};
}
async function formScope(userId) {
	const wsIds = await myWorkspaceIds(userId);
	return wsIds.length > 0 ? or(eq(forms.userId, userId), inArray(forms.workspaceId, wsIds)) : eq(forms.userId, userId);
}
async function apiListForms(userId, opts = {}) {
	const workspaceId = opts.workspaceId?.trim() || null;
	if (workspaceId) await assertWorkspaceAccess(userId, workspaceId);
	const scope = workspaceId ? eq(forms.workspaceId, workspaceId) : and(eq(forms.userId, userId), isNull(forms.workspaceId), or(isNull(forms.isWorkspace), eq(forms.isWorkspace, false)));
	return (await db.select().from(forms).where(and(scope, eq(forms.isTrash, false))).orderBy(desc(forms.updatedAt)).limit(boundedLimit(opts.limit))).map((row) => {
		const fields = parseFields(row.fields, row.schemaJson);
		return {
			id: row.id,
			title: row.title,
			description: row.description ?? "",
			isPublished: Boolean(row.isPublished),
			isClosed: Boolean(row.isClosed),
			status: row.status,
			workspaceId: row.workspaceId,
			fieldCount: fields.length,
			updatedAt: row.updatedAt
		};
	});
}
var API_FORM_FIELD_TYPES = /* @__PURE__ */ new Set([
	"text",
	"textarea",
	"long_text",
	"email",
	"number",
	"select",
	"radio",
	"checkbox"
]);
function normalizeFormFields(raw) {
	const list = Array.isArray(raw) ? raw : [];
	const output = [];
	for (const entry of list) {
		if (output.length >= 50) break;
		if (typeof entry === "string") {
			const label = entry.trim().slice(0, 200);
			if (label) output.push({
				id: crypto.randomUUID(),
				label,
				type: "text",
				required: false,
				options: []
			});
			continue;
		}
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
		const record = entry;
		const label = str(record.label ?? record.title, 200).trim();
		if (!label) continue;
		const type = API_FORM_FIELD_TYPES.has(String(record.type)) ? String(record.type) : "text";
		const options = Array.isArray(record.options) ? record.options.map((option) => String(option).trim().slice(0, 200)).filter(Boolean).slice(0, 20) : [];
		output.push({
			id: optionalStr(record.id, 120) ?? crypto.randomUUID(),
			label,
			type,
			required: bool(record.required),
			options
		});
	}
	return output;
}
async function loadFormForUser(userId, id) {
	const scope = await formScope(userId);
	const row = (await db.select().from(forms).where(and(eq(forms.id, id), scope, eq(forms.isTrash, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Form not found");
	return {
		row,
		canEdit: row.userId === userId || (row.workspaceId ? await canWriteToWorkspace(userId, row.workspaceId) : false)
	};
}
async function apiGetForm(userId, id) {
	const { row } = await loadFormForUser(userId, id);
	const fields = parseFields(row.fields, row.schemaJson);
	const [{ total }] = await db.select({ total: count() }).from(formResponses).where(eq(formResponses.formId, row.id));
	return {
		id: row.id,
		title: row.title,
		description: row.description ?? "",
		isPublished: Boolean(row.isPublished),
		isClosed: Boolean(row.isClosed),
		status: row.status,
		workspaceId: row.workspaceId,
		fieldCount: fields.length,
		responseCount: Number(total),
		fields,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function apiCreateForm(userId, body, surface = "api") {
	const title = str(body.title, 200).trim();
	if (!title) throw new ApiError(400, "Give the form a title");
	const fields = normalizeFormFields(body.fields);
	if (fields.length === 0) throw new ApiError(400, "Add at least one question");
	const workspaceId = optionalStr(body.workspaceId, 120);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You do not have access to that workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(forms).values({
		id,
		userId,
		title,
		description: str(body.description, 2e3),
		fields: JSON.stringify(fields),
		schemaJson: JSON.stringify({ fields }),
		isPublic: false,
		isPublished: false,
		isClosed: false,
		isWorkspace: Boolean(workspaceId),
		workspaceId,
		status: "draft",
		isTrash: false,
		createdAt: now,
		updatedAt: now
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "form",
		entityId: id,
		userId,
		createdAt: now
	});
	const created = await apiGetForm(userId, id);
	emitFlowWrite(surface, userId, "form", "created", id, created, workspaceId);
	return created;
}
async function apiUpdateForm(userId, id, body, surface = "api") {
	const { row, canEdit } = await loadFormForUser(userId, id);
	if (!canEdit) throw new ApiError(403, "You do not have access to this form");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (body.title !== void 0) {
		const title = str(body.title, 200).trim();
		if (!title) throw new ApiError(400, "Give the form a title");
		patch.title = title;
	}
	if (body.description !== void 0) patch.description = str(body.description, 2e3);
	if (body.fields !== void 0) {
		const fields = normalizeFormFields(body.fields);
		if (fields.length === 0) throw new ApiError(400, "Add at least one question");
		patch.fields = JSON.stringify(fields);
		patch.schemaJson = JSON.stringify({ fields });
	}
	const published = body.isPublished !== void 0 ? bool(body.isPublished) : Boolean(row.isPublished);
	const closed = body.isClosed !== void 0 ? bool(body.isClosed) : Boolean(row.isClosed);
	if (body.isPublished !== void 0) {
		patch.isPublished = published;
		patch.isPublic = published;
	}
	if (body.isClosed !== void 0) patch.isClosed = closed;
	if (body.isPublished !== void 0 || body.isClosed !== void 0) patch.status = closed ? "closed" : published ? "published" : "draft";
	await db.update(forms).set(patch).where(eq(forms.id, row.id));
	const updated = await apiGetForm(userId, row.id);
	emitFlowWrite(surface, userId, "form", "updated", row.id, updated, row.workspaceId);
	return updated;
}
async function apiDeleteForm(userId, id, surface = "api") {
	const { row, canEdit } = await loadFormForUser(userId, id);
	if (!canEdit) throw new ApiError(403, "You do not have access to this form");
	await db.update(forms).set({
		isTrash: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(forms.id, row.id));
	emitFlowWrite(surface, userId, "form", "deleted", row.id, {
		...row,
		isTrash: true
	}, row.workspaceId);
	return {
		id: row.id,
		trashed: true,
		success: true
	};
}
async function apiListFormResponses(userId, formId) {
	await loadFormForUser(userId, formId);
	return (await db.select().from(formResponses).where(eq(formResponses.formId, formId)).orderBy(desc(formResponses.createdAt)).limit(1e3)).map((row) => ({
		id: row.id,
		data: row.dataJson,
		createdAt: row.createdAt
	}));
}
async function conversationAccess(userId, conversationId) {
	if ((await db.select({ id: conversationMembers.id }).from(conversationMembers).where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId))).limit(1)).length > 0) return true;
	return (await db.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.creatorId, userId))).limit(1)).length > 0;
}
async function apiListChats(userId, opts = {}) {
	const memberships = await db.select({ conversationId: conversationMembers.conversationId }).from(conversationMembers).where(eq(conversationMembers.userId, userId));
	const ids = [...new Set(memberships.map((row) => row.conversationId))];
	const scope = ids.length > 0 ? or(eq(conversations.creatorId, userId), inArray(conversations.id, ids)) : eq(conversations.creatorId, userId);
	return (await db.select().from(conversations).where(and(scope, eq(conversations.isDeleted, false))).orderBy(desc(conversations.lastMessageAt)).limit(boundedLimit(opts.limit))).map((row) => ({
		id: row.id,
		name: row.title || row.name || "Chat",
		type: row.type,
		lastMessage: row.lastMessageText ?? "",
		lastMessageAt: row.lastMessageAt,
		participantCount: row.participantCount ?? 1,
		workspaceId: row.workspaceId
	}));
}
async function apiListChatMessages(userId, conversationId, channelId, limit) {
	if (!await conversationAccess(userId, conversationId)) throw new ApiError(404, "Conversation not found");
	const filters = [eq(messages.conversationId, conversationId)];
	if (channelId) filters.push(eq(messages.channelId, channelId));
	return (await db.select().from(messages).where(and(...filters)).orderBy(desc(messages.createdAt)).limit(boundedLimit(limit))).reverse().map((row) => ({
		id: row.id,
		senderId: row.senderId,
		type: row.type,
		content: row.content,
		channelId: row.channelId,
		createdAt: row.createdAt,
		mine: row.senderId === userId
	}));
}
async function apiSendChatMessage(userId, conversationId, body) {
	const content = str(body.content);
	if (!content.trim()) throw new ApiError(400, "Write a message first");
	const channelId = optionalStr(body.channelId, 100);
	if (channelId) {
		if ((await db.select({ id: inboxChannels.id }).from(inboxChannels).where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId))).limit(1)).length === 0) throw new ApiError(404, "Channel not found");
	}
	const profile = await apiProfile(userId);
	try {
		return {
			...await sendChatMessageCore(userId, conversationId, content, profile.name, channelId),
			channelId: channelId ?? null
		};
	} catch (error) {
		if (error instanceof Error && error.message.includes("access")) throw new ApiError(404, "Conversation not found");
		throw error;
	}
}
async function apiGetChat(userId, conversationId) {
	if (!await conversationAccess(userId, conversationId)) throw new ApiError(404, "Conversation not found");
	const row = (await db.select().from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.isDeleted, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Conversation not found");
	return {
		id: row.id,
		name: row.title || row.name || "Chat",
		type: row.type,
		lastMessage: row.lastMessageText ?? "",
		lastMessageAt: row.lastMessageAt,
		participantCount: row.participantCount ?? 1,
		workspaceId: row.workspaceId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function apiCreateChat(userId, body) {
	const conversationId = optionalStr(body.conversationId, 100);
	if (conversationId) {
		const sent = await apiSendChatMessage(userId, conversationId, body);
		return {
			...await apiGetChat(userId, conversationId),
			conversationId,
			sent
		};
	}
	const participantId = optionalStr(body.participantId, 100) ?? optionalStr(body.recipientId, 100);
	if (participantId) {
		if (participantId === userId) throw new ApiError(400, "Pick someone else to chat with");
		let chatId = null;
		const myIds = (await db.select({ id: conversationMembers.conversationId }).from(conversationMembers).where(eq(conversationMembers.userId, userId)).limit(500)).map((row) => row.id);
		if (myIds.length > 0) {
			const sharedIds = (await db.select({ id: conversationMembers.conversationId }).from(conversationMembers).where(and(inArray(conversationMembers.conversationId, myIds), eq(conversationMembers.userId, participantId))).limit(50)).map((row) => row.id);
			if (sharedIds.length > 0) chatId = (await db.select({ id: conversations.id }).from(conversations).where(and(inArray(conversations.id, sharedIds), eq(conversations.type, "direct"), eq(conversations.isDeleted, false))).limit(1)).at(0)?.id ?? null;
		}
		const now = (/* @__PURE__ */ new Date()).toISOString();
		if (!chatId) {
			chatId = crypto.randomUUID();
			await db.insert(conversations).values({
				id: chatId,
				creatorId: userId,
				type: "direct",
				name: optionalStr(body.name, 120),
				participantCount: 2,
				createdAt: now,
				updatedAt: now
			});
			await db.insert(conversationMembers).values([{
				id: crypto.randomUUID(),
				conversationId: chatId,
				userId,
				role: "owner",
				joinedAt: Date.now()
			}, {
				id: crypto.randomUUID(),
				conversationId: chatId,
				userId: participantId,
				role: "member",
				joinedAt: Date.now()
			}]);
		}
		const initialText = str(body.initialMessage) || str(body.message) || str(body.content);
		const sent = initialText.trim() ? await apiSendChatMessage(userId, chatId, {
			...body,
			content: initialText
		}) : null;
		return {
			...await apiGetChat(userId, chatId),
			conversationId: chatId,
			sent
		};
	}
	const name = (str(body.name, 120) || str(body.title, 120)).trim() || "My notes";
	const workspaceId = optionalStr(body.workspaceId, 100);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You cannot write to this workspace");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(conversations).values({
		id,
		creatorId: userId,
		type: (optionalStr(body.type, 30) ?? "direct").trim(),
		name,
		participantCount: 1,
		isWorkspace: Boolean(workspaceId),
		workspaceId: workspaceId ?? null,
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
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "chat",
		entityId: id,
		userId,
		createdAt: now
	});
	return apiGetChat(userId, id);
}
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
		conversationId: row.conversationId,
		name: row.name,
		slug: row.slug,
		kind: row.kind || "custom",
		position: Number(row.position) || 0,
		createdBy: row.createdBy,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function loadConversation(userId, conversationId) {
	if (!await conversationAccess(userId, conversationId)) throw new ApiError(404, "Conversation not found");
	const row = (await db.select().from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.isDeleted, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Conversation not found");
	return row;
}
async function apiListChatChannels(userId, conversationId) {
	await loadConversation(userId, conversationId);
	return (await db.select().from(inboxChannels).where(eq(inboxChannels.conversationId, conversationId)).orderBy(asc(inboxChannels.position), asc(inboxChannels.createdAt))).map((row) => channelView(row));
}
async function apiCreateChatChannel(userId, conversationId, body) {
	if ((await loadConversation(userId, conversationId)).type === "direct") throw new ApiError(400, "Direct chats do not support channels");
	const name = str(body.name, 60).trim();
	if (!name) throw new ApiError(400, "Channel name is required");
	if (name.length > 40) throw new ApiError(400, "Channel name must be 40 characters or fewer");
	const slug = slugifyChannelName(name);
	if (!slug) throw new ApiError(400, "Use letters or numbers for the channel name");
	if (RESERVED_CHANNEL_SLUGS.has(slug)) throw new ApiError(400, "That channel name is reserved");
	const siblings = await db.select({
		id: inboxChannels.id,
		slug: inboxChannels.slug
	}).from(inboxChannels).where(eq(inboxChannels.conversationId, conversationId));
	if (siblings.some((row) => row.slug === slug)) throw new ApiError(400, "Channel already exists");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(inboxChannels).values({
		id,
		conversationId,
		name,
		slug,
		kind: "custom",
		createdBy: userId,
		position: siblings.length + 1,
		createdAt: now,
		updatedAt: now
	});
	return channelView((await db.select().from(inboxChannels).where(eq(inboxChannels.id, id)).limit(1))[0]);
}
async function apiRenameChatChannel(userId, conversationId, channelId, body) {
	await loadConversation(userId, conversationId);
	const name = str(body.name, 60).trim();
	if (!name) throw new ApiError(400, "Channel name is required");
	const slug = slugifyChannelName(name);
	if (!slug) throw new ApiError(400, "Use letters or numbers for the channel name");
	if (RESERVED_CHANNEL_SLUGS.has(slug)) throw new ApiError(400, "That channel name is not available");
	const siblings = await db.select({
		id: inboxChannels.id,
		slug: inboxChannels.slug
	}).from(inboxChannels).where(eq(inboxChannels.conversationId, conversationId));
	if (!siblings.some((row) => row.id === channelId)) throw new ApiError(404, "Channel not found");
	if (siblings.some((row) => row.slug === slug && row.id !== channelId)) throw new ApiError(400, "Channel already exists");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.update(inboxChannels).set({
		name,
		slug,
		updatedAt: now
	}).where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId)));
	return channelView((await db.select().from(inboxChannels).where(eq(inboxChannels.id, channelId)).limit(1))[0]);
}
async function apiDeleteChatChannel(userId, conversationId, channelId) {
	await loadConversation(userId, conversationId);
	if ((await db.select({ id: inboxChannels.id }).from(inboxChannels).where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId))).limit(1)).length === 0) throw new ApiError(404, "Channel not found");
	await db.update(messages).set({ channelId: null }).where(and(eq(messages.conversationId, conversationId), eq(messages.channelId, channelId)));
	await db.delete(inboxChannels).where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId)));
	return {
		success: true,
		channelId
	};
}
function normalizeFlowSteps(raw) {
	const list = Array.isArray(raw) ? raw : [];
	const output = [];
	for (const entry of list.slice(0, 50)) {
		if (typeof entry === "string") {
			const name = entry.trim().slice(0, 200);
			if (name) output.push({
				name,
				description: ""
			});
			continue;
		}
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
		const record = entry;
		const name = str(record.name ?? record.title ?? record.type ?? record.tool, 200).trim();
		if (!name) continue;
		output.push({
			name,
			description: str(record.description ?? record.prompt ?? record.instruction, 2e4)
		});
	}
	return output;
}
async function apiListFlows(userId, opts = {}) {
	return (await listFlowsForUser(userId, opts.limit)).map((flow) => ({
		...flow,
		title: flow.name,
		status: flow.reviewStatus ?? "draft"
	}));
}
async function apiGetFlow(userId, id) {
	const flow = await getFlowForUser(userId, id);
	if (!flow) throw new ApiError(404, "Flow not found");
	return {
		...flow,
		title: flow.name,
		status: flow.reviewStatus ?? "draft"
	};
}
async function apiCreateFlow(userId, body) {
	const name = (str(body.name, 200) || str(body.title, 200)).trim() || "Untitled flow";
	const kind = (optionalStr(body.kind, 60) ?? optionalStr(body.flowKind, 60) ?? "automation").trim();
	const steps = normalizeFlowSteps(body.steps);
	const triggers = normalizeFlowSteps(body.triggers);
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	const workflowId = `wf_${crypto.randomUUID()}`;
	await db.insert(workflows).values({
		id,
		workflowId,
		name,
		description: str(body.description, 2e4),
		niche: "general",
		steps: JSON.stringify(steps),
		triggers: JSON.stringify(triggers),
		flowKind: kind || "automation",
		reviewStatus: "approved",
		isPublic: false,
		ownerId: userId,
		installCount: 0,
		version: 1,
		createdAt: now,
		updatedAt: now
	});
	return apiGetFlow(userId, id);
}
async function apiUpdateFlow(userId, id, body) {
	if (!await getFlowForUser(userId, id)) throw new ApiError(404, "Flow not found");
	const patch = {};
	if (body.name !== void 0 || body.title !== void 0) patch.name = str(body.name, 200) || str(body.title, 200);
	if (body.description !== void 0) patch.description = str(body.description, 2e4);
	if (body.steps !== void 0) patch.steps = normalizeFlowSteps(body.steps);
	if (body.triggers !== void 0) patch.triggers = normalizeFlowSteps(body.triggers);
	try {
		await updateFlowForUser(userId, id, patch);
	} catch (error) {
		throw new ApiError(404, error instanceof Error ? error.message : "Flow not found");
	}
	return apiGetFlow(userId, id);
}
async function apiPublishFlow(userId, id, body = {}) {
	const flow = await getFlowForUser(userId, id);
	if (!flow) throw new ApiError(404, "Flow not found");
	const published = body.published === void 0 ? true : Boolean(body.published);
	await db.update(workflows).set({
		isPublic: published,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(and(eq(workflows.id, flow.id), eq(workflows.ownerId, userId)));
	return apiGetFlow(userId, id);
}
async function apiDeleteFlow(userId, id) {
	const flow = await getFlowForUser(userId, id);
	if (!flow) throw new ApiError(404, "Flow not found");
	await db.delete(workflows).where(and(eq(workflows.id, flow.id), eq(workflows.ownerId, userId)));
	return {
		id: flow.id,
		deleted: true,
		success: true
	};
}
function parseJsonMeta(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
	} catch {
		return {};
	}
	return {};
}
function metaString(meta, key) {
	const value = meta[key];
	return typeof value === "string" && value.trim() ? value : null;
}
function resolveMek(raw) {
	const value = typeof raw === "string" ? raw.trim() : "";
	if (!value) return null;
	try {
		const bytes = parseKeyToBytes(value);
		return bytes.length === 32 ? bytes : null;
	} catch {
		return null;
	}
}
async function totpViewAsync(row, opts) {
	const meta = parseJsonMeta(row.metadata);
	const digits = Number(meta.digits);
	const period = Number(meta.period);
	const dek = metaString(meta, "dek");
	const sealedRow = {
		issuer: metaString(meta, "issuer"),
		accountName: metaString(meta, "accountName"),
		url: metaString(meta, "url"),
		secretKey: row.encryptedSecret,
		dek
	};
	const base = {
		id: row.id,
		account: row.account,
		algorithm: typeof meta.algorithm === "string" && meta.algorithm ? meta.algorithm : "SHA1",
		digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
		period: Number.isFinite(period) && period > 0 ? period : 30,
		folderId: metaString(meta, "folderId"),
		isFavorite: meta.isFavorite === true,
		tags: Array.isArray(meta.tags) ? meta.tags.filter((tag) => typeof tag === "string") : [],
		hasSecret: Boolean(row.encryptedSecret),
		createdAt: row.createdAt,
		updatedAt: row.createdAt
	};
	if (opts?.sealed) return {
		...base,
		issuer: "Encrypted Code",
		accountName: null,
		url: null,
		dek,
		sealed: sealedRow
	};
	if (opts?.mek) {
		const fields = await unsealFields(sealedRow, TOTP_SEALED_FIELDS, opts.mek);
		return {
			...base,
			issuer: fields.issuer || "Smart Code",
			accountName: fields.accountName ?? row.account,
			url: fields.url,
			dek,
			secretKey: fields.secretKey ?? void 0
		};
	}
	return {
		...base,
		issuer: "Encrypted Code",
		accountName: null,
		url: null,
		dek
	};
}
async function apiListTotp(userId, opts) {
	const rows = await db.select().from(totpSecrets).where(eq(totpSecrets.userId, userId)).orderBy(desc(totpSecrets.createdAt)).limit(boundedLimit(opts?.limit));
	return Promise.all(rows.map((row) => totpViewAsync(row, opts)));
}
async function apiGetTotp(userId, id, opts) {
	const row = (await db.select().from(totpSecrets).where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Authenticator not found");
	return totpViewAsync(row, opts);
}
function normalizedMetadata(value) {
	if (typeof value === "string") return value.slice(0, 2e4);
	if (value && typeof value === "object" && !Array.isArray(value)) return JSON.stringify(value).slice(0, 2e4);
	return null;
}
async function sealTotpPayload(input, mek, existingWrappedDek) {
	const { encryptedFields, wrappedDek } = await sealFields({
		issuer: input.issuer ?? void 0,
		accountName: input.accountName ?? void 0,
		url: input.url ?? void 0,
		secretKey: input.secretKey ?? void 0
	}, [
		"issuer",
		"accountName",
		"url",
		"secretKey"
	], mek, existingWrappedDek);
	return {
		sealed: encryptedFields,
		metadata: JSON.stringify({
			issuer: encryptedFields.issuer ?? null,
			accountName: encryptedFields.accountName ?? null,
			url: encryptedFields.url ?? null,
			algorithm: input.algorithm ?? "SHA1",
			digits: input.digits ?? 6,
			period: input.period ?? 30,
			dek: wrappedDek
		})
	};
}
function totpOptionNumber(value, fallback) {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
async function apiCreateTotp(userId, body, opts) {
	const plainSecret = (str(body.secret, 2e4) || str(body.secretKey, 2e4)).trim();
	const mek = opts?.mek ?? resolveMek(body.mek);
	const issuer = optionalStr(body.issuer, 200);
	const accountName = str(body.accountName, 200);
	const label = (str(body.name, 200) || issuer || accountName || str(body.account, 200) || "Authenticator").trim();
	const id = crypto.randomUUID();
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const workspaceId = optionalStr(opts?.workspaceId ?? body.workspaceId, 100);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You cannot write to this workspace");
	if (plainSecret) {
		if (!mek) throw new ApiError(400, "Pass an unlocked vault key (X-MEK) to store this secret");
		const { sealed, metadata } = await sealTotpPayload({
			issuer,
			accountName: accountName || null,
			url: optionalStr(body.url, 2e3),
			secretKey: plainSecret.replace(/\s+/g, ""),
			algorithm: optionalStr(body.algorithm, 20) ?? "SHA1",
			digits: totpOptionNumber(body.digits, 6),
			period: totpOptionNumber(body.period, 30)
		}, mek);
		await db.insert(totpSecrets).values({
			id,
			userId,
			account: label,
			encryptedSecret: sealed.secretKey ?? "",
			metadata,
			createdAt: now
		});
	} else {
		const encryptedSecret = str(body.encryptedSecret, 2e4);
		if (!encryptedSecret) throw new ApiError(400, "Missing encrypted secret");
		await db.insert(totpSecrets).values({
			id,
			userId,
			account: label,
			encryptedSecret,
			metadata: normalizedMetadata(body.metadata),
			createdAt: now
		});
	}
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "totp",
		entityId: id,
		userId,
		createdAt: now
	});
	return apiGetTotp(userId, id, { mek });
}
async function apiUpdateTotp(userId, id, body, opts) {
	const row = (await db.select().from(totpSecrets).where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Authenticator not found");
	const patch = {};
	const label = str(body.name, 200) || str(body.account, 200) || str(body.accountName, 200);
	if (label.trim()) patch.account = label.trim();
	const plainSecret = (str(body.secret, 2e4) || str(body.secretKey, 2e4)).trim();
	const existingMeta = parseJsonMeta(row.metadata);
	const mek = opts?.mek ?? resolveMek(body.mek);
	if (plainSecret) {
		if (!mek) throw new ApiError(400, "Pass an unlocked vault key (X-MEK) to update this secret");
		const existingFields = await unsealFields({
			issuer: metaString(existingMeta, "issuer"),
			accountName: metaString(existingMeta, "accountName"),
			url: metaString(existingMeta, "url"),
			secretKey: row.encryptedSecret,
			dek: metaString(existingMeta, "dek")
		}, TOTP_SEALED_FIELDS, mek);
		const { sealed, metadata } = await sealTotpPayload({
			issuer: optionalStr(body.issuer, 200) ?? existingFields.issuer,
			accountName: optionalStr(body.accountName, 200) ?? existingFields.accountName,
			url: optionalStr(body.url, 2e3) ?? existingFields.url,
			secretKey: plainSecret.replace(/\s+/g, ""),
			algorithm: optionalStr(body.algorithm, 20) ?? (typeof existingMeta.algorithm === "string" ? existingMeta.algorithm : "SHA1"),
			digits: totpOptionNumber(body.digits, totpOptionNumber(existingMeta.digits, 6)),
			period: totpOptionNumber(body.period, totpOptionNumber(existingMeta.period, 30))
		}, mek, metaString(existingMeta, "dek"));
		patch.encryptedSecret = sealed.secretKey ?? "";
		patch.metadata = metadata;
	} else {
		if (body.encryptedSecret !== void 0) {
			const encryptedSecret = str(body.encryptedSecret, 2e4);
			if (!encryptedSecret) throw new ApiError(400, "Missing encrypted secret");
			patch.encryptedSecret = encryptedSecret;
		}
		if (body.metadata !== void 0) patch.metadata = normalizedMetadata(body.metadata);
	}
	if (Object.keys(patch).length > 0) await db.update(totpSecrets).set(patch).where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId)));
	return apiGetTotp(userId, id, { mek });
}
async function apiDeleteTotp(userId, id) {
	if ((await db.select({ id: totpSecrets.id }).from(totpSecrets).where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId))).limit(1)).length === 0) throw new ApiError(404, "Authenticator not found");
	await db.delete(totpSecrets).where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId)));
	return {
		id,
		deleted: true,
		success: true
	};
}
function envKeyFromTitle(title) {
	return (title ?? "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase() || "SECRET";
}
function parseEnvLike(raw) {
	if (!raw || !raw.trim()) return null;
	const trimmed = raw.trim();
	if (trimmed.startsWith("{") && trimmed.endsWith("}")) try {
		const parsed = JSON.parse(trimmed);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return Object.entries(parsed).map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`).join("\n");
	} catch {}
	return raw;
}
function formatSecretEnv(unsealed, opts = {}) {
	const custom = parseEnvLike(unsealed.customFields ?? null);
	if (custom) return custom;
	const lines = [];
	if (!opts.pure && unsealed.username) lines.push(`USERNAME=${unsealed.username}`);
	if (unsealed.password) lines.push(`${envKeyFromTitle(opts.fallbackTitle)}=${unsealed.password}`);
	if (unsealed.url) lines.push(`URL=${unsealed.url}`);
	if (unsealed.notes) lines.push(`NOTES=${unsealed.notes}`);
	return lines.length > 0 ? lines.join("\n") : null;
}
function vaultRowFields(row) {
	return {
		name: row.title,
		username: row.username,
		password: row.password ?? row.encryptedData,
		url: row.url,
		notes: row.notes,
		customFields: row.customFields,
		cardNumber: row.cardNumber,
		cardholderName: row.cardholderName,
		cardExpiry: row.cardExpiry,
		cardCVV: row.cardCVV,
		cardPIN: row.cardPIN,
		dek: metaString(parseJsonMeta(row.metadata), "dek")
	};
}
function vaultViewBase(row) {
	const meta = parseJsonMeta(row.metadata);
	return {
		id: row.id,
		userId: row.userId,
		itemType: metaString(meta, "itemType") ?? (row.type || "login"),
		storageVersion: Number(row.storageVersion) >= 2 ? 2 : 1,
		folderId: metaString(meta, "folderId"),
		isFavorite: meta.isFavorite === true,
		isPinned: meta.isPinned === true,
		isEnv: meta.isEnv === true,
		isWorkspace: Boolean(row.isWorkspace),
		projectId: row.workspaceId,
		tags: Array.isArray(meta.tags) ? meta.tags.filter((tag) => typeof tag === "string") : [],
		updatedAt: row.updatedAt,
		createdAt: row.createdAt
	};
}
async function vaultView(row, opts) {
	const base = vaultViewBase(row);
	const fields = vaultRowFields(row);
	if (opts?.sealed) {
		const sealed = {};
		for (const field of VAULT_ENCRYPTED_FIELDS) {
			if (field === "name") continue;
			const value = fields[field];
			sealed[field] = typeof value === "string" && value.trim() ? value : null;
		}
		return {
			...base,
			name: "Protected Secret",
			username: null,
			url: null,
			hasSecret: !!(row.password || row.cardNumber),
			sealed
		};
	}
	if (opts?.mek) {
		const unsealed = await unsealFields(fields, VAULT_ENCRYPTED_FIELDS, opts.mek);
		const name = unsealed.name || row.title || "Untitled";
		return {
			...base,
			name,
			username: unsealed.username,
			url: unsealed.url,
			hasSecret: !!(unsealed.password || unsealed.cardNumber),
			envText: formatSecretEnv(unsealed, {
				pure: opts.pure,
				fallbackTitle: name
			}),
			...unsealed.password ? {
				secret: unsealed.password,
				password: unsealed.password
			} : {},
			...unsealed.notes ? { notes: unsealed.notes } : {},
			...unsealed.customFields ? { customFields: unsealed.customFields } : {},
			...unsealed.cardNumber ? { cardNumber: unsealed.cardNumber } : {},
			...unsealed.cardholderName ? { cardholderName: unsealed.cardholderName } : {},
			...unsealed.cardExpiry ? { cardExpiry: unsealed.cardExpiry } : {},
			...unsealed.cardCVV ? { cardCVV: unsealed.cardCVV } : {},
			...unsealed.cardPIN ? { cardPIN: unsealed.cardPIN } : {}
		};
	}
	return {
		...base,
		name: row.title || "Untitled",
		username: null,
		url: null,
		hasSecret: !!(row.password || row.cardNumber)
	};
}
async function vaultScope(userId) {
	const wsIds = await myWorkspaceIds(userId);
	return wsIds.length > 0 ? or(eq(vaultItems.userId, userId), inArray(vaultItems.workspaceId, wsIds)) : eq(vaultItems.userId, userId);
}
async function loadVaultItem(userId, id) {
	const row = (await db.select().from(vaultItems).where(and(eq(vaultItems.id, id), eq(vaultItems.isTrashed, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Vault item not found");
	if (row.userId !== userId) {
		if (!(row.workspaceId ? (await myWorkspaceIds(userId)).includes(row.workspaceId) : false)) throw new ApiError(404, "Vault item not found");
	}
	return row;
}
async function apiListVaultItems(userId, options = {}) {
	const filters = [await vaultScope(userId), eq(vaultItems.isTrashed, false)];
	if (options.workspaceId) filters.push(eq(vaultItems.workspaceId, options.workspaceId));
	const rows = await db.select().from(vaultItems).where(and(...filters)).orderBy(desc(vaultItems.updatedAt)).limit(Math.min(200, Math.max(1, options.limit ?? 50)));
	return Promise.all(rows.map((row) => vaultView(row, options)));
}
async function apiGetVaultItem(userId, id, opts) {
	return vaultView(await loadVaultItem(userId, id), opts);
}
async function apiGetPublicVaultItem(idOrShareUrl, opts = {}) {
	let cleanId = idOrShareUrl.trim();
	let shareKey = opts.shareKey?.trim() || null;
	if (cleanId.includes("/vault/")) {
		const parts = cleanId.split("/vault/")[1].split(/[#/?]/);
		cleanId = parts[0];
		if (parts[1] && !shareKey) shareKey = parts[1];
	} else if (cleanId.includes("#")) {
		const [rawId, rawKey] = cleanId.split("#");
		cleanId = rawId;
		if (rawKey && !shareKey) shareKey = rawKey;
	} else if (cleanId.includes("/") && !cleanId.startsWith("http")) {
		const [rawId, rawKey] = cleanId.split("/");
		cleanId = rawId;
		if (rawKey && !shareKey) shareKey = rawKey;
	}
	const row = (await db.select().from(vaultItems).where(and(eq(vaultItems.id, cleanId), eq(vaultItems.isTrashed, false))).limit(1)).at(0);
	if (!row) throw new ApiError(404, "Public secret not found or is not shared publicly");
	const meta = parseJsonMeta(row.metadata);
	if (!(meta.isPublic === true || meta.isGuest === true || meta.isShared === true || row.isWorkspace)) throw new ApiError(404, "Public secret not found or is not shared publicly");
	const itemType = metaString(meta, "itemType") ?? (row.type || "login");
	const fields = vaultRowFields(row);
	if (!shareKey) {
		const sealed = {};
		for (const field of VAULT_ENCRYPTED_FIELDS) {
			if (field === "name") continue;
			const value = fields[field];
			sealed[field] = typeof value === "string" && value.trim() ? value : null;
		}
		return {
			id: row.id,
			name: "Protected Secret",
			itemType,
			isPublic: true,
			hasSecret: !!(row.password || row.cardNumber),
			sealed,
			envText: null,
			keyUsed: false
		};
	}
	const keyBytes = parseKeyToBytes(shareKey);
	if (keyBytes.length !== 32) throw new ApiError(400, "Invalid share key");
	const unsealed = await unsealFields(fields, VAULT_ENCRYPTED_FIELDS, keyBytes);
	const name = unsealed.name || row.title || "Shared secret";
	return {
		id: row.id,
		name,
		itemType,
		username: unsealed.username,
		url: unsealed.url,
		hasSecret: !!(unsealed.password || unsealed.cardNumber),
		...unsealed.password ? {
			secret: unsealed.password,
			password: unsealed.password
		} : {},
		...unsealed.notes ? { notes: unsealed.notes } : {},
		...unsealed.customFields ? { customFields: unsealed.customFields } : {},
		...unsealed.cardNumber ? { cardNumber: unsealed.cardNumber } : {},
		...unsealed.cardholderName ? { cardholderName: unsealed.cardholderName } : {},
		...unsealed.cardExpiry ? { cardExpiry: unsealed.cardExpiry } : {},
		...unsealed.cardCVV ? { cardCVV: unsealed.cardCVV } : {},
		...unsealed.cardPIN ? { cardPIN: unsealed.cardPIN } : {},
		isPublic: true,
		format: opts.format ?? null,
		envText: formatSecretEnv(unsealed, {
			pure: opts.pure,
			fallbackTitle: name
		}),
		keyUsed: true
	};
}
function vaultString(value) {
	if (value === null || value === void 0) return null;
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
}
async function apiCreateVaultItem(userId, body, opts) {
	const name = (str(body.name, 200) || str(body.title, 200)).trim();
	if (!name) throw new ApiError(400, "name required");
	const mek = opts?.mek ?? resolveMek(body.mek);
	if (!mek) throw new ApiError(400, "Vault creation requires an unlocked vault key (X-MEK or mek)");
	const workspaceId = optionalStr(opts?.workspaceId ?? body.workspaceId ?? body.projectId, 100);
	if (workspaceId && !await canWriteToWorkspace(userId, workspaceId)) throw new ApiError(403, "You cannot write to this workspace");
	const rawSecret = body.encrypted_data != null ? String(body.encrypted_data) : body.encryptedData != null ? String(body.encryptedData) : body.secret != null ? String(body.secret) : body.password != null ? String(body.password) : "";
	const itemType = (optionalStr(body.itemType, 50) ?? optionalStr(body.type, 50) ?? "login").trim();
	const { encryptedFields, wrappedDek } = await sealFields({
		name,
		username: vaultString(body.username),
		password: rawSecret || null,
		url: vaultString(body.url),
		notes: vaultString(body.notes),
		customFields: vaultString(body.customFields),
		cardNumber: vaultString(body.cardNumber),
		cardholderName: vaultString(body.cardholderName),
		cardExpiry: vaultString(body.cardExpiry),
		cardCVV: vaultString(body.cardCVV),
		cardPIN: vaultString(body.cardPIN)
	}, VAULT_ENCRYPTED_FIELDS, mek);
	const id = crypto.randomUUID();
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const metadata = JSON.stringify({
		itemType,
		dek: wrappedDek,
		folderId: optionalStr(body.folderId, 100),
		isFavorite: bool(body.isFavorite),
		isPinned: bool(body.isPinned),
		isEnv: bool(body.isEnv),
		isPublic: bool(body.isPublic) || bool(body.public),
		isGuest: bool(body.isGuest),
		isShared: bool(body.isShared),
		tags: Array.isArray(body.tags) ? body.tags.filter((tag) => typeof tag === "string") : []
	});
	await db.insert(vaultItems).values({
		id,
		userId,
		title: name,
		type: itemType,
		encryptedData: encryptedFields.password ?? null,
		iv: null,
		metadata,
		username: encryptedFields.username ?? null,
		password: encryptedFields.password ?? null,
		url: encryptedFields.url ?? null,
		notes: encryptedFields.notes ?? null,
		customFields: encryptedFields.customFields ?? null,
		cardNumber: encryptedFields.cardNumber ?? null,
		cardholderName: encryptedFields.cardholderName ?? null,
		cardExpiry: encryptedFields.cardExpiry ?? null,
		cardCVV: encryptedFields.cardCVV ?? null,
		cardPIN: encryptedFields.cardPIN ?? null,
		isTrashed: false,
		isWorkspace: Boolean(workspaceId),
		workspaceId: workspaceId ?? null,
		storageVersion: 2,
		createdAt: now,
		updatedAt: now
	});
	if (workspaceId) await db.insert(workspaceObjects).values({
		id: crypto.randomUUID(),
		workspaceId,
		entityKind: "credential",
		entityId: id,
		userId,
		createdAt: now
	});
	return apiGetVaultItem(userId, id, { mek });
}
async function apiUpdateVaultItem(userId, id, body, opts) {
	const row = await loadVaultItem(userId, id);
	if (row.userId !== userId && row.workspaceId) {
		if (!await canWriteToWorkspace(userId, row.workspaceId)) throw new ApiError(403, "You cannot edit this workspace item");
	}
	const existingMeta = parseJsonMeta(row.metadata);
	const meta = {
		itemType: optionalStr(body.itemType, 50) ?? optionalStr(body.type, 50) ?? metaString(existingMeta, "itemType") ?? (row.type || "login"),
		dek: metaString(existingMeta, "dek"),
		folderId: optionalStr(body.folderId, 100) ?? metaString(existingMeta, "folderId"),
		isFavorite: body.isFavorite !== void 0 ? bool(body.isFavorite) : existingMeta.isFavorite === true,
		isPinned: body.isPinned !== void 0 ? bool(body.isPinned) : existingMeta.isPinned === true,
		isEnv: body.isEnv !== void 0 ? bool(body.isEnv) : existingMeta.isEnv === true,
		isPublic: body.isPublic !== void 0 || body.public !== void 0 ? bool(body.isPublic ?? body.public) : existingMeta.isPublic === true,
		isGuest: body.isGuest !== void 0 ? bool(body.isGuest) : existingMeta.isGuest === true,
		isShared: body.isShared !== void 0 ? bool(body.isShared) : existingMeta.isShared === true,
		tags: body.tags !== void 0 ? Array.isArray(body.tags) ? body.tags.filter((tag) => typeof tag === "string") : [] : Array.isArray(existingMeta.tags) ? existingMeta.tags : []
	};
	const patch = {
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		metadata: JSON.stringify(meta)
	};
	const name = (str(body.name, 200) || str(body.title, 200)).trim();
	if (name) patch.title = name;
	const secretInput = {};
	if (body.username !== void 0) secretInput.username = vaultString(body.username);
	if (body.password !== void 0 || body.secret !== void 0 || body.encrypted_data !== void 0) secretInput.password = vaultString(body.password ?? body.secret ?? body.encrypted_data);
	if (body.url !== void 0) secretInput.url = vaultString(body.url);
	if (body.notes !== void 0) secretInput.notes = vaultString(body.notes);
	if (body.customFields !== void 0) secretInput.customFields = vaultString(body.customFields);
	if (body.cardNumber !== void 0) secretInput.cardNumber = vaultString(body.cardNumber);
	if (body.cardholderName !== void 0) secretInput.cardholderName = vaultString(body.cardholderName);
	if (body.cardExpiry !== void 0) secretInput.cardExpiry = vaultString(body.cardExpiry);
	if (body.cardCVV !== void 0) secretInput.cardCVV = vaultString(body.cardCVV);
	if (body.cardPIN !== void 0) secretInput.cardPIN = vaultString(body.cardPIN);
	if (Object.keys(secretInput).length > 0) {
		const mek = opts?.mek ?? resolveMek(body.mek);
		if (!mek) throw new ApiError(400, "Updating secret fields requires an unlocked vault key (X-MEK)");
		const { encryptedFields, wrappedDek } = await sealFields(secretInput, VAULT_ENCRYPTED_FIELDS, mek, metaString(existingMeta, "dek"));
		meta.dek = wrappedDek;
		patch.metadata = JSON.stringify(meta);
		const encrypted = encryptedFields;
		for (const key of [
			"username",
			"password",
			"url",
			"notes",
			"customFields",
			"cardNumber",
			"cardholderName",
			"cardExpiry",
			"cardCVV",
			"cardPIN"
		]) if (encrypted[key] !== void 0) patch[key] = encrypted[key];
		if (encrypted.password !== void 0) patch.encryptedData = encrypted.password;
		patch.storageVersion = 2;
	}
	if (meta.itemType) patch.type = String(meta.itemType);
	await db.update(vaultItems).set(patch).where(and(eq(vaultItems.id, id), eq(vaultItems.isTrashed, false)));
	return apiGetVaultItem(userId, id, { mek: opts?.mek ?? resolveMek(body.mek) });
}
async function apiDeleteVaultItem(userId, id) {
	const row = await loadVaultItem(userId, id);
	if (row.userId !== userId && row.workspaceId) {
		if (!await canWriteToWorkspace(userId, row.workspaceId)) throw new ApiError(403, "You cannot delete this workspace item");
	}
	await db.update(vaultItems).set({
		isTrashed: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(vaultItems.id, id));
	return {
		id,
		deleted: true,
		success: true
	};
}
async function apiVaultKeychainStatus(userId) {
	const personalKeychain = (await db.select({ id: keychain.id }).from(keychain).where(eq(keychain.userId, userId)).limit(1)).length > 0;
	return {
		managedEnabled: false,
		managedAvailable: false,
		personalKeychain,
		mode: personalKeychain ? "personal" : "none"
	};
}
async function apiUnlockVault(userId, masterPassword) {
	const rows = await db.select().from(keychain).where(eq(keychain.userId, userId)).limit(20);
	const passwordRow = rows.find((row) => row.type === "password") ?? rows.at(0);
	if (!passwordRow) throw new ApiError(404, "Keychain entry not found for user");
	const salt = passwordRow.nonce ?? metaString(parseJsonMeta(passwordRow.metadata), "salt") ?? "";
	const wrappedKey = passwordRow.encryptedPayload;
	const params = parseJsonMeta(passwordRow.metadata).params ?? passwordRow.metadata;
	const saltIsArgon = salt.length === 32 || salt.length === 44;
	const paramsIsArgon = typeof params === "string" ? params.includes("Argon2id") : Boolean(params && typeof params === "object" && "algo" in params && params.algo === "Argon2id");
	const isArgon = saltIsArgon || paramsIsArgon;
	if (!masterPassword) return {
		success: true,
		unlocked: false,
		keychain: {
			wrappedKey,
			salt,
			params,
			isArgon
		}
	};
	const mek = await deriveMekFromMasterPassword({
		password: masterPassword,
		salt,
		wrappedKey,
		params,
		isArgon
	});
	if (!mek) throw new ApiError(401, "Invalid master password");
	let binary = "";
	for (const byte of mek) binary += String.fromCharCode(byte);
	return {
		success: true,
		unlocked: true,
		mekHex: Array.from(mek, (byte) => byte.toString(16).padStart(2, "0")).join(""),
		mekBase64: btoa(binary),
		isArgon
	};
}
async function apiGetWorkspace(userId, id) {
	const row = (await db.select().from(workspaces).where(eq(workspaces.id, id)).limit(1)).at(0);
	const memberIds = await myWorkspaceIds(userId);
	if (!row || !memberIds.includes(id)) throw new ApiError(404, "Workspace not found");
	return {
		id: row.id,
		name: row.name,
		description: row.description ?? "",
		isAgentic: Boolean(row.isAgentic),
		isPublic: Boolean(row.isPublic),
		role: row.creatorId === userId || row.ownerId === userId ? "owner" : "member",
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}
async function apiUpdateWorkspace(userId, id, body) {
	if (!await canManageWorkspace(userId, id)) throw new ApiError(403, "Only workspace owners can update this workspace");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (body.name !== void 0) {
		const name = str(body.name, 120).trim();
		if (!name) throw new ApiError(400, "Give the workspace a name");
		patch.name = name;
	}
	if (body.description !== void 0) patch.description = str(body.description, 500);
	await db.update(workspaces).set(patch).where(eq(workspaces.id, id));
	return apiGetWorkspace(userId, id);
}
async function apiDeleteWorkspace(userId, id) {
	if (!await canManageWorkspace(userId, id)) throw new ApiError(403, "Only workspace owners can delete this workspace");
	await db.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, id));
	await db.delete(workspaceObjects).where(eq(workspaceObjects.workspaceId, id));
	await db.delete(workspaces).where(eq(workspaces.id, id));
	return {
		id,
		deleted: true,
		success: true
	};
}
async function apiAttachWorkspaceObject(userId, workspaceId, body) {
	await assertWorkspaceAccess(userId, workspaceId);
	const entityKind = String(body.entityKind ?? body.kind ?? "").trim();
	const entityId = String(body.entityId ?? body.id ?? "").trim();
	if (!entityKind || !entityId) throw new ApiError(400, "entityKind and entityId required");
	const attached = (await db.select({ id: workspaceObjects.id }).from(workspaceObjects).where(and(eq(workspaceObjects.workspaceId, workspaceId), eq(workspaceObjects.entityKind, entityKind), eq(workspaceObjects.entityId, entityId))).limit(1)).at(0);
	if (attached) return {
		id: attached.id,
		workspaceId,
		entityKind,
		entityId,
		attached: true,
		alreadyAttached: true
	};
	const id = crypto.randomUUID();
	await db.insert(workspaceObjects).values({
		id,
		workspaceId,
		entityKind,
		entityId,
		userId,
		createdAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	return {
		id,
		workspaceId,
		entityKind,
		entityId,
		attached: true
	};
}
async function apiListWorkspaceCollaborators(userId, id) {
	if (!await canWriteToWorkspace(userId, id)) throw new ApiError(404, "Workspace not found");
	return (await db.select({
		userId: workspaceMembers.userId,
		role: workspaceMembers.role,
		name: user.name,
		email: user.email,
		username: user.username
	}).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.workspaceId, id))).map((row) => ({
		userId: row.userId,
		name: row.name,
		email: row.email,
		username: row.username ?? null,
		role: row.role,
		isYou: row.userId === userId
	}));
}
async function apiAddWorkspaceCollaborator(userId, id, body) {
	if (!await canManageWorkspace(userId, id)) throw new ApiError(403, "Only workspace owners can add members");
	const identifier = (str(body.identifier, 320) || str(body.email, 320) || str(body.username, 320) || str(body.userId, 320)).trim();
	if (!identifier) throw new ApiError(400, "Enter an email or username");
	const found = (await db.select({
		id: user.id,
		name: user.name,
		email: user.email,
		username: user.username
	}).from(user).where(or(eq(user.id, identifier), eq(user.email, identifier), eq(user.username, identifier), eq(user.username, identifier.toLowerCase()))).limit(1)).at(0);
	if (!found) throw new ApiError(404, "No account matches that email or username");
	if (found.id === userId) throw new ApiError(400, "You are already in this workspace");
	if ((await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, found.id))).limit(1)).length > 0) throw new ApiError(400, "That person is already a member");
	await db.insert(workspaceMembers).values({
		id: crypto.randomUUID(),
		workspaceId: id,
		userId: found.id,
		role: "member",
		createdAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	return {
		userId: found.id,
		name: found.name,
		email: found.email,
		username: found.username ?? null,
		role: "member",
		isYou: false
	};
}
async function apiRemoveWorkspaceCollaborator(userId, id, targetUserId) {
	if (!await canManageWorkspace(userId, id)) throw new ApiError(403, "Only workspace owners can remove members");
	const workspace = (await db.select({
		creatorId: workspaces.creatorId,
		ownerId: workspaces.ownerId
	}).from(workspaces).where(eq(workspaces.id, id)).limit(1)).at(0);
	if (!workspace) throw new ApiError(404, "Workspace not found");
	if (targetUserId === workspace.creatorId || targetUserId === workspace.ownerId) throw new ApiError(400, "The workspace owner cannot be removed");
	await db.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, targetUserId)));
	return {
		userId: targetUserId,
		removed: true,
		success: true
	};
}
async function apiCreateWorkspace(userId, body) {
	const name = str(body.name, 120).trim();
	if (!name) throw new ApiError(400, "Give the workspace a name");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(workspaces).values({
		id,
		creatorId: userId,
		ownerId: userId,
		name,
		description: str(body.description, 500).trim(),
		inviteCode: crypto.randomUUID().replace(/-/g, ""),
		isPublic: false,
		isAgentic: bool(body.isAgentic),
		isLocked: false,
		createdAt: now,
		updatedAt: now
	});
	await db.insert(workspaceMembers).values({
		id: crypto.randomUUID(),
		workspaceId: id,
		userId,
		role: "owner",
		createdAt: now
	});
	return {
		id,
		name,
		createdAt: now
	};
}
export { apiListEvents as $, listInstalledFlowIds as $n, sealFields as $t, apiDeleteVaultItem as A, scopeCatalog as An, apiSyncAccount as At, apiGetIdea as B, setFormPublished as Bn, apiUpdateVaultItem as Bt, apiDeleteEvent as C, getEnclaveEnvelopeForPat as Cn, apiResumeAgentSession as Ct, apiDeleteIdea as D, normalizeScopes as Dn, apiSignIn as Dt, apiDeleteGoal as E, listTokensForUser as En, apiSendThreadMessage as Et, apiGetChat as F, getFormDetail as Fn, apiUpdateFlow as Ft, apiGetWorkspace as G, getFlow as Gn, scopeOk as Gt, apiGetThread as H, updateForm as Hn, apiVaultKeychainStatus as Ht, apiGetEvent as I, getPublicForm as In, apiUpdateForm as It, apiListAgentMessages as J, getPublicFlow as Jn, decodeDekFragment as Jt, apiInviteCollaborator as K, getFlowActivation as Kn, VAULT_ENCRYPTED_FIELDS as Kt, apiGetFlow as L, listFormResponses as Ln, apiUpdateGoal as Lt, apiEnsureThread as M, verifyBearer as Mn, apiUnlockVault as Mt, apiGetAgentBrief as N, createForm as Nn, apiUpdateAgentSession as Nt, apiDeleteTag as O, revokeToken as On, apiSignUp as Ot, apiGetAgentSession as P, deleteForm as Pn, apiUpdateEvent as Pt, apiListChats as Q, listFlows as Qn, looksEncrypted as Qt, apiGetForm as R, listForms as Rn, apiUpdateIdea as Rt, apiDeleteChatChannel as S, createTokenForUser as Sn, apiRespondCollaborator as St, apiDeleteForm as T, listTokens as Tn, apiSendChatMessage as Tt, apiGetTotp as U, createFlow as Un, api_v1_exports as Ut, apiGetPublicVaultItem as V, submitFormResponse as Vn, apiUpdateWorkspace as Vt, apiGetVaultItem as W, deleteFlow as Wn, resolveMek as Wt, apiListChatChannels as X, installSharedFlow as Xn, deriveMekFromMasterPassword as Xt, apiListAgentSessions as Y, installFlow as Yn, decryptWithDek as Yt, apiListChatMessages as Z, listFlowRuns as Zn, encodeDekFragment as Zt, apiCreateTag as _, FlowBindingService as _n, postAgentMessage as _r, apiProfile as _t, apiAuthStatus as a, setGoalReminderEnabled as an, uninstallSharedFlow as ar, apiListIdentities as at, apiCreateWorkspace as b, workspaceScopeKey as bn, updateAgentSession as br, apiRemoveWorkspaceCollaborator as bt, apiCreateAgentSession as c, cancelScheduledJob as cn, addAgentCheckpoint as cr, apiListSharedWithMe as ct, apiCreateEvent as d, rescheduleJob as dn, getAgentSession as dr, apiListThreads as dt, unsealFields as en, listSharedFlows as er, apiListFlows as et, apiCreateFlow as f, runDueScheduledJobs as fn, getAgentSessionHandoff as fr, apiListTotp as ft, apiCreateIdea as g, normalizeScope as gn, listAgentSessions as gr, apiPostAgentMessage as gt, apiCreateHarnessSession as h, FlowInstallService as hn, listAgentMessages as hr, apiListWorkspaces as ht, apiAttachWorkspaceObject as i, setEventReminderEnabled as in, uninstallFlow as ir, apiListIdeas as it, apiDeleteWorkspace as j, updateTokenScopesForUser as jn, apiSyncHandshake as jt, apiDeleteTotp as k, revokeTokenForUser as kn, apiSubmitFeedback as kt, apiCreateChat as l, createScheduledJob as ln, createAgentSession as lr, apiListTags as lt, apiCreateGoal as m, runServerFlow as mn, getPublicAgentSession as mr, apiListWorkspaceCollaborators as mt, apiAddWorkspaceCollaborator as n, unwrapDekBase64 as nn, setFlowPublic as nr, apiListForms as nt, apiBillingStatus as o, syncEventReminder as on, updateFlow as or, apiListObjects as ot, apiCreateForm as p, emitFlowEvent as pn, getPublicAgentMessage as pr, apiListVaultItems as pt, apiListAgentCheckpoints as q, getObjectFlows as qn, createMekForPassword as qt, apiAppendHarnessMirror as r, isReminderEnabled as rn, setObjectFlowEnabled as rr, apiListGoals as rt, apiCreateAgentCheckpoint as s, syncGoalReminder as sn, updateFlowActivation as sr, apiListResourceCollaborators as st, ApiError as t, unsealVaultRow as tn, runFlowNow as tr, apiListFormResponses as tt, apiCreateChatChannel as u, listScheduledJobs as un, deleteAgentSession as ur, apiListThreadMessages as ut, apiCreateTotp as v, objectScopeKey as vn, setAgentMessagePublic as vr, apiPublishFlow as vt, apiDeleteFlow as w, getOwnedToken as wn, apiSearch as wt, apiDeleteAgentSession as x, createToken as xn, apiRenameChatChannel as xt, apiCreateVaultItem as y, resolveFlowBinding as yn, setAgentSessionPublic as yr, apiRemoveCollaborator as yt, apiGetGoal as z, setFormClosed as zn, apiUpdateTotp as zt };
