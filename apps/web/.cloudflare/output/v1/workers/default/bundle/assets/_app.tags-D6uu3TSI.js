import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Lt as readCache, Rt as writeCache, ft as Route } from "./router-CiT7hlJn.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Tag } from "./tag-DMjQo5Ej.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { o as listLocalGoals } from "./goal-store-DE-GFI9-.js";
import { o as listLocalIdeas } from "./idea-store-C9XxU26S.js";
// src/routes/_app.tags.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function TagsPage() {
	const { signedIn, tags, offline } = Route.useLoaderData();
	const [cachedTags, setCachedTags] = (0, import_react.useState)([]);
	const [localTags, setLocalTags] = (0, import_react.useState)([]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) writeCache("tags", tags);
	}, [
		signedIn,
		offline,
		tags
	]);
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		(async () => {
			const [ideas, goals] = await Promise.all([listLocalIdeas(), listLocalGoals()]);
			if (state.cancelled) return;
			const counts = /* @__PURE__ */ new Map();
			for (const idea of ideas) for (const tag of idea.tags) {
				const entry = counts.get(tag) ?? {
					ideas: 0,
					goals: 0
				};
				entry.ideas += 1;
				counts.set(tag, entry);
			}
			for (const goal of goals) for (const tag of goal.tags) {
				const entry = counts.get(tag) ?? {
					ideas: 0,
					goals: 0
				};
				entry.goals += 1;
				counts.set(tag, entry);
			}
			setLocalTags(Array.from(counts.entries()).map(([tag, entry]) => ({
				tag,
				ideas: entry.ideas,
				goals: entry.goals,
				total: entry.ideas + entry.goals
			})));
		})();
		return () => {
			state.cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		const state = { cancelled: false };
		readCache("tags").then((rows) => {
			if (!state.cancelled) setCachedTags(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, signedIn]);
	const source = (() => {
		if (signedIn && !offline) return tags;
		const merged = /* @__PURE__ */ new Map();
		for (const row of cachedTags) merged.set(row.tag, { ...row });
		for (const row of localTags) {
			const existing = merged.get(row.tag);
			merged.set(row.tag, {
				tag: row.tag,
				ideas: (existing?.ideas ?? 0) + row.ideas,
				goals: (existing?.goals ?? 0) + row.goals,
				total: (existing?.total ?? 0) + row.total
			});
		}
		return Array.from(merged.values()).sort((a, b) => b.total - a.total);
	})();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Tags",
			description: "Everything you have tagged across ideas and goals."
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing tags saved on this device." })]
		}),
		source.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tag, { size: 22 }),
			title: offline ? "Tags not saved on this device" : "No tags yet",
			description: offline ? "Open this page once while online so tags can show here next time." : "Add tags to an idea or goal and they will collect here, even before you sign in.",
			action: !signedIn && !offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {}) : void 0
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
			className: "flex flex-wrap gap-2",
			children: source.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
				to: "/search",
				search: { q: tag.tag },
				className: "flex items-center gap-2 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-1.5 text-sm text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-mid)] hover:bg-[var(--ob-hover)]",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tag, {
						size: 13,
						className: "text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-medium",
						children: tag.tag
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "rounded-full bg-[var(--ob-chip)] px-1.5 text-[11px] font-semibold text-[var(--ob-text-subtle)]",
						children: tag.total
					})
				]
			}) }, tag.tag))
		})
	] });
}
export { TagsPage as component };
