import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { C as ideas, Q as workflows, S as goals, at as eq, ft as like, g as events, it as and, rt as desc, t as db, vt as or, x as forms } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/search.ts?tss-serverfn-split
var PER_KIND_LIMIT = 10;
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
function snippetOf(text, query) {
	if (!text) return "";
	const normalized = text.replace(/\s+/g, " ").trim();
	if (!normalized) return "";
	const at = normalized.toLowerCase().indexOf(query.toLowerCase());
	if (at <= 0) return normalized.slice(0, 120);
	return `…${normalized.slice(Math.max(0, at - 40), at + 80)}`;
}
var searchAll_createServerFn_handler = createServerRpc({
	id: "527ad468ef1601c90bc6b7861f013a9acdefd3d3ff5e0d24ee003d0db125cf2f",
	name: "searchAll",
	filename: "src/server/search.ts"
}, (opts) => searchAll.__executeServer(opts));
var searchAll = createServerFn({ method: "GET" }).validator((input) => ({ query: String(input.query ?? "").trim().slice(0, 80) })).handler(searchAll_createServerFn_handler, async ({ data }) => {
	if (data.query.length < 2) return [];
	const userId = await currentUserId();
	if (!userId) return [];
	const pattern = `%${data.query}%`;
	const hits = [];
	const ideaRows = await db.select({
		id: ideas.id,
		title: ideas.title,
		content: ideas.content,
		isEncrypted: ideas.isEncrypted,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false), or(like(ideas.title, pattern), like(ideas.content, pattern)))).orderBy(desc(ideas.updatedAt)).limit(PER_KIND_LIMIT);
	for (const row of ideaRows) hits.push({
		kind: "idea",
		id: row.id,
		title: row.isEncrypted ? "Encrypted idea" : row.title || "Untitled idea",
		snippet: row.isEncrypted ? "Unlock in a Kylrix app to read this idea." : snippetOf(row.content, data.query),
		updatedAt: row.updatedAt
	});
	const goalRows = await db.select({
		id: goals.id,
		title: goals.title,
		description: goals.description,
		status: goals.status,
		updatedAt: goals.updatedAt
	}).from(goals).where(and(eq(goals.userId, userId), eq(goals.isTrashed, false), or(like(goals.title, pattern), like(goals.description, pattern)))).orderBy(desc(goals.updatedAt)).limit(PER_KIND_LIMIT);
	for (const row of goalRows) hits.push({
		kind: "goal",
		id: row.id,
		title: row.title || "Untitled goal",
		snippet: row.status ? `Status: ${row.status.replace("_", " ")}` : snippetOf(row.description, data.query),
		updatedAt: row.updatedAt
	});
	const eventRows = await db.select({
		id: events.id,
		title: events.title,
		description: events.description,
		startTime: events.startTime,
		updatedAt: events.updatedAt
	}).from(events).where(and(eq(events.creatorId, userId), eq(events.isDeleted, false), eq(events.isTrash, false), or(like(events.title, pattern), like(events.description, pattern)))).orderBy(desc(events.startTime)).limit(PER_KIND_LIMIT);
	for (const row of eventRows) hits.push({
		kind: "event",
		id: row.id,
		title: row.title || "Untitled event",
		snippet: snippetOf(row.description, data.query) || `Starts ${row.startTime}`,
		updatedAt: row.updatedAt
	});
	const formRows = await db.select({
		id: forms.id,
		title: forms.title,
		description: forms.description,
		updatedAt: forms.updatedAt
	}).from(forms).where(and(eq(forms.userId, userId), eq(forms.isTrash, false), or(like(forms.title, pattern), like(forms.description, pattern)))).orderBy(desc(forms.updatedAt)).limit(PER_KIND_LIMIT);
	for (const row of formRows) hits.push({
		kind: "form",
		id: row.id,
		title: row.title || "Untitled form",
		snippet: snippetOf(row.description, data.query),
		updatedAt: row.updatedAt
	});
	const flowRows = await db.select({
		id: workflows.id,
		name: workflows.name,
		description: workflows.description,
		updatedAt: workflows.updatedAt,
		createdAt: workflows.createdAt
	}).from(workflows).where(and(eq(workflows.ownerId, userId), or(like(workflows.name, pattern), like(workflows.description, pattern)))).orderBy(desc(workflows.updatedAt)).limit(PER_KIND_LIMIT);
	for (const row of flowRows) hits.push({
		kind: "flow",
		id: row.id,
		title: row.name || "Untitled flow",
		snippet: snippetOf(row.description, data.query),
		updatedAt: row.updatedAt ?? row.createdAt ?? ""
	});
	return hits.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 40);
});
export { searchAll_createServerFn_handler };
