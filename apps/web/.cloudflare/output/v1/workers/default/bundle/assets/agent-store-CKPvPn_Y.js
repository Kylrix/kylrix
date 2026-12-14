import { It as createLocalStore } from "./router-CiT7hlJn.js";
// src/lib/offline/agent-store.ts
var sessionStore = createLocalStore("agentSessions");
var messageStore = createLocalStore("agentMessages");
var checkpointStore = createLocalStore("agentCheckpoints");
async function listLocalAgentSessions() {
	return (await sessionStore.list()).sort((a, b) => (a.updatedAt ?? "") < (b.updatedAt ?? "") ? 1 : -1);
}
async function getLocalAgentSession(id) {
	return (await sessionStore.list()).find((row) => row.id === id) ?? null;
}
async function saveLocalAgentSession(session) {
	await sessionStore.save(session);
}
async function deleteLocalAgentSession(id) {
	await sessionStore.remove(id);
}
function buildLocalAgentSession(input) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	return {
		id: crypto.randomUUID(),
		title: input.title?.trim().slice(0, 120) || "New session",
		harness: "kylrix",
		status: "active",
		isPinned: false,
		isPublic: false,
		workspaceId: input.workspaceId ?? null,
		createdAt: now,
		updatedAt: now,
		localOnly: true,
		pendingAction: "create"
	};
}
function buildPendingAgentUpdate(session, patch) {
	return {
		...session,
		...patch,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingAction: "update"
	};
}
function buildPendingAgentDelete(session) {
	return {
		...session,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingDelete: true
	};
}
async function listLocalAgentMessages(sessionId) {
	return (await messageStore.list()).filter((row) => row.sessionId === sessionId).sort((a, b) => (a.createdAt ?? "") < (b.createdAt ?? "") ? -1 : 1);
}
async function saveLocalAgentMessage(message) {
	await messageStore.save(message);
}
async function deleteLocalAgentMessage(id) {
	await messageStore.remove(id);
}
function buildLocalAgentMessage(sessionId, content) {
	return {
		id: `local_${crypto.randomUUID()}`,
		sessionId,
		role: "user",
		content,
		source: "kylrix-web-offline",
		author: null,
		createdAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true,
		pendingSend: true
	};
}
async function listLocalAgentCheckpoints(sessionId) {
	return (await checkpointStore.list()).filter((row) => row.sessionId === sessionId).sort((a, b) => a.createdAt < b.createdAt ? -1 : 1);
}
async function saveLocalAgentCheckpoint(checkpoint) {
	await checkpointStore.save(checkpoint);
}
async function deleteLocalAgentCheckpoint(id) {
	await checkpointStore.remove(id);
}
function buildLocalAgentCheckpoint(sessionId, input) {
	return {
		id: `local_${crypto.randomUUID()}`,
		sessionId,
		summary: input.summary.trim().slice(0, 8e3),
		next: input.next?.trim().slice(0, 2e3) || void 0,
		kind: input.kind,
		createdAt: (/* @__PURE__ */ new Date()).toISOString(),
		localOnly: true
	};
}
export { buildPendingAgentUpdate as a, deleteLocalAgentSession as c, listLocalAgentMessages as d, listLocalAgentSessions as f, saveLocalAgentSession as h, buildPendingAgentDelete as i, getLocalAgentSession as l, saveLocalAgentMessage as m, buildLocalAgentMessage as n, deleteLocalAgentCheckpoint as o, saveLocalAgentCheckpoint as p, buildLocalAgentSession as r, deleteLocalAgentMessage as s, buildLocalAgentCheckpoint as t, listLocalAgentCheckpoints as u };
