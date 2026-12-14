import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { C as ideas, K as totpSecrets, Q as workflows, S as goals, X as vaultItems, at as eq, g as events, t as db, x as forms } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/data-transfer.ts?tss-serverfn-split
var EXPORT_VERSION = 1;
var ROW_LIMIT = 5e3;
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
async function exportAccountDataForUser(userId) {
	const [ideaRows, goalRows, eventRows, formRows, workflowRows, vaultRows, totpRows] = await Promise.all([
		db.select().from(ideas).where(eq(ideas.userId, userId)).limit(ROW_LIMIT),
		db.select().from(goals).where(eq(goals.userId, userId)).limit(ROW_LIMIT),
		db.select().from(events).where(eq(events.creatorId, userId)).limit(ROW_LIMIT),
		db.select().from(forms).where(eq(forms.userId, userId)).limit(ROW_LIMIT),
		db.select().from(workflows).where(eq(workflows.ownerId, userId)).limit(ROW_LIMIT),
		db.select().from(vaultItems).where(eq(vaultItems.userId, userId)).limit(ROW_LIMIT),
		db.select().from(totpSecrets).where(eq(totpSecrets.userId, userId)).limit(ROW_LIMIT)
	]);
	const data = {
		ideas: ideaRows,
		goals: goalRows,
		events: eventRows,
		forms: formRows,
		workflows: workflowRows,
		vaultItems: vaultRows,
		totpSecrets: totpRows
	};
	return {
		version: EXPORT_VERSION,
		exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
		counts: Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, rows.length])),
		data
	};
}
var exportAccountData_createServerFn_handler = createServerRpc({
	id: "5cc98df7102a22bbc23e3b5d6605b6d2ca1cfa0e1d273df6a4408666e79d9551",
	name: "exportAccountData",
	filename: "src/server/data-transfer.ts"
}, (opts) => exportAccountData.__executeServer(opts));
var exportAccountData = createServerFn({ method: "GET" }).handler(exportAccountData_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to export your data");
	return exportAccountDataForUser(userId);
});
var STRING_KINDS = [
	"ideas",
	"goals",
	"events",
	"forms",
	"workflows",
	"vaultItems",
	"totpSecrets"
];
function asRows(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((row) => Boolean(row) && typeof row === "object");
}
function str(value, fallback = "") {
	return typeof value === "string" ? value : fallback;
}
function nullableStr(value) {
	return typeof value === "string" && value.length > 0 ? value : null;
}
function bool(value) {
	return value === true || value === 1;
}
function stampDates(row) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	return {
		createdAt: str(row.createdAt, now) || now,
		updatedAt: str(row.updatedAt, now) || now
	};
}
var importAccountData_createServerFn_handler = createServerRpc({
	id: "b2b3867e467cd07fc57485702a7de1eea52baed02066134c6dc1581c040619fa",
	name: "importAccountData",
	filename: "src/server/data-transfer.ts"
}, (opts) => importAccountData.__executeServer(opts));
var importAccountData = createServerFn({ method: "POST" }).validator((input) => ({ payload: input.payload })).handler(importAccountData_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to import data");
	const payload = data.payload;
	if (!payload || typeof payload !== "object") throw new Error("That file is not valid JSON");
	if (Number(payload.version) > EXPORT_VERSION) throw new Error("This export was made by a newer Kylrix version");
	const source = payload.data;
	if (!source || typeof source !== "object") throw new Error("This file has no data section");
	const summary = {};
	const findById = async (kindName, id) => {
		if (!id) return [];
		if (kindName === "ideas") return db.select({ id: ideas.id }).from(ideas).where(eq(ideas.id, id)).limit(1);
		if (kindName === "goals") return db.select({ id: goals.id }).from(goals).where(eq(goals.id, id)).limit(1);
		if (kindName === "events") return db.select({ id: events.id }).from(events).where(eq(events.id, id)).limit(1);
		if (kindName === "forms") return db.select({ id: forms.id }).from(forms).where(eq(forms.id, id)).limit(1);
		if (kindName === "workflows") return db.select({ id: workflows.id }).from(workflows).where(eq(workflows.id, id)).limit(1);
		if (kindName === "vaultItems") return db.select({ id: vaultItems.id }).from(vaultItems).where(eq(vaultItems.id, id)).limit(1);
		return db.select({ id: totpSecrets.id }).from(totpSecrets).where(eq(totpSecrets.id, id)).limit(1);
	};
	const nextId = async (kindName, original) => {
		if (!original) return crypto.randomUUID();
		return (await findById(kindName, original)).length > 0 ? crypto.randomUUID() : original;
	};
	for (const kind of STRING_KINDS) {
		const rows = asRows(source[kind]);
		let imported = 0;
		let skipped = 0;
		for (const row of rows) try {
			const dates = stampDates(row);
			if (kind === "ideas") {
				const id = await nextId("ideas", str(row.id));
				if (!id) {
					skipped += 1;
					continue;
				}
				await db.insert(ideas).values({
					id,
					userId,
					title: str(row.title),
					content: str(row.content),
					summary: nullableStr(row.summary),
					isLocked: bool(row.isLocked),
					isPublished: bool(row.isPublished),
					isPublic: bool(row.isPublic),
					isPinned: bool(row.isPinned),
					isTrashed: bool(row.isTrashed),
					isWorkspace: false,
					workspaceId: null,
					category: nullableStr(row.category),
					tags: nullableStr(row.tags),
					format: nullableStr(row.format),
					metadata: nullableStr(row.metadata),
					isEncrypted: bool(row.isEncrypted),
					createdAt: dates.createdAt,
					updatedAt: dates.updatedAt
				});
			} else if (kind === "goals") {
				const id = await nextId("goals", str(row.id));
				await db.insert(goals).values({
					id,
					userId,
					title: str(row.title),
					description: str(row.description),
					status: str(row.status, "todo"),
					priority: nullableStr(row.priority) ?? "medium",
					dueDate: nullableStr(row.dueDate),
					completedAt: nullableStr(row.completedAt),
					isWorkspace: false,
					workspaceId: null,
					projectId: null,
					tags: nullableStr(row.tags),
					metadata: nullableStr(row.metadata),
					isTrashed: bool(row.isTrashed),
					createdAt: dates.createdAt,
					updatedAt: dates.updatedAt
				});
			} else if (kind === "events") {
				const id = await nextId("events", str(row.id));
				await db.insert(events).values({
					id,
					creatorId: userId,
					title: str(row.title),
					description: nullableStr(row.description),
					startTime: str(row.startTime, dates.createdAt),
					endTime: nullableStr(row.endTime) ?? str(row.startTime, dates.createdAt),
					location: nullableStr(row.location),
					isAllDay: bool(row.isAllDay),
					isPublic: bool(row.isPublic),
					isWorkspace: false,
					workspaceId: null,
					metadata: nullableStr(row.metadata),
					status: nullableStr(row.status),
					meetingUrl: nullableStr(row.meetingUrl),
					visibility: nullableStr(row.visibility),
					recurrenceRule: nullableStr(row.recurrenceRule),
					calendarId: nullableStr(row.calendarId),
					isDeleted: false,
					isTrash: false,
					createdAt: dates.createdAt,
					updatedAt: dates.updatedAt
				});
			} else if (kind === "forms") {
				const id = await nextId("forms", str(row.id));
				await db.insert(forms).values({
					id,
					userId,
					title: str(row.title, "Untitled form"),
					description: str(row.description) || "",
					schemaJson: nullableStr(row.schemaJson),
					fields: nullableStr(row.fields),
					isPublic: bool(row.isPublic),
					isPublished: bool(row.isPublished),
					isClosed: bool(row.isClosed),
					isWorkspace: false,
					workspaceId: null,
					status: nullableStr(row.status),
					metadata: nullableStr(row.metadata),
					isTrash: bool(row.isTrash),
					createdAt: dates.createdAt,
					updatedAt: dates.updatedAt
				});
			} else if (kind === "workflows") {
				const id = await nextId("workflows", str(row.id));
				await db.insert(workflows).values({
					id,
					workflowId: crypto.randomUUID(),
					name: str(row.name, "Untitled flow"),
					description: str(row.description) || "",
					niche: str(row.niche, "general"),
					steps: str(row.steps, "[]") || "[]",
					triggers: nullableStr(row.triggers) ?? "[]",
					metadata: nullableStr(row.metadata),
					flowKind: nullableStr(row.flowKind) ?? "automation",
					reviewStatus: nullableStr(row.reviewStatus) ?? "approved",
					isPublic: false,
					ownerId: userId,
					installCount: 0,
					version: 1,
					createdAt: dates.createdAt,
					updatedAt: dates.updatedAt
				});
			} else if (kind === "vaultItems") {
				const id = await nextId("vaultItems", str(row.id));
				await db.insert(vaultItems).values({
					id,
					userId,
					title: str(row.title, "Untitled"),
					type: str(row.type, "password"),
					encryptedData: nullableStr(row.encryptedData),
					iv: nullableStr(row.iv),
					metadata: nullableStr(row.metadata),
					username: nullableStr(row.username),
					password: nullableStr(row.password),
					url: nullableStr(row.url),
					notes: nullableStr(row.notes),
					customFields: nullableStr(row.customFields),
					cardNumber: nullableStr(row.cardNumber),
					cardholderName: nullableStr(row.cardholderName),
					cardExpiry: nullableStr(row.cardExpiry),
					cardCVV: nullableStr(row.cardCVV),
					cardPIN: nullableStr(row.cardPIN),
					isTrashed: bool(row.isTrashed),
					isWorkspace: false,
					workspaceId: null,
					storageVersion: Number(row.storageVersion) >= 2 ? 2 : 1,
					createdAt: dates.createdAt,
					updatedAt: dates.updatedAt
				});
			} else {
				const encrypted = nullableStr(row.encryptedSecret);
				if (!encrypted) {
					skipped += 1;
					continue;
				}
				const id = await nextId("totpSecrets", str(row.id));
				await db.insert(totpSecrets).values({
					id,
					userId,
					account: str(row.account, "Authenticator"),
					encryptedSecret: encrypted,
					metadata: nullableStr(row.metadata),
					createdAt: dates.createdAt
				});
			}
			imported += 1;
		} catch {
			skipped += 1;
		}
		summary[kind] = {
			imported,
			skipped
		};
	}
	return summary;
});
export { exportAccountData_createServerFn_handler, importAccountData_createServerFn_handler };
