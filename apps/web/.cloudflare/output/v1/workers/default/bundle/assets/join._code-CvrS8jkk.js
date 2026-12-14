import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, M as Route, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as DoorOpen } from "./door-open-KYDJ8Lo7.js";
import { t as Users } from "./users-CX_M55ke.js";
import { c as joinWorkspaceByCode } from "./workspaces-H5fRHDT-.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
// src/routes/join.$code.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function JoinWorkspacePage() {
	const preview = Route.useLoaderData();
	const params = Route.useParams();
	const router = useRouter();
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [joined, setJoined] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const join = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			await joinWorkspaceByCode({ data: { code: params.code } });
			setJoined(true);
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not join this workspace");
		} finally {
			setBusy(false);
		}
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
				}), preview?.signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/settings",
					className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Settings"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: !preview ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DoorOpen, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This invite link is not valid"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "Ask whoever shared it for a fresh link."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Users, { size: 12 }), "Workspace invite"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
						className: "mt-2 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: ["Join ", preview.name]
					}),
					preview.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm leading-6 text-[var(--ob-text-muted)]",
						children: preview.description
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-4 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-6",
						children: joined || preview.alreadyMember ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col gap-3 sm:flex-row sm:items-center",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-sm text-[var(--ob-text-muted)]",
								children: joined ? "You are in." : "You are already a member."
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/ideas",
								className: "inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
								children: "Open workspace"
							})]
						}) : preview.signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void join(),
							disabled: busy,
							className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
							children: busy ? "Joining…" : `Join ${preview.name}`
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col gap-2 text-sm text-[var(--ob-text-muted)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Sign in first, then join this workspace." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "inline-flex w-fit items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90" })]
						})
					})
				]
			})
		})]
	});
}
export { JoinWorkspacePage as component };
