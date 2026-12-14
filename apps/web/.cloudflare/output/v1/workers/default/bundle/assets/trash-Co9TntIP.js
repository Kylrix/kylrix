import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { C as ideas, S as goals, X as vaultItems, at as eq, g as events, it as and, rt as desc, t as db, vt as or, x as forms } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/trash.ts?tss-serverfn-split
var TRASH_KINDS = [
	"idea",
	"goal",
	"event",
	"form",
	"vault"
];
function isTrashKind(value) {
	return typeof value === "string" && TRASH_KINDS.includes(value);
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
async function listTrashForUser(userId, limit = 200) {
	const perKind = Math.min(200, Math.max(1, limit));
	const items = [];
	const ideaRows = await db.select({
		id: ideas.id,
		title: ideas.title,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, true))).orderBy(desc(ideas.updatedAt)).limit(perKind);
	for (const row of ideaRows) items.push({
		kind: "idea",
		id: row.id,
		title: row.title || "Untitled idea",
		deletedAt: row.updatedAt
	});
	const goalRows = await db.select({
		id: goals.id,
		title: goals.title,
		updatedAt: goals.updatedAt
	}).from(goals).where(and(eq(goals.userId, userId), eq(goals.isTrashed, true))).orderBy(desc(goals.updatedAt)).limit(perKind);
	for (const row of goalRows) items.push({
		kind: "goal",
		id: row.id,
		title: row.title || "Untitled goal",
		deletedAt: row.updatedAt
	});
	const eventRows = await db.select({
		id: events.id,
		title: events.title,
		updatedAt: events.updatedAt
	}).from(events).where(and(eq(events.creatorId, userId), or(eq(events.isTrash, true), eq(events.isDeleted, true)))).orderBy(desc(events.updatedAt)).limit(perKind);
	for (const row of eventRows) items.push({
		kind: "event",
		id: row.id,
		title: row.title || "Untitled event",
		deletedAt: row.updatedAt
	});
	const formRows = await db.select({
		id: forms.id,
		title: forms.title,
		updatedAt: forms.updatedAt
	}).from(forms).where(and(eq(forms.userId, userId), eq(forms.isTrash, true))).orderBy(desc(forms.updatedAt)).limit(perKind);
	for (const row of formRows) items.push({
		kind: "form",
		id: row.id,
		title: row.title || "Untitled form",
		deletedAt: row.updatedAt
	});
	const vaultRows = await db.select({
		id: vaultItems.id,
		title: vaultItems.title,
		type: vaultItems.type,
		updatedAt: vaultItems.updatedAt
	}).from(vaultItems).where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, true))).orderBy(desc(vaultItems.updatedAt)).limit(perKind);
	for (const row of vaultRows) items.push({
		kind: "vault",
		id: row.id,
		title: `Encrypted ${row.type || "item"}`,
		deletedAt: row.updatedAt
	});
	return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)).slice(0, perKind);
}
var listTrash_createServerFn_handler = createServerRpc({
	id: "2dc712a7bf07af44c65c4d9460c13ab8a7fabdc94e583c526c236abfdee8ca37",
	name: "listTrash",
	filename: "src/server/trash.ts"
}, (opts) => listTrash.__executeServer(opts));
var listTrash = createServerFn({ method: "GET" }).handler(listTrash_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	return listTrashForUser(userId);
});
async function restoreTrashItemForUser(userId, kind, id) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	switch (kind) {
		case "idea":
			await db.update(ideas).set({
				isTrashed: false,
				updatedAt: now
			}).where(and(eq(ideas.id, id), eq(ideas.userId, userId)));
			break;
		case "goal":
			await db.update(goals).set({
				isTrashed: false,
				updatedAt: now
			}).where(and(eq(goals.id, id), eq(goals.userId, userId)));
			break;
		case "event":
			await db.update(events).set({
				isTrash: false,
				isDeleted: false,
				updatedAt: now
			}).where(and(eq(events.id, id), eq(events.creatorId, userId)));
			break;
		case "form":
			await db.update(forms).set({
				isTrash: false,
				updatedAt: now
			}).where(and(eq(forms.id, id), eq(forms.userId, userId)));
			break;
		case "vault": await db.update(vaultItems).set({
			isTrashed: false,
			updatedAt: now
		}).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)));
	}
	return {
		kind,
		id,
		restored: true
	};
}
var restoreTrashItem_createServerFn_handler = createServerRpc({
	id: "05e2c9079ea4cbfd341b1344e913a4bf482483c3093eeb09821c6ad797ee85e8",
	name: "restoreTrashItem",
	filename: "src/server/trash.ts"
}, (opts) => restoreTrashItem.__executeServer(opts));
var restoreTrashItem = createServerFn({ method: "POST" }).validator((input) => {
	if (!isTrashKind(input.kind)) throw new Error("Unknown trash item kind");
	return {
		kind: input.kind,
		id: String(input.id)
	};
}).handler(restoreTrashItem_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to restore items");
	return restoreTrashItemForUser(userId, data.kind, data.id);
});
async function purgeTrashItemForUser(userId, kind, id) {
	switch (kind) {
		case "idea":
			await db.delete(ideas).where(and(eq(ideas.id, id), eq(ideas.userId, userId)));
			break;
		case "goal":
			await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, userId)));
			break;
		case "event":
			await db.delete(events).where(and(eq(events.id, id), eq(events.creatorId, userId)));
			break;
		case "form":
			await db.delete(forms).where(and(eq(forms.id, id), eq(forms.userId, userId)));
			break;
		case "vault": await db.delete(vaultItems).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)));
	}
	return {
		kind,
		id,
		purged: true
	};
}
var purgeTrashItem_createServerFn_handler = createServerRpc({
	id: "0320c52473bd3223f42307e044fd871d8b18eb8dc01e4b5494d557e66423adaa",
	name: "purgeTrashItem",
	filename: "src/server/trash.ts"
}, (opts) => purgeTrashItem.__executeServer(opts));
var purgeTrashItem = createServerFn({ method: "POST" }).validator((input) => {
	if (!isTrashKind(input.kind)) throw new Error("Unknown trash item kind");
	return {
		kind: input.kind,
		id: String(input.id)
	};
}).handler(purgeTrashItem_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete items");
	return purgeTrashItemForUser(userId, data.kind, data.id);
});
export { listTrash_createServerFn_handler, purgeTrashItem_createServerFn_handler, restoreTrashItem_createServerFn_handler };
