import { $t as Link, E as Route, Ut as Logo, en as useNavigate, tn as useParams } from "./router-CiT7hlJn.js";
import { t as ArrowRight } from "./arrow-right-XADueLcG.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Users } from "./users-CX_M55ke.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/workspace.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function WorkspaceSharePage() {
	const { signedIn, workspace, id, offline } = Route.useLoaderData();
	const params = useParams({ strict: false });
	const navigate = useNavigate();
	const open = () => {
		if (!workspace) return;
		localStorage.setItem("kylrix_active_workspace", workspace.id);
		navigate({ to: "/ideas" });
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/settings",
					className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Settings"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
				children: workspace ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Users, { size: 12 }), "Shared workspace"]
					}),
					offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "ml-2 inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-muted)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, { size: 10 }), "Saved on this device"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-2 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: workspace.name
					}),
					workspace.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm leading-6 text-[var(--ob-text-muted)]",
						children: workspace.description
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: open,
						className: "mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
						children: ["Open workspace", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 15 })]
					})
				] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, {
						size: 22,
						className: "text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: offline ? "Workspace not saved on this device" : signedIn ? "This workspace is not available" : "Sign in to open this workspace"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-1 max-w-md text-sm leading-6 text-[var(--ob-text-muted)]",
						children: offline ? "Open this workspace once while online so it can show up here next time." : signedIn ? "It may be private, deleted, or shared with a different account. Ask the owner for an invite." : "Shared workspaces belong to an account. Sign in to see whether this one is yours."
					}),
					!signedIn && !offline && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-5",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90" })
					}),
					(offline || signedIn) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-4 break-all text-[11px] text-[var(--ob-text-subtle)]",
						children: ["Workspace ", params.id ?? id]
					})
				] })
			})
		})]
	});
}
export { WorkspaceSharePage as component };
