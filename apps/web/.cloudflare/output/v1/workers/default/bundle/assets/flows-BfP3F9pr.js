import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { Q as workflows, at as eq, ht as ne, it as and, lt as inArray, rt as desc, t as db, vt as or, y as flowRuns } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { _n as FlowBindingService, hn as FlowInstallService, mn as runServerFlow, vn as objectScopeKey, yn as resolveFlowBinding } from "./api-v1-zb3c3I23.js";
// src/server/flows.ts?tss-serverfn-split
var LIST_LIMIT = 200;
function listLength(raw) {
	if (!raw) return 0;
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.length : 0;
	} catch {
		return 0;
	}
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var listFlows_createServerFn_handler = createServerRpc({
	id: "4e016f8701dcc8a1deaca28f3a364035139a6d8eb2f00c5843aa4e085640717f",
	name: "listFlows",
	filename: "src/server/flows.ts"
}, (opts) => listFlows.__executeServer(opts));
var listFlows = createServerFn({ method: "GET" }).handler(listFlows_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return listFlowsForUser(userId);
});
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
	}).from(workflows).where(eq(workflows.ownerId, userId)).orderBy(desc(workflows.updatedAt)).limit(typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? Math.min(LIST_LIMIT, Math.floor(limit)) : LIST_LIMIT)).map((row) => ({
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
var getFlow_createServerFn_handler = createServerRpc({
	id: "0631a9cec67e1e360eb0b64980b3d28f3d8224781d903b62d481edbd9a7e8d46",
	name: "getFlow",
	filename: "src/server/flows.ts"
}, (opts) => getFlow.__executeServer(opts));
var getFlow = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	return getFlowForUser(userId, data.id);
});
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
var getPublicFlow_createServerFn_handler = createServerRpc({
	id: "81c8251215a01179dc36579d4e5a278f25be634e3d64156d540bdc919daa7fe8",
	name: "getPublicFlow",
	filename: "src/server/flows.ts"
}, (opts) => getPublicFlow.__executeServer(opts));
var getPublicFlow = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicFlow_createServerFn_handler, async ({ data }) => {
	const row = (await db.select().from(workflows).where(and(or(eq(workflows.id, data.id), eq(workflows.workflowId, data.id)), eq(workflows.isPublic, true))).limit(1)).at(0);
	if (!row) return null;
	return {
		id: row.id,
		workflowId: row.workflowId,
		name: row.name,
		description: row.description ?? "",
		kind: row.flowKind ?? "automation",
		isPublic: true,
		reviewStatus: row.reviewStatus,
		stepCount: listLength(row.steps),
		triggerCount: listLength(row.triggers),
		installCount: row.installCount ?? 0,
		version: row.version ?? 1,
		updatedAt: row.updatedAt,
		steps: parseSteps(row.steps),
		triggers: parseSteps(row.triggers),
		isOwner: false
	};
});
function normalizeInputSteps(raw) {
	return (Array.isArray(raw) ? raw : []).slice(0, 50).map((entry, index) => {
		const record = entry && typeof entry === "object" ? entry : {};
		return {
			name: String(record.title ?? record.name ?? "").trim().slice(0, 140) || `Step ${index + 1}`,
			description: String(record.detail ?? record.description ?? "").trim().slice(0, 4e3)
		};
	});
}
var createFlow_createServerFn_handler = createServerRpc({
	id: "78f238474ff9c854681ce2e0f84815910f969f5d71745f274337dd83de1d3ae9",
	name: "createFlow",
	filename: "src/server/flows.ts"
}, (opts) => createFlow.__executeServer(opts));
var createFlow = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	name: String(input.name ?? "").trim().slice(0, 200),
	description: String(input.description ?? "").trim().slice(0, 2e4),
	kind: String(input.kind ?? "automation").trim().slice(0, 60) || "automation"
})).handler(createFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create a flow");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const existing = (data.id ? await db.select({ ownerId: workflows.ownerId }).from(workflows).where(eq(workflows.id, data.id)).limit(1) : []).at(0);
	if (existing && existing.ownerId !== userId) throw new Error("Flow not found");
	if (existing) {
		await db.update(workflows).set({
			name: data.name || "Untitled flow",
			description: data.description,
			flowKind: data.kind,
			updatedAt: now
		}).where(eq(workflows.id, data.id));
		return { id: data.id };
	}
	const id = data.id ?? crypto.randomUUID();
	await db.insert(workflows).values({
		id,
		workflowId: `wf_${crypto.randomUUID()}`,
		name: data.name || "Untitled flow",
		description: data.description,
		niche: "general",
		steps: JSON.stringify([]),
		triggers: JSON.stringify([]),
		flowKind: data.kind,
		reviewStatus: "approved",
		isPublic: false,
		ownerId: userId,
		installCount: 0,
		version: 1,
		createdAt: now,
		updatedAt: now
	});
	return { id };
});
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
var updateFlow_createServerFn_handler = createServerRpc({
	id: "291e9078027811ea409a7061a62a417988211f9f2885d8b42c5c6546ac745354",
	name: "updateFlow",
	filename: "src/server/flows.ts"
}, (opts) => updateFlow.__executeServer(opts));
var updateFlow = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	name: input.name,
	description: input.description,
	steps: input.steps,
	triggers: input.triggers
})).handler(updateFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to edit this flow");
	return { id: await updateFlowForUser(userId, data.id, {
		name: data.name,
		description: data.description,
		steps: data.steps,
		triggers: data.triggers
	}) };
});
var deleteFlow_createServerFn_handler = createServerRpc({
	id: "342e43013938f170b0712c93abe0f02798eb684c32f884add48971a767d87633",
	name: "deleteFlow",
	filename: "src/server/flows.ts"
}, (opts) => deleteFlow.__executeServer(opts));
var deleteFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete this flow");
	const row = await loadFlowRow(data.id, userId);
	if (!row) throw new Error("Flow not found");
	await db.delete(workflows).where(eq(workflows.id, row.id));
	return { deleted: true };
});
var setFlowPublic_createServerFn_handler = createServerRpc({
	id: "5442e884361f114b62e4054a72ed91b875f146039f039b025104a40b0519379c",
	name: "setFlowPublic",
	filename: "src/server/flows.ts"
}, (opts) => setFlowPublic.__executeServer(opts));
var setFlowPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(setFlowPublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share a flow");
	const row = await loadFlowRow(data.id, userId);
	if (!row) throw new Error("Flow not found");
	await db.update(workflows).set({
		isPublic: data.isPublic,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(workflows.id, row.id));
	return {
		id: row.id,
		isPublic: data.isPublic
	};
});
var ALL_SURFACES = [
	"web",
	"mcp",
	"api"
];
var listInstalledFlowIds_createServerFn_handler = createServerRpc({
	id: "831ee933973d7885db29a6662c0252eb3c80138196a9ccbbb3de0c2608bf4381",
	name: "listInstalledFlowIds",
	filename: "src/server/flows.ts"
}, (opts) => listInstalledFlowIds.__executeServer(opts));
var listInstalledFlowIds = createServerFn({ method: "GET" }).handler(listInstalledFlowIds_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const installs = await FlowInstallService.listForInstaller(userId);
	return [...new Set(installs.map((install) => install.flowId))];
});
var getFlowActivation_createServerFn_handler = createServerRpc({
	id: "a08d745375fedacb4b3a06150645966c11152bfbf20a4f41cee62cbf0f9f54f9",
	name: "getFlowActivation",
	filename: "src/server/flows.ts"
}, (opts) => getFlowActivation.__executeServer(opts));
var getFlowActivation = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getFlowActivation_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return null;
	const row = await loadFlowRow(data.id, userId);
	if (!row) return null;
	const installs = await FlowInstallService.listForInstaller(userId);
	const bindings = await FlowBindingService.listForUser(userId);
	const resolved = resolveFlowBinding(bindings, row.id);
	return {
		installed: installs.some((install) => install.flowId === row.id),
		enabled: resolved.enabled,
		surfaces: resolved.surfaces ?? ALL_SURFACES
	};
});
var installFlow_createServerFn_handler = createServerRpc({
	id: "9b857c643f0303c2e9bc61caaa6d880aa8fe36cf12ead9575b0d0fc6a217c053",
	name: "installFlow",
	filename: "src/server/flows.ts"
}, (opts) => installFlow.__executeServer(opts));
var installFlow = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	scope: input.scope === "all" ? "all" : "user"
})).handler(installFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to install this flow");
	const row = await loadFlowRow(data.id, userId);
	if (!row) throw new Error("Flow not found");
	await FlowInstallService.install(userId, row.id, { type: data.scope });
	return getFlowActivation({ data: { id: row.id } });
});
var uninstallFlow_createServerFn_handler = createServerRpc({
	id: "b6d21c58e5fb4208b4696b006f32bea388621a4857ddfcb306d30c805980c31b",
	name: "uninstallFlow",
	filename: "src/server/flows.ts"
}, (opts) => uninstallFlow.__executeServer(opts));
var uninstallFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(uninstallFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to uninstall this flow");
	const row = await loadFlowRow(data.id, userId);
	if (!row) throw new Error("Flow not found");
	const installs = await FlowInstallService.listForInstaller(userId);
	for (const install of installs) if (install.flowId === row.id) await FlowInstallService.revoke(install.id, userId);
	return getFlowActivation({ data: { id: row.id } });
});
var updateFlowActivation_createServerFn_handler = createServerRpc({
	id: "bf0f9f25f3e3701129af8c3696183dc3503e51031a0421d1c28c247a5c5e3d80",
	name: "updateFlowActivation",
	filename: "src/server/flows.ts"
}, (opts) => updateFlowActivation.__executeServer(opts));
var updateFlowActivation = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	enabled: input.enabled === void 0 ? void 0 : input.enabled === true,
	surfaces: Array.isArray(input.surfaces) ? input.surfaces.filter((value) => ALL_SURFACES.includes(value)) : void 0
})).handler(updateFlowActivation_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to change this flow");
	const row = await loadFlowRow(data.id, userId);
	if (!row) throw new Error("Flow not found");
	if (data.surfaces !== void 0 && data.surfaces.length === 0) throw new Error("Keep at least one surface enabled");
	await FlowBindingService.upsert({
		userId,
		flowId: row.id,
		scopeType: "user",
		scopeKey: "user",
		enabled: data.enabled,
		surfaces: data.surfaces
	});
	return getFlowActivation({ data: { id: row.id } });
});
var runFlowNow_createServerFn_handler = createServerRpc({
	id: "1cdab0304ea316d497e6899b00da5ea4bd2f324bcb7b4b627f5980b6ec89f6d9",
	name: "runFlowNow",
	filename: "src/server/flows.ts"
}, (opts) => runFlowNow.__executeServer(opts));
var runFlowNow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(runFlowNow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to run this flow");
	const row = await loadFlowRow(data.id, userId);
	if (!row) throw new Error("Flow not found");
	return runServerFlow({
		userId,
		surface: "web",
		flowId: row.id,
		trigger: "manual"
	});
});
var listFlowRuns_createServerFn_handler = createServerRpc({
	id: "5096e20639edb646a257d7e1149b9b9617d5bd7e17848b159fdc1c9637ba7647",
	name: "listFlowRuns",
	filename: "src/server/flows.ts"
}, (opts) => listFlowRuns.__executeServer(opts));
var listFlowRuns = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(listFlowRuns_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return [];
	const row = await loadFlowRow(data.id, userId);
	if (!row) return [];
	return await db.select({
		id: flowRuns.id,
		trigger: flowRuns.trigger,
		surface: flowRuns.surface,
		status: flowRuns.status,
		error: flowRuns.error,
		durationMs: flowRuns.durationMs,
		createdAt: flowRuns.createdAt
	}).from(flowRuns).where(and(eq(flowRuns.userId, userId), eq(flowRuns.flowId, row.id))).orderBy(desc(flowRuns.createdAt)).limit(20);
});
var listSharedFlows_createServerFn_handler = createServerRpc({
	id: "097b253748d2e294de51a63cb72c198a2a26de6c9d3ab2546063818065ab9f61",
	name: "listSharedFlows",
	filename: "src/server/flows.ts"
}, (opts) => listSharedFlows.__executeServer(opts));
var listSharedFlows = createServerFn({ method: "GET" }).handler(listSharedFlows_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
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
	}).from(workflows).where(and(eq(workflows.isPublic, true), ne(workflows.ownerId, userId))).orderBy(desc(workflows.installCount), desc(workflows.updatedAt)).limit(50)).map((row) => ({
		id: row.id,
		workflowId: row.workflowId,
		name: row.name,
		description: row.description ?? "",
		kind: row.kind ?? "automation",
		isPublic: true,
		reviewStatus: row.reviewStatus,
		stepCount: listLength(row.steps),
		triggerCount: listLength(row.triggers),
		installCount: row.installCount ?? 0,
		version: row.version ?? 1,
		updatedAt: row.updatedAt
	}));
});
var installSharedFlow_createServerFn_handler = createServerRpc({
	id: "794bbc1a4e94185598823d0e533a94a8f49e0bb203922c14e86f0c42fd24109d",
	name: "installSharedFlow",
	filename: "src/server/flows.ts"
}, (opts) => installSharedFlow.__executeServer(opts));
var installSharedFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(installSharedFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to install this flow");
	await FlowInstallService.install(userId, data.id, { type: "user" });
	return { installed: true };
});
var uninstallSharedFlow_createServerFn_handler = createServerRpc({
	id: "85f277cdb9c3892afb45f10d6b297ddb37972b3b7c7b3e2545aef7541d94ba35",
	name: "uninstallSharedFlow",
	filename: "src/server/flows.ts"
}, (opts) => uninstallSharedFlow.__executeServer(opts));
var uninstallSharedFlow = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(uninstallSharedFlow_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to uninstall this flow");
	const installs = await FlowInstallService.listForInstaller(userId);
	for (const install of installs) if (install.flowId === data.id) await FlowInstallService.revoke(install.id, userId);
	return { installed: false };
});
function normalizeObjectTarget(input) {
	return {
		kind: String(input.kind).trim().toLowerCase().slice(0, 40),
		id: String(input.id).trim(),
		workspaceId: input.workspaceId ? String(input.workspaceId) : null
	};
}
/** Installed flows with their effective on/off state for one object. */
var getObjectFlows_createServerFn_handler = createServerRpc({
	id: "ab124ead4226e9a1ec7ad819f5dd7b2c16220b9255fede32e9e312304aab1548",
	name: "getObjectFlows",
	filename: "src/server/flows.ts"
}, (opts) => getObjectFlows.__executeServer(opts));
var getObjectFlows = createServerFn({ method: "GET" }).validator(normalizeObjectTarget).handler(getObjectFlows_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId || !data.kind || !data.id) return [];
	const installs = await FlowInstallService.listForInstaller(userId);
	const flowIds = [...new Set(installs.map((install) => install.flowId))];
	if (flowIds.length === 0) return [];
	const rows = await db.select({
		id: workflows.id,
		name: workflows.name,
		kind: workflows.flowKind
	}).from(workflows).where(inArray(workflows.id, flowIds)).orderBy(desc(workflows.updatedAt));
	const bindings = await FlowBindingService.listForUser(userId);
	const target = {
		workspaceId: data.workspaceId,
		entityKind: data.kind,
		entityId: data.id
	};
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		kind: row.kind ?? "automation",
		enabled: resolveFlowBinding(bindings, row.id, target).enabled
	}));
});
var setObjectFlowEnabled_createServerFn_handler = createServerRpc({
	id: "3ba9c26da8355190d3741ff230a5248426b11a9e8ad40dc9c75f2b0af9998e22",
	name: "setObjectFlowEnabled",
	filename: "src/server/flows.ts"
}, (opts) => setObjectFlowEnabled.__executeServer(opts));
var setObjectFlowEnabled = createServerFn({ method: "POST" }).validator((input) => ({
	...normalizeObjectTarget(input),
	flowId: String(input.flowId).trim(),
	enabled: input.enabled === true
})).handler(setObjectFlowEnabled_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to change flows");
	if (!data.kind || !data.id || !data.flowId) throw new Error("Missing item");
	if (!(await FlowInstallService.listForInstaller(userId)).some((install) => install.flowId === data.flowId)) throw new Error("Install this flow first");
	await FlowBindingService.upsert({
		userId,
		flowId: data.flowId,
		scopeType: "object",
		scopeKey: objectScopeKey(data.kind, data.id),
		enabled: data.enabled
	});
	return { enabled: data.enabled };
});
export { createFlow_createServerFn_handler, deleteFlow_createServerFn_handler, getFlowActivation_createServerFn_handler, getFlow_createServerFn_handler, getObjectFlows_createServerFn_handler, getPublicFlow_createServerFn_handler, installFlow_createServerFn_handler, installSharedFlow_createServerFn_handler, listFlowRuns_createServerFn_handler, listFlows_createServerFn_handler, listInstalledFlowIds_createServerFn_handler, listSharedFlows_createServerFn_handler, runFlowNow_createServerFn_handler, setFlowPublic_createServerFn_handler, setObjectFlowEnabled_createServerFn_handler, uninstallFlow_createServerFn_handler, uninstallSharedFlow_createServerFn_handler, updateFlowActivation_createServerFn_handler, updateFlow_createServerFn_handler };
