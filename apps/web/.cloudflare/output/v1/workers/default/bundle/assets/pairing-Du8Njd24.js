import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { Z as verification, at as eq, lt as inArray, t as db } from "./client-BTpqLAng.js";
import { Dn as normalizeScopes, o as apiBillingStatus } from "./api-v1-zb3c3I23.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/pairing.ts?tss-serverfn-split
var USER_IDENTIFIER_PREFIX = "pairing:user:";
var DEVICE_IDENTIFIER_PREFIX = "pairing:device:";
var BLOCKED_SCOPES = /* @__PURE__ */ new Set([
	"pats:read",
	"pats:write",
	"agents:provision",
	"billing:write"
]);
var storeKey = "__kylrix_tanstack_pairing_store__";
var globalStore = globalThis;
var store = globalStore[storeKey] ?? (globalStore[storeKey] = {
	byUserCode: /* @__PURE__ */ new Map(),
	byDeviceCode: /* @__PURE__ */ new Map()
});
function normalizeUserCode(input) {
	const clean = input.trim().toUpperCase().replace(/\s+/g, "");
	if (/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(clean)) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
	return clean;
}
function sanitizeScopes(raw) {
	return normalizeScopes(raw).filter((scope) => !BLOCKED_SCOPES.has(scope));
}
function userIdentifier(userCode) {
	return `${USER_IDENTIFIER_PREFIX}${normalizeUserCode(userCode)}`;
}
function deviceIdentifier(deviceCode) {
	return `${DEVICE_IDENTIFIER_PREFIX}${deviceCode.trim()}`;
}
async function readRecord(identifier) {
	try {
		const row = (await db.select({
			value: verification.value,
			expiresAt: verification.expiresAt
		}).from(verification).where(eq(verification.identifier, identifier)).limit(1)).at(0);
		if (!row) return null;
		if (row.expiresAt.getTime() <= Date.now()) {
			await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => void 0);
			return null;
		}
		const parsed = JSON.parse(row.value);
		return parsed && typeof parsed === "object" ? parsed : null;
	} catch {
		return null;
	}
}
async function persistRecord(record) {
	store.byUserCode.set(normalizeUserCode(record.userCode), record);
	store.byDeviceCode.set(record.deviceCode, record);
	const identifiers = [userIdentifier(record.userCode), deviceIdentifier(record.deviceCode)];
	const value = JSON.stringify(record);
	const expiresAt = new Date(record.expiresAt);
	const now = /* @__PURE__ */ new Date();
	try {
		await db.delete(verification).where(inArray(verification.identifier, identifiers));
		await db.insert(verification).values(identifiers.map((identifier, index) => ({
			id: `${record.id}_${index}`,
			identifier,
			value,
			expiresAt,
			createdAt: now,
			updatedAt: now
		})));
	} catch {}
}
function findRecord(userCode) {
	const normalized = normalizeUserCode(userCode);
	return store.byUserCode.get(normalized) ?? null;
}
function isExpired(record) {
	return new Date(record.expiresAt).getTime() < Date.now();
}
async function lookupPairingByUserCode(userCode) {
	const normalized = normalizeUserCode(userCode);
	const record = await readRecord(userIdentifier(normalized)) ?? findRecord(normalized);
	if (!record) return null;
	if (isExpired(record)) {
		record.status = "expired";
		await persistRecord(record);
		return null;
	}
	return {
		id: record.id,
		clientName: record.clientName,
		clientType: record.clientType,
		requestedScopes: record.requestedScopes,
		status: record.status,
		expiresAt: record.expiresAt,
		pairingMetadata: record.pairingMetadata
	};
}
async function decidePairing(params) {
	const normalized = normalizeUserCode(params.userCode);
	const record = await readRecord(userIdentifier(normalized)) ?? findRecord(normalized);
	if (!record) return {
		ok: false,
		error: "Pairing session not found or expired."
	};
	if (record.status !== "pending") return {
		ok: false,
		error: `Pairing session has already been ${record.status}.`
	};
	if (isExpired(record)) {
		record.status = "expired";
		await persistRecord(record);
		return {
			ok: false,
			error: "Pairing session has expired."
		};
	}
	if (params.action === "deny") {
		record.status = "denied";
		record.decidedAt = (/* @__PURE__ */ new Date()).toISOString();
		await persistRecord(record);
		return { ok: true };
	}
	if (record.clientType === "self_hosted_sync") {
		if (!(await apiBillingStatus(params.userId)).active) return {
			ok: false,
			error: "Cloud Sync requires a paid cloud plan. Upgrade the destination cloud account to Pro, or to Teams/Org if this self-hosted instance belongs to an organization, then approve again."
		};
	}
	const requested = sanitizeScopes(record.requestedScopes);
	const granted = sanitizeScopes(params.grantedScopes);
	if ((granted.length > 0 ? granted.filter((scope) => requested.includes(scope)) : requested).length === 0) return {
		ok: false,
		error: "No acceptable scopes were requested for this pairing session."
	};
	record.status = "approved";
	record.userId = params.userId;
	record.decidedAt = (/* @__PURE__ */ new Date()).toISOString();
	await persistRecord(record);
	return { ok: true };
}
var verifyPairing_createServerFn_handler = createServerRpc({
	id: "ab7b53b8d41a812cc27d8c3f39bd4fdf9d0547c600f66e591786eda3d70fc96d",
	name: "verifyPairing",
	filename: "src/server/pairing.ts"
}, (opts) => verifyPairing.__executeServer(opts));
var verifyPairing = createServerFn({ method: "GET" }).validator((input) => ({ code: String(input.code) })).handler(verifyPairing_createServerFn_handler, async ({ data }) => {
	return lookupPairingByUserCode(data.code);
});
var approvePairing_createServerFn_handler = createServerRpc({
	id: "3fd8049ca17b0717965f66cab820f5e48f4a81e4dcb7176e49b7b3d5dd4b2cc8",
	name: "approvePairing",
	filename: "src/server/pairing.ts"
}, (opts) => approvePairing.__executeServer(opts));
var approvePairing = createServerFn({ method: "POST" }).validator((input) => ({
	code: String(input.code),
	action: input.action === "deny" ? "deny" : "approve",
	grantedScopes: Array.isArray(input.grantedScopes) ? input.grantedScopes : void 0
})).handler(approvePairing_createServerFn_handler, async ({ data }) => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() }).catch(() => null);
	if (!session) throw new Error("Sign in on this browser to authorize this client.");
	const result = await decidePairing({
		userCode: data.code,
		userId: session.user.id,
		action: data.action,
		grantedScopes: data.grantedScopes
	});
	if (!result.ok) throw new Error(result.error ?? "Pairing failed");
	return {
		ok: true,
		action: data.action
	};
});
export { approvePairing_createServerFn_handler, verifyPairing_createServerFn_handler };
