import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { E as keychain, K as totpSecrets, X as vaultItems, at as eq, it as and, rt as desc, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/vault.ts?tss-serverfn-split
var LIST_LIMIT = 500;
function readItemType(metadata, fallback) {
	if (!metadata) return fallback;
	try {
		const parsed = JSON.parse(metadata);
		if (typeof parsed.itemType === "string" && parsed.itemType) return parsed.itemType;
		if (typeof parsed.type === "string" && parsed.type) return parsed.type;
		return fallback;
	} catch {
		return fallback;
	}
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var getTotpSecrets_createServerFn_handler = createServerRpc({
	id: "44e8d5ba3647e27292823ebe3d1886e519f617f014196cfd27d2c8a947cdceac",
	name: "getTotpSecrets",
	filename: "src/server/vault.ts"
}, (opts) => getTotpSecrets.__executeServer(opts));
var getTotpSecrets = createServerFn({ method: "GET" }).handler(getTotpSecrets_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return (await db.select().from(totpSecrets).where(eq(totpSecrets.userId, userId)).orderBy(desc(totpSecrets.createdAt)).limit(LIST_LIMIT)).map((row) => {
		const meta = parseMetadata(row.metadata);
		const digits = Number(meta.digits);
		const period = Number(meta.period);
		return {
			id: row.id,
			createdAt: row.createdAt,
			encryptedSecret: row.encryptedSecret,
			accountName: metadataString(meta, "accountName"),
			issuer: metadataString(meta, "issuer"),
			url: metadataString(meta, "url"),
			dek: metadataString(meta, "dek"),
			algorithm: typeof meta.algorithm === "string" && meta.algorithm ? meta.algorithm : "SHA1",
			digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
			period: Number.isFinite(period) && period > 0 ? period : 30,
			isPublic: meta.isPublic === true || meta.isGuest === true
		};
	});
});
function parseMetadata(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
	} catch {
		return {};
	}
	return {};
}
function metadataString(meta, key) {
	const value = meta[key];
	return typeof value === "string" && value.trim() ? value : null;
}
var getVaultKeychain_createServerFn_handler = createServerRpc({
	id: "1b4cc191b12872164eea8b9352004e4493696dd0dcf67403d0f36de6a13abff2",
	name: "getVaultKeychain",
	filename: "src/server/vault.ts"
}, (opts) => getVaultKeychain.__executeServer(opts));
var getVaultKeychain = createServerFn({ method: "GET" }).handler(getVaultKeychain_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return (await db.select().from(keychain).where(eq(keychain.userId, userId)).limit(20)).map((row) => {
		const meta = parseMetadata(row.metadata);
		const salt = row.nonce ?? (typeof meta.salt === "string" ? meta.salt : "");
		const params = meta.params ?? null;
		const paramsIsArgon = typeof params === "string" ? params.includes("Argon2id") : Boolean(params && typeof params === "object" && "algo" in params && params.algo === "Argon2id");
		const isArgon = row.type === "password" && (salt.length === 32 || salt.length === 44 || paramsIsArgon || meta.isArgon === true);
		return {
			id: row.id,
			account: row.account,
			type: row.type,
			wrappedKey: row.encryptedPayload,
			salt,
			params,
			isArgon,
			isPending: meta.isPending === true
		};
	});
});
var getVaultSecrets_createServerFn_handler = createServerRpc({
	id: "0699d3bb603423c304d2477fe849d946e4d52909bb3ac06b98c6bd2e7eaf0d65",
	name: "getVaultSecrets",
	filename: "src/server/vault.ts"
}, (opts) => getVaultSecrets.__executeServer(opts));
var getVaultSecrets = createServerFn({ method: "GET" }).handler(getVaultSecrets_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return (await db.select().from(vaultItems).where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, false))).orderBy(desc(vaultItems.updatedAt)).limit(LIST_LIMIT)).map((row) => {
		const meta = parseMetadata(row.metadata);
		return {
			id: row.id,
			type: row.type,
			itemType: readItemType(row.metadata, row.type),
			storageVersion: Number(row.storageVersion) >= 2 ? 2 : 1,
			workspaceId: row.workspaceId,
			updatedAt: row.updatedAt,
			name: row.title || metadataString(meta, "name") || "",
			username: row.username ?? metadataString(meta, "username"),
			password: row.password ?? row.encryptedData ?? metadataString(meta, "password"),
			url: row.url ?? metadataString(meta, "url"),
			notes: row.notes ?? metadataString(meta, "notes"),
			customFields: row.customFields ?? metadataString(meta, "customFields"),
			cardNumber: row.cardNumber ?? metadataString(meta, "cardNumber"),
			cardholderName: row.cardholderName ?? metadataString(meta, "cardholderName"),
			cardExpiry: row.cardExpiry ?? metadataString(meta, "cardExpiry"),
			cardCVV: row.cardCVV ?? metadataString(meta, "cardCVV"),
			cardPIN: row.cardPIN ?? metadataString(meta, "cardPIN"),
			dek: metadataString(meta, "dek"),
			isPublic: meta.isPublic === true || meta.isGuest === true
		};
	});
});
var VAULT_FIELD_KEYS = [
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
];
var createVaultSecret_createServerFn_handler = createServerRpc({
	id: "d65bf063fbee9f55121ca161c50e8bfafda7dc2fd652d197b64a1a916a7f0d9e",
	name: "createVaultSecret",
	filename: "src/server/vault.ts"
}, (opts) => createVaultSecret.__executeServer(opts));
var createVaultSecret = createServerFn({ method: "POST" }).validator((input) => {
	const fields = {};
	for (const key of VAULT_FIELD_KEYS) {
		const value = input.fields?.[key];
		if (typeof value === "string" && value.length > 0) fields[key] = value;
	}
	return {
		type: String(input.type || "login").slice(0, 40),
		title: String(input.title).trim().slice(0, 200),
		metadata: input.metadata ? String(input.metadata).slice(0, 2e4) : null,
		fields
	};
}).handler(createVaultSecret_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to save a vault item");
	if (!data.title) throw new Error("Give the item a name");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(vaultItems).values({
		id,
		userId,
		title: data.title,
		type: data.type,
		encryptedData: data.fields.password ?? null,
		iv: null,
		metadata: data.metadata,
		username: data.fields.username ?? null,
		password: data.fields.password ?? null,
		url: data.fields.url ?? null,
		notes: data.fields.notes ?? null,
		customFields: data.fields.customFields ?? null,
		cardNumber: data.fields.cardNumber ?? null,
		cardholderName: data.fields.cardholderName ?? null,
		cardExpiry: data.fields.cardExpiry ?? null,
		cardCVV: data.fields.cardCVV ?? null,
		cardPIN: data.fields.cardPIN ?? null,
		isTrashed: false,
		isWorkspace: false,
		workspaceId: null,
		storageVersion: 2,
		createdAt: now,
		updatedAt: now
	});
	return { id };
});
var updateVaultSecret_createServerFn_handler = createServerRpc({
	id: "0d3b8b6145ad2a2af1f250953f7a26408ee6d9cdf380358ff5731bf8a5b1da5f",
	name: "updateVaultSecret",
	filename: "src/server/vault.ts"
}, (opts) => updateVaultSecret.__executeServer(opts));
var updateVaultSecret = createServerFn({ method: "POST" }).validator((input) => {
	const fields = {};
	for (const key of VAULT_FIELD_KEYS) {
		const value = input.fields?.[key];
		if (value === null || typeof value === "string") fields[key] = value;
	}
	return {
		id: String(input.id),
		title: input.title ? String(input.title).trim().slice(0, 200) : null,
		fields
	};
}).handler(updateVaultSecret_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update a vault item");
	if ((await db.select({ id: vaultItems.id }).from(vaultItems).where(and(eq(vaultItems.id, data.id), eq(vaultItems.userId, userId))).limit(1)).length === 0) throw new Error("Vault item not found");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (data.title) patch.title = data.title;
	for (const key of VAULT_FIELD_KEYS) {
		const value = data.fields[key];
		if (value !== void 0) patch[key] = value;
	}
	if (data.fields.password !== void 0) patch.encryptedData = data.fields.password;
	await db.update(vaultItems).set(patch).where(eq(vaultItems.id, data.id));
	return { id: data.id };
});
var deleteVaultSecret_createServerFn_handler = createServerRpc({
	id: "88309b83d2b3bd9d9709dd50562b411941abb78c279145ebdc133fe8adc1f244",
	name: "deleteVaultSecret",
	filename: "src/server/vault.ts"
}, (opts) => deleteVaultSecret.__executeServer(opts));
var deleteVaultSecret = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteVaultSecret_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete a vault item");
	await db.update(vaultItems).set({
		isTrashed: true,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(and(eq(vaultItems.id, data.id), eq(vaultItems.userId, userId)));
	return { id: data.id };
});
function mergeShareFlags(metadata, isPublic) {
	const meta = parseMetadata(metadata);
	return JSON.stringify({
		...meta,
		isPublic,
		isGuest: isPublic
	});
}
function isSharedMetadata(metadata) {
	const meta = parseMetadata(metadata);
	return meta.isPublic === true || meta.isGuest === true;
}
var setVaultSecretPublic_createServerFn_handler = createServerRpc({
	id: "0774da81866653ced9cfa5d16c55826896948a8cf56134b952706dceed5756e8",
	name: "setVaultSecretPublic",
	filename: "src/server/vault.ts"
}, (opts) => setVaultSecretPublic.__executeServer(opts));
var setVaultSecretPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(setVaultSecretPublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share a vault item");
	const row = (await db.select({
		id: vaultItems.id,
		metadata: vaultItems.metadata
	}).from(vaultItems).where(and(eq(vaultItems.id, data.id), eq(vaultItems.userId, userId))).limit(1)).at(0);
	if (!row) throw new Error("Vault item not found");
	await db.update(vaultItems).set({
		metadata: mergeShareFlags(row.metadata, data.isPublic),
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(vaultItems.id, data.id));
	return {
		id: data.id,
		isPublic: data.isPublic
	};
});
var getPublicVaultSecret_createServerFn_handler = createServerRpc({
	id: "0a481deda4c86df2024d0554accf74c2f56ec8328748bc4c32da94282a17b555",
	name: "getPublicVaultSecret",
	filename: "src/server/vault.ts"
}, (opts) => getPublicVaultSecret.__executeServer(opts));
var getPublicVaultSecret = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicVaultSecret_createServerFn_handler, async ({ data }) => {
	const row = (await db.select().from(vaultItems).where(and(eq(vaultItems.id, data.id), eq(vaultItems.isTrashed, false))).limit(1)).at(0);
	if (!row || !isSharedMetadata(row.metadata)) return null;
	return {
		id: row.id,
		itemType: readItemType(row.metadata, row.type),
		name: row.title || "",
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
		updatedAt: row.updatedAt
	};
});
var createTotpSecret_createServerFn_handler = createServerRpc({
	id: "b82270634125f201db8434b107a180c5110e81ef2174da5b0f8fe64e8657cfce",
	name: "createTotpSecret",
	filename: "src/server/vault.ts"
}, (opts) => createTotpSecret.__executeServer(opts));
var createTotpSecret = createServerFn({ method: "POST" }).validator((input) => ({
	account: String(input.account).trim().slice(0, 200),
	encryptedSecret: String(input.encryptedSecret),
	metadata: input.metadata ? String(input.metadata).slice(0, 2e4) : null
})).handler(createTotpSecret_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to save an authenticator");
	if (!data.account) throw new Error("Give the authenticator an account name");
	if (!data.encryptedSecret) throw new Error("Missing encrypted secret");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(totpSecrets).values({
		id,
		userId,
		account: data.account,
		encryptedSecret: data.encryptedSecret,
		metadata: data.metadata,
		createdAt: now
	});
	return { id };
});
var deleteTotpSecret_createServerFn_handler = createServerRpc({
	id: "19cdb00d81d06e553c640975662a2573555c0936678f16faeb90245882859fa7",
	name: "deleteTotpSecret",
	filename: "src/server/vault.ts"
}, (opts) => deleteTotpSecret.__executeServer(opts));
var deleteTotpSecret = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteTotpSecret_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete an authenticator");
	await db.delete(totpSecrets).where(and(eq(totpSecrets.id, data.id), eq(totpSecrets.userId, userId)));
	return { id: data.id };
});
var setTotpSecretPublic_createServerFn_handler = createServerRpc({
	id: "5a9e52c8fe891b08828f7dfc2a4bdd089814067eb86968dfe09e7095ff7c9a6e",
	name: "setTotpSecretPublic",
	filename: "src/server/vault.ts"
}, (opts) => setTotpSecretPublic.__executeServer(opts));
var setTotpSecretPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(setTotpSecretPublic_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to share an authenticator");
	const row = (await db.select({
		id: totpSecrets.id,
		metadata: totpSecrets.metadata
	}).from(totpSecrets).where(and(eq(totpSecrets.id, data.id), eq(totpSecrets.userId, userId))).limit(1)).at(0);
	if (!row) throw new Error("Authenticator not found");
	await db.update(totpSecrets).set({ metadata: mergeShareFlags(row.metadata, data.isPublic) }).where(eq(totpSecrets.id, data.id));
	return {
		id: data.id,
		isPublic: data.isPublic
	};
});
var getPublicTotpSecret_createServerFn_handler = createServerRpc({
	id: "c9ce8f1773324d03cf3c110a900420ffe28e20c951e92112009f0966efe16f98",
	name: "getPublicTotpSecret",
	filename: "src/server/vault.ts"
}, (opts) => getPublicTotpSecret.__executeServer(opts));
var getPublicTotpSecret = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicTotpSecret_createServerFn_handler, async ({ data }) => {
	const row = (await db.select().from(totpSecrets).where(eq(totpSecrets.id, data.id)).limit(1)).at(0);
	if (!row || !isSharedMetadata(row.metadata)) return null;
	const meta = parseMetadata(row.metadata);
	const digits = Number(meta.digits);
	const period = Number(meta.period);
	return {
		id: row.id,
		account: row.account,
		encryptedSecret: row.encryptedSecret,
		issuer: metadataString(meta, "issuer"),
		accountName: metadataString(meta, "accountName"),
		algorithm: typeof meta.algorithm === "string" && meta.algorithm ? meta.algorithm : "SHA1",
		digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
		period: Number.isFinite(period) && period > 0 ? period : 30
	};
});
var createVaultKeychain_createServerFn_handler = createServerRpc({
	id: "25360e60dbfff27e408f88d184836a8cdb72e2f9f055b63ebab7af6e2a016f16",
	name: "createVaultKeychain",
	filename: "src/server/vault.ts"
}, (opts) => createVaultKeychain.__executeServer(opts));
var createVaultKeychain = createServerFn({ method: "POST" }).validator((input) => ({
	wrappedKey: String(input.wrappedKey),
	salt: String(input.salt),
	params: String(input.params),
	account: String(input.account ?? "masterpass").slice(0, 120)
})).handler(createVaultKeychain_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to set up your vault");
	if (!data.wrappedKey || !data.salt) throw new Error("Missing key material");
	if ((await db.select({ id: keychain.id }).from(keychain).where(and(eq(keychain.userId, userId), eq(keychain.type, "password"))).limit(1)).length > 0) throw new Error("A master password already exists for this account");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(keychain).values({
		id: `keychain_${userId}_password`,
		userId,
		account: data.account,
		type: "password",
		encryptedPayload: data.wrappedKey,
		nonce: data.salt,
		metadata: data.params,
		createdAt: now,
		updatedAt: now
	});
	return { ok: true };
});
export { createTotpSecret_createServerFn_handler, createVaultKeychain_createServerFn_handler, createVaultSecret_createServerFn_handler, deleteTotpSecret_createServerFn_handler, deleteVaultSecret_createServerFn_handler, getPublicTotpSecret_createServerFn_handler, getPublicVaultSecret_createServerFn_handler, getTotpSecrets_createServerFn_handler, getVaultKeychain_createServerFn_handler, getVaultSecrets_createServerFn_handler, setTotpSecretPublic_createServerFn_handler, setVaultSecretPublic_createServerFn_handler, updateVaultSecret_createServerFn_handler };
