import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/components/shell/PageHeader.tsx
var import_jsx_runtime = require_jsx_runtime();
function EmptyState({ icon, title, description, action }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--ob-border-mid)] bg-[var(--ob-surface)]/60 px-6 py-16 text-center",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ob-chip)] text-[var(--ob-text-muted)]",
				children: icon
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "text-base font-semibold text-[var(--ob-text-strong)]",
				children: title
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "max-w-sm text-sm text-[var(--ob-text-muted)]",
				children: description
			}),
			action
		]
	});
}
function PageHeader({ title, description, action }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mb-6 flex flex-wrap items-end justify-between gap-3",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
			className: "text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
			children: title
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "mt-1 text-sm text-[var(--ob-text-muted)]",
			children: description
		})] }), action]
	});
}
export { PageHeader as n, EmptyState as t };
