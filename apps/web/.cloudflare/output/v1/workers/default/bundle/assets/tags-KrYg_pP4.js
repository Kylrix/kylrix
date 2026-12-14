import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { C as ideas, S as goals, at as eq, it as and, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/tags.ts?tss-serverfn-split
var LIST_LIMIT = 2e3;
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
function parseTags(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (Array.isArray(parsed)) return parsed.filter((value) => typeof value === "string").map((value) => value.trim()).filter(Boolean);
	} catch {}
	return raw.split(",").map((value) => value.trim()).filter(Boolean);
}
var listTags_createServerFn_handler = createServerRpc({
	id: "c2c80cba69e6415811d1f903542d9b6b733d6e34e23c5338f76cb79b74fc64f4",
	name: "listTags",
	filename: "src/server/tags.ts"
}, (opts) => listTags.__executeServer(opts));
var listTags = createServerFn({ method: "GET" }).handler(listTags_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const [ideaRows, goalRows] = await Promise.all([db.select({ tags: ideas.tags }).from(ideas).where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false))).limit(LIST_LIMIT), db.select({ tags: goals.tags }).from(goals).where(and(eq(goals.userId, userId), eq(goals.isTrashed, false))).limit(LIST_LIMIT)]);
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
});
export { listTags_createServerFn_handler };
