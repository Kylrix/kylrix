import { t as Workflow } from "./workflow-t2SOtb9T.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { B as Route, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/flow.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function PublicFlowPage() {
	const { signedIn, flow, comments } = Route.useLoaderData();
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
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: !flow ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Workflow, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This flow is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "It may be private or the link is wrong."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
							children: "Shared flow"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
							className: "mt-1 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
							children: flow.name || "Untitled flow"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "mt-2 text-sm text-[var(--ob-text-muted)]",
							children: [
								flow.kind,
								" · ",
								flow.stepCount,
								" ",
								flow.stepCount === 1 ? "step" : "steps",
								" ·",
								" ",
								flow.triggerCount,
								" ",
								flow.triggerCount === 1 ? "trigger" : "triggers"
							]
						})
					] }),
					flow.description && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "About"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--ob-text-muted)]",
							children: flow.description
						})]
					}),
					flow.triggers.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Triggers"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
							className: "mt-3 flex flex-col gap-2",
							children: flow.triggers.map((step, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-sm font-medium text-[var(--ob-text-strong)]",
									children: step.title
								}), step.detail && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-0.5 text-xs leading-5 text-[var(--ob-text-muted)]",
									children: step.detail
								})]
							}, `trigger-${index}-${step.title}`))
						})]
					}),
					flow.steps.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Steps"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
							className: "mt-3 flex flex-col gap-2",
							children: flow.steps.map((step, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-sm font-medium text-[var(--ob-text-strong)]",
									children: [
										index + 1,
										". ",
										step.title
									]
								}), step.detail && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--ob-text-muted)]",
									children: step.detail
								})]
							}, `step-${index}-${step.title}`))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
						targetType: "flow",
						targetId: flow.id,
						signedIn,
						comments
					})
				]
			})
		})]
	});
}
export { PublicFlowPage as component };
