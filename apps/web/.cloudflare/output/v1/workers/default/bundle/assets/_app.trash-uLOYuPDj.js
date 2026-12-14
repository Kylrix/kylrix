import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { At as restoreTrashItem, Lt as readCache, Qt as createLucideIcon, Rt as writeCache, kt as purgeTrashItem, nt as Route } from "./router-CiT7hlJn.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { n as queueTrashRestore, r as settleTrashRestore, t as flushPendingTrashRestores } from "./trash-restore-queue-DLy5yn1p.js";
import { i as deleteLocalEvent, o as listLocalEvents, s as restoreLocalEvent } from "./event-store-C7-DFRe1.js";
import { i as deleteLocalForm, o as listLocalForms, s as restoreLocalForm } from "./form-store-Cwdiv9KQ.js";
import { i as deleteLocalGoal, o as listLocalGoals, s as restoreLocalGoal } from "./goal-store-DE-GFI9-.js";
import { i as deleteLocalIdea, o as listLocalIdeas, s as restoreLocalIdea } from "./idea-store-C9XxU26S.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/rotate-ccw.mjs
var __iconData = {
	name: "rotate-ccw",
	size: 24,
	node: [["path", {
		d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
		key: "1357e3"
	}], ["path", {
		d: "M3 3v5h5",
		key: "1xhq8a"
	}]]
};
__iconData.node;
var RotateCcw = createLucideIcon(__iconData);
// src/routes/_app.trash.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var KIND_LABELS = {
	idea: "Idea",
	goal: "Goal",
	event: "Event",
	form: "Form",
	vault: "Vault item"
};
async function listLocalTrash() {
	const [ideas, goals, events, forms] = await Promise.all([
		listLocalIdeas(),
		listLocalGoals(),
		listLocalEvents(),
		listLocalForms()
	]);
	const rows = [];
	for (const idea of ideas) {
		if (!idea.pendingDelete) continue;
		rows.push({
			kind: "idea",
			id: idea.id,
			title: idea.title || "Untitled idea",
			deletedAt: idea.updatedAt,
			local: true,
			pendingAction: idea.pendingAction
		});
	}
	for (const goal of goals) {
		if (!goal.pendingDelete) continue;
		rows.push({
			kind: "goal",
			id: goal.id,
			title: goal.title || "Untitled goal",
			deletedAt: goal.updatedAt,
			local: true,
			pendingAction: goal.pendingAction
		});
	}
	for (const event of events) {
		if (!event.pendingDelete) continue;
		rows.push({
			kind: "event",
			id: event.id,
			title: event.title || "Untitled event",
			deletedAt: event.updatedAt,
			local: true,
			pendingAction: event.pendingAction
		});
	}
	for (const form of forms) {
		if (!form.pendingDelete) continue;
		rows.push({
			kind: "form",
			id: form.id,
			title: form.title || "Untitled form",
			deletedAt: form.updatedAt,
			local: true,
			pendingAction: form.pendingAction
		});
	}
	return rows;
}
async function restoreLocalTrash(kind, id) {
	if (kind === "idea") await restoreLocalIdea(id);
	if (kind === "goal") await restoreLocalGoal(id);
	if (kind === "event") await restoreLocalEvent(id);
	if (kind === "form") await restoreLocalForm(id);
}
async function removeLocalTrash(kind, id) {
	if (kind === "idea") await deleteLocalIdea(id);
	if (kind === "goal") await deleteLocalGoal(id);
	if (kind === "event") await deleteLocalEvent(id);
	if (kind === "form") await deleteLocalForm(id);
}
function TrashPage() {
	const { signedIn, items, offline } = Route.useLoaderData();
	const router = useRouter();
	const onlineTick = useOnlineTick();
	const [busyId, setBusyId] = (0, import_react.useState)(null);
	const [cachedItems, setCachedItems] = (0, import_react.useState)([]);
	const [localItems, setLocalItems] = (0, import_react.useState)([]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) writeCache("trash", items);
	}, [
		signedIn,
		offline,
		items
	]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		const state = { cancelled: false };
		readCache("trash").then((rows) => {
			if (!state.cancelled) setCachedItems(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		listLocalTrash().then((rows) => {
			if (!state.cancelled) setLocalItems(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, [onlineTick]);
	(0, import_react.useEffect)(() => {
		if (!signedIn || offline) return;
		const state = { cancelled: false };
		flushPendingTrashRestores().then((restored) => {
			if (!state.cancelled && restored > 0) router.invalidate();
		});
		return () => {
			state.cancelled = true;
		};
	}, [
		signedIn,
		offline,
		router,
		onlineTick
	]);
	const source = (0, import_react.useMemo)(() => {
		const merged = /* @__PURE__ */ new Map();
		const base = signedIn && !offline ? items : cachedItems;
		for (const item of base) merged.set(`${item.kind}-${item.id}`, item);
		for (const item of localItems) merged.set(`${item.kind}-${item.id}`, item);
		return Array.from(merged.values()).sort((a, b) => a.deletedAt < b.deletedAt ? 1 : -1);
	}, [
		signedIn,
		offline,
		items,
		cachedItems,
		localItems
	]);
	const refreshLocal = async () => {
		setLocalItems(await listLocalTrash());
	};
	const restore = async (item) => {
		if (busyId) return;
		setBusyId(item.id);
		try {
			if (item.pendingAction !== "create") {
				if (signedIn && !offline) await restoreTrashItem({ data: {
					kind: item.kind,
					id: item.id
				} });
				else await queueTrashRestore(item.kind, item.id);
			}
			await restoreLocalTrash(item.kind, item.id);
			await refreshLocal();
			await router.invalidate();
		} finally {
			setBusyId(null);
		}
	};
	const purge = async (item) => {
		const serverBacked = item.pendingAction !== "create";
		if (busyId || serverBacked && (!signedIn || offline)) return;
		setBusyId(item.id);
		try {
			if (serverBacked) {
				await purgeTrashItem({ data: {
					kind: item.kind,
					id: item.id
				} });
				await settleTrashRestore(item.kind, item.id);
			}
			await removeLocalTrash(item.kind, item.id);
			await refreshLocal();
			await router.invalidate();
		} finally {
			setBusyId(null);
		}
	};
	const canPurge = (item) => item.pendingAction === "create" || signedIn && !offline;
	const canRestore = (item) => Boolean(item.local) || signedIn && !offline;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Trash",
			description: "Items you removed stay here until you restore or delete them for good."
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing deleted items saved on this device. You can restore them here; items that were already synced need a connection to delete for good." })]
		}),
		source.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 22 }),
			title: offline ? "Trash not saved on this device" : signedIn ? "Trash is empty" : "Nothing waiting in trash on this device",
			description: offline ? "Open this page once while online so deleted items can show here next time." : signedIn ? "Nothing to restore. Items you delete will wait here." : "Items you delete while signed out wait here. Sign in to sync them with your account.",
			action: !signedIn && !offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {}) : void 0
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
			className: "flex flex-col gap-2",
			children: source.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
				className: "flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 15 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "min-w-0 flex-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "truncate text-sm font-semibold text-[var(--ob-text-strong)]",
							children: item.title
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: [
								KIND_LABELS[item.kind],
								" · deleted ",
								formatRelativeTime(item.deletedAt),
								item.local ? " · saved on this device" : ""
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex shrink-0 items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: busyId === item.id || !canRestore(item),
							title: canRestore(item) ? void 0 : "Sign in and reconnect to restore this item",
							onClick: () => void restore(item),
							className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)] disabled:opacity-50",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { size: 12 }), "Restore"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: busyId === item.id || !canPurge(item),
							title: canPurge(item) ? void 0 : "Sign in and reconnect to delete this for good",
							onClick: () => void purge(item),
							className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 12 }), "Delete forever"]
						})]
					})
				]
			}, `${item.kind}-${item.id}`))
		})
	] });
}
export { TrashPage as component };
