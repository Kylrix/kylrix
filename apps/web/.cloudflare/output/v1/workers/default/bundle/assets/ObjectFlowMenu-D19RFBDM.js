import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { Qt as createLucideIcon } from "./router-CiT7hlJn.js";
import { qn as getObjectFlows, rr as setObjectFlowEnabled } from "./api-v1-zb3c3I23.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/layers.mjs
var __iconData = {
	name: "layers",
	size: 24,
	node: [
		["path", {
			d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
			key: "zw3jo"
		}],
		["path", {
			d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
			key: "1wduqc"
		}],
		["path", {
			d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
			key: "kqbvx6"
		}]
	],
	aliases: ["layers-3"]
};
__iconData.node;
var Layers = createLucideIcon(__iconData);
// src/components/flows/ObjectFlowMenu.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
/**
* Per-object flow switchboard: turn an installed flow off for just this item
* without touching the global activation on the flows page.
*/
function ObjectFlowMenu({ kind, id, workspaceId = null, className = "" }) {
	const [flows, setFlows] = (0, import_react.useState)(null);
	const [open, setOpen] = (0, import_react.useState)(false);
	const [busyId, setBusyId] = (0, import_react.useState)(null);
	const ref = (0, import_react.useRef)(null);
	(0, import_react.useEffect)(() => {
		let alive = true;
		getObjectFlows({ data: {
			kind,
			id,
			workspaceId
		} }).then((rows) => {
			if (alive) setFlows(rows);
		}).catch(() => {
			if (alive) setFlows([]);
		});
		return () => {
			alive = false;
		};
	}, [
		kind,
		id,
		workspaceId
	]);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		const onDown = (event) => {
			if (ref.current && !ref.current.contains(event.target)) setOpen(false);
		};
		const onKey = (event) => {
			if (event.key === "Escape") setOpen(false);
		};
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);
	if (!flows || flows.length === 0) return null;
	const activeCount = flows.filter((flow) => flow.enabled).length;
	async function toggle(flow) {
		const next = !flow.enabled;
		setBusyId(flow.id);
		setFlows((prev) => prev?.map((entry) => entry.id === flow.id ? {
			...entry,
			enabled: next
		} : entry) ?? prev);
		try {
			await setObjectFlowEnabled({ data: {
				kind,
				id,
				flowId: flow.id,
				enabled: next,
				workspaceId
			} });
		} catch {
			setFlows((prev) => prev?.map((entry) => entry.id === flow.id ? {
				...entry,
				enabled: flow.enabled
			} : entry) ?? prev);
		} finally {
			setBusyId(null);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		ref,
		className: `relative ${className}`,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
			type: "button",
			onClick: () => setOpen((value) => !value),
			"aria-haspopup": "menu",
			"aria-expanded": open,
			title: "Flows on this item",
			className: "flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { size: 13 }),
				"Flows",
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "rounded-full bg-[var(--ob-chip)] px-1.5 text-[10px] font-semibold text-[var(--ob-text-strong)]",
					children: activeCount
				})
			]
		}), open && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "absolute right-0 top-[calc(100%+6px)] z-30 w-[280px] overflow-hidden rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-xl",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "border-b border-[var(--ob-border)] px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
				children: "Flows on this item"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "max-h-[260px] overflow-y-auto p-1.5",
				children: flows.map((flow) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => void toggle(flow),
					disabled: busyId === flow.id,
					"aria-pressed": flow.enabled,
					className: "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "min-w-0",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "block truncate text-xs font-medium text-[var(--ob-text-strong)]",
							children: flow.name
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "block truncate text-[10px] text-[var(--ob-text-subtle)]",
							children: flow.kind
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: `relative h-4 w-7 shrink-0 rounded-full border transition-colors ${flow.enabled ? "border-[var(--ob-primary)] bg-[var(--ob-chip)]" : "border-[var(--ob-border)] bg-[var(--ob-canvas)]"}`,
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: `absolute top-0.5 h-2.5 w-2.5 rounded-full transition-all ${flow.enabled ? "left-3.5 bg-[var(--ob-primary)]" : "left-0.5 bg-[var(--ob-text-subtle)]"}` })
					})]
				}, flow.id))
			})]
		})]
	});
}
export { ObjectFlowMenu as t };
