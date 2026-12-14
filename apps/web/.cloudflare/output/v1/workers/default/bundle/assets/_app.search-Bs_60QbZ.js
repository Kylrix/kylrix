import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Ct as Route, Lt as readCache, Zt as Bot } from "./router-CiT7hlJn.js";
import { t as CalendarDays } from "./calendar-days-D96WWLGE.js";
import { t as FileSpreadsheet } from "./file-spreadsheet-CzbSayPI.js";
import { t as FileText } from "./file-text-DGFCb91X.js";
import { t as Search } from "./search-CydFA2sD.js";
import { t as Target } from "./target-DqvS4wyP.js";
import { t as Workflow } from "./workflow-t2SOtb9T.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { o as listLocalEvents } from "./event-store-C7-DFRe1.js";
import { o as listLocalFlows } from "./flow-store-CoCB7LCl.js";
import { o as listLocalForms } from "./form-store-Cwdiv9KQ.js";
import { o as listLocalGoals } from "./goal-store-DE-GFI9-.js";
import { o as listLocalIdeas } from "./idea-store-C9XxU26S.js";
// src/routes/_app.search.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var KIND_META = {
	idea: {
		label: "Idea",
		icon: FileText,
		to: "/idea/$id"
	},
	goal: {
		label: "Goal",
		icon: Target,
		to: "/goals/$id"
	},
	event: {
		label: "Event",
		icon: CalendarDays,
		to: "/events/$id"
	},
	form: {
		label: "Form",
		icon: FileSpreadsheet,
		to: "/forms/$id"
	},
	flow: {
		label: "Flow",
		icon: Workflow,
		to: "/flows/$id"
	},
	agent_session: {
		label: "Session",
		icon: Bot,
		to: "/agents/$id"
	}
};
function snippetOf(text, query) {
	if (!text) return "";
	const normalized = text.replace(/\s+/g, " ").trim();
	if (!normalized) return "";
	const at = normalized.toLowerCase().indexOf(query.toLowerCase());
	if (at <= 0) return normalized.slice(0, 120);
	return `…${normalized.slice(Math.max(0, at - 40), at + 80)}`;
}
function matches(query, ...fields) {
	const needle = query.toLowerCase();
	return fields.some((field) => Boolean(field && field.toLowerCase().includes(needle)));
}
function SearchPage() {
	const { signedIn, query, hits, offline } = Route.useLoaderData();
	const [localHits, setLocalHits] = (0, import_react.useState)([]);
	(0, import_react.useEffect)(() => {
		if (query.length < 2) {
			setLocalHits([]);
			return;
		}
		const state = { cancelled: false };
		(async () => {
			const [ideas, goals, events, forms, flows, cachedIdeas, cachedGoals, cachedEvents, cachedForms, cachedFlows, cachedSessions] = await Promise.all([
				listLocalIdeas(),
				listLocalGoals(),
				listLocalEvents(),
				listLocalForms(),
				listLocalFlows(),
				signedIn && !offline ? Promise.resolve([]) : readCache("ideas"),
				signedIn && !offline ? Promise.resolve([]) : readCache("goals"),
				signedIn && !offline ? Promise.resolve([]) : readCache("events"),
				signedIn && !offline ? Promise.resolve([]) : readCache("forms"),
				signedIn && !offline ? Promise.resolve([]) : readCache("flows"),
				signedIn && !offline ? Promise.resolve([]) : readCache("agent-sessions")
			]);
			if (state.cancelled) return;
			const found = [];
			for (const idea of ideas) if (matches(query, idea.title, idea.content)) found.push({
				kind: "idea",
				id: idea.id,
				title: idea.title || "Untitled idea",
				snippet: snippetOf(idea.content, query),
				updatedAt: idea.updatedAt,
				localOnly: true
			});
			for (const goal of goals) if (matches(query, goal.title, goal.description)) found.push({
				kind: "goal",
				id: goal.id,
				title: goal.title || "Untitled goal",
				snippet: snippetOf(goal.description, query),
				updatedAt: goal.updatedAt,
				localOnly: true
			});
			for (const event of events) if (matches(query, event.title, event.description, event.location)) found.push({
				kind: "event",
				id: event.id,
				title: event.title || "Untitled event",
				snippet: snippetOf(event.description, query),
				updatedAt: event.updatedAt,
				localOnly: true
			});
			for (const form of forms) if (matches(query, form.title, form.description)) found.push({
				kind: "form",
				id: form.id,
				title: form.title || "Untitled form",
				snippet: snippetOf(form.description, query),
				updatedAt: form.updatedAt,
				localOnly: true
			});
			for (const flow of flows) if (matches(query, flow.name, flow.description)) found.push({
				kind: "flow",
				id: flow.id,
				title: flow.name || "Untitled flow",
				snippet: snippetOf(flow.description, query),
				updatedAt: flow.updatedAt ?? "",
				localOnly: true
			});
			for (const idea of cachedIdeas) if (matches(query, idea.title, idea.content)) found.push({
				kind: "idea",
				id: idea.id,
				title: idea.title || "Untitled idea",
				snippet: snippetOf(idea.content, query),
				updatedAt: idea.updatedAt,
				cachedOnly: true
			});
			for (const goal of cachedGoals) if (matches(query, goal.title, goal.description)) found.push({
				kind: "goal",
				id: goal.id,
				title: goal.title || "Untitled goal",
				snippet: snippetOf(goal.description, query),
				updatedAt: goal.updatedAt,
				cachedOnly: true
			});
			for (const event of cachedEvents) if (matches(query, event.title, event.description, event.location)) found.push({
				kind: "event",
				id: event.id,
				title: event.title || "Untitled event",
				snippet: snippetOf(event.description, query),
				updatedAt: event.updatedAt,
				cachedOnly: true
			});
			for (const form of cachedForms) if (matches(query, form.title, form.description)) found.push({
				kind: "form",
				id: form.id,
				title: form.title || "Untitled form",
				snippet: snippetOf(form.description, query),
				updatedAt: form.updatedAt,
				cachedOnly: true
			});
			for (const flow of cachedFlows) if (matches(query, flow.name, flow.description)) found.push({
				kind: "flow",
				id: flow.id,
				title: flow.name || "Untitled flow",
				snippet: snippetOf(flow.description, query),
				updatedAt: flow.updatedAt ?? "",
				cachedOnly: true
			});
			for (const session of cachedSessions) if (matches(query, session.title, session.harness)) found.push({
				kind: "agent_session",
				id: session.id,
				title: session.title || "Untitled session",
				snippet: snippetOf(session.harness, query),
				updatedAt: session.updatedAt ?? "",
				cachedOnly: true
			});
			setLocalHits(found);
		})();
		return () => {
			state.cancelled = true;
		};
	}, [
		query,
		offline,
		signedIn
	]);
	const results = (0, import_react.useMemo)(() => {
		const seen = new Set(hits.map((hit) => `${hit.kind}-${hit.id}`));
		return [...hits, ...localHits.filter((hit) => !seen.has(`${hit.kind}-${hit.id}`))];
	}, [hits, localHits]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: query ? `Results for “${query}”` : "Search",
			description: "Find ideas, goals, events, forms, flows, and sessions on this device or in your account."
		}),
		!signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Searching items saved on this device." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { label: "Sign in to search everything" })]
		}),
		query.length < 2 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { size: 22 }),
			title: "Type at least two characters",
			description: "Use the search box in the top bar to look across your workspace."
		}) : results.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { size: 22 }),
			title: "Nothing matched",
			description: "Try a shorter phrase or a different word."
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
			className: "flex flex-col gap-2",
			children: results.map((hit) => {
				const meta = KIND_META[hit.kind];
				const Icon = meta.icon;
				const body = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { size: 15 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "min-w-0 flex-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "truncate text-sm font-semibold text-[var(--ob-text-strong)]",
							children: hit.title
						}), hit.snippet && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "truncate text-xs text-[var(--ob-text-muted)]",
							children: hit.snippet
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex shrink-0 flex-col items-end gap-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
							children: meta.label
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: hit.localOnly ? "On this device" : hit.cachedOnly ? "Saved copy" : formatRelativeTime(hit.updatedAt)
						})]
					})
				] });
				const cardClass = "flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3";
				return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: hit.localOnly ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: cardClass,
					children: body
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: meta.to,
					params: { id: hit.id },
					className: `${cardClass} transition-colors hover:border-[var(--ob-border-mid)]`,
					children: body
				}) }, `${hit.kind}-${hit.id}`);
			})
		})
	] });
}
export { SearchPage as component };
