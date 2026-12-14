import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { C as ideas, at as eq, it as and, t as db, vt as or } from "./client-BTpqLAng.js";
// src/server/public.ts?tss-serverfn-split
function parseTags(raw) {
	if (!raw) return [];
	try {
		const value = JSON.parse(raw);
		return Array.isArray(value) ? value.filter((tag) => typeof tag === "string") : [];
	} catch {
		return [];
	}
}
async function readPublicIdea(id) {
	const row = (await db.select({
		id: ideas.id,
		title: ideas.title,
		content: ideas.content,
		tags: ideas.tags,
		isEncrypted: ideas.isEncrypted,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(eq(ideas.id, id), eq(ideas.isTrashed, false), or(eq(ideas.isPublished, true), eq(ideas.isPublic, true)))).limit(1)).at(0);
	if (!row || row.isEncrypted) return null;
	return {
		id: row.id,
		title: row.title || "Untitled idea",
		content: row.content,
		tags: parseTags(row.tags),
		updatedAt: row.updatedAt
	};
}
var getPublicIdea_createServerFn_handler = createServerRpc({
	id: "0fbba60abfa2661df660a0283b1af4d7c46e853d21544cf2b5037d5cd1614a75",
	name: "getPublicIdea",
	filename: "src/server/public.ts"
}, (opts) => getPublicIdea.__executeServer(opts));
var getPublicIdea = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(getPublicIdea_createServerFn_handler, async ({ data }) => readPublicIdea(data.id));
export { getPublicIdea_createServerFn_handler };
