import { t as Globe } from "./globe-629f8t_1.js";
import { t as Target } from "./target-DqvS4wyP.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { t as formatDateLabel } from "./format-CU7iKhQo.js";
import { N as Route, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/g.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var STATUS_LABEL = {
	todo: "To do",
	in_progress: "In progress",
	done: "Done",
	blocked: "Blocked"
};
function PublicGoalPage() {
	const { signedIn, goal, comments } = Route.useLoaderData();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: [!goal ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Target, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This goal is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "The link may be expired, or the owner turned sharing off."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: goal.title
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-1.5 flex flex-wrap items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ob-text-subtle)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 11 }), "Public goal"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: [
								"· ",
								STATUS_LABEL[goal.status] ?? goal.status,
								goal.dueDate ? ` · due ${formatDateLabel(goal.dueDate)}` : ""
							]
						})]
					}),
					goal.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-6 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--ob-text)]",
						children: goal.description
					}),
					goal.tags.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-6 flex flex-wrap gap-1.5 border-t border-[var(--ob-border)] pt-4",
						children: goal.tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: tag
						}, tag))
					})
				]
			}), goal && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
				targetType: "goal",
				targetId: goal.id,
				signedIn,
				comments
			})]
		})]
	});
}
export { PublicGoalPage as component };
