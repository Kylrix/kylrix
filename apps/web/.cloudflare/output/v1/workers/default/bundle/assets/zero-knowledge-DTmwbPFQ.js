// src/server/zero-knowledge.ts
var ZeroKnowledgeError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.name = "ZeroKnowledgeError";
		this.code = code;
	}
};
var AET_BEARER_REGEX = /^kyl_aet_([0-9a-f]{8})_([A-Za-z0-9_-]{32})$/;
/** Returns the bearer part of an AET, or the input unchanged if it is not an AET. */
function toBearerCredential(value) {
	const trimmed = value.trim();
	if (trimmed.startsWith("kyl_aet_") && trimmed.includes(".")) return trimmed.slice(0, trimmed.indexOf("."));
	return trimmed;
}
function decodedLength(value) {
	try {
		const normalized = value.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
		return atob(normalized).length;
	} catch {
		return null;
	}
}
var AET_MAX_ENVELOPE_CHARS = 196608;
var AET_RESOURCE_KEY_RE = /^(credential|totp|note):[A-Za-z0-9_-]{1,64}$/;
function isRecord(value) {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
/** Validates an AetEnvelope. Throws ZeroKnowledgeError('invalid_envelope') on any malformed field. */
function validateAetEnvelope(envelope) {
	const fail = () => {
		throw new ZeroKnowledgeError("invalid_envelope", "Invalid agent key envelope");
	};
	if (!isRecord(envelope)) return fail();
	const env = envelope;
	if (env.v !== 1 || env.alg !== "AES-256-GCM" || env.kdf !== "HKDF-SHA256") return fail();
	if (typeof env.salt !== "string" || decodedLength(env.salt) !== 16) return fail();
	const resources = env.resources;
	if (!isRecord(resources) || typeof resources.credential !== "boolean" || typeof resources.totp !== "boolean" || typeof resources.note !== "boolean") return fail();
	if (typeof env.createdAt !== "string" || !env.createdAt) return fail();
	const deks = env.deks;
	if (!isRecord(deks)) return fail();
	const entries = Object.entries(deks);
	if (entries.length > 500) return fail();
	for (const [key, entry] of entries) {
		if (!AET_RESOURCE_KEY_RE.test(key) || !isRecord(entry)) return fail();
		if (entry.algorithm !== "AES-256-GCM") return fail();
		if (typeof entry.iv !== "string" || decodedLength(entry.iv) !== 12) return fail();
		if (typeof entry.wrappedDek !== "string" || decodedLength(entry.wrappedDek) !== 48) return fail();
	}
	return envelope;
}
export { validateAetEnvelope as i, AET_MAX_ENVELOPE_CHARS as n, toBearerCredential as r, AET_BEARER_REGEX as t };
