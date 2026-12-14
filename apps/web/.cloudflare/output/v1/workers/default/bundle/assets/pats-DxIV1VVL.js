import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { at as eq, et as workspaceObjects, it as and, rt as desc, s as apikey, t as db } from "./client-BTpqLAng.js";
import { i as PAT_SCOPES, n as auth } from "./auth-Yf8khZfg.js";
import { i as validateAetEnvelope } from "./zero-knowledge-DTmwbPFQ.js";
// src/server/pats.ts?tss-serverfn-split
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
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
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
function toView(row) {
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
	return (await db.select().from(apikey).where(eq(apikey.userId, userId)).orderBy(desc(apikey.createdAt)).limit(100)).map((row) => toView(row));
}
var listTokens_createServerFn_handler = createServerRpc({
	id: "099b1e8200f50a344284e6a15ed3fe60a9a4d81062503117b71aeccd80e54dcb",
	name: "listTokens",
	filename: "src/server/pats.ts"
}, (opts) => listTokens.__executeServer(opts));
var listTokens = createServerFn({ method: "GET" }).handler(listTokens_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return listTokensForUser(userId);
});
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
var createToken_createServerFn_handler = createServerRpc({
	id: "0c0e5bc7f9854105d89628a8de4d0e14572ab355b7561c1f0517c157a9804788",
	name: "createToken",
	filename: "src/server/pats.ts"
}, (opts) => createToken.__executeServer(opts));
var createToken = createServerFn({ method: "POST" }).validator((input) => ({
	name: String(input.name ?? "").trim().slice(0, 128),
	scopes: normalizeScopes(input.scopes),
	expiresInDays: Number(input.expiresInDays) || 0
})).handler(createToken_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create a token");
	return createTokenForUser(userId, data);
});
async function revokeTokenForUser(userId, id) {
	await db.update(apikey).set({
		enabled: false,
		updatedAt: /* @__PURE__ */ new Date()
	}).where(and(eq(apikey.id, id), eq(apikey.userId, userId)));
	return { ok: true };
}
var revokeToken_createServerFn_handler = createServerRpc({
	id: "4978fb81296c8db465bbf7e156368cc8b158907e56d3817fc25aa520812d0809",
	name: "revokeToken",
	filename: "src/server/pats.ts"
}, (opts) => revokeToken.__executeServer(opts));
var revokeToken = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(revokeToken_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to revoke tokens");
	return revokeTokenForUser(userId, data.id);
});
export { createToken_createServerFn_handler, listTokens_createServerFn_handler, revokeToken_createServerFn_handler };
