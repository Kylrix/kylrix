import { Ut as Logo, Zt as Bot, c as Route } from "./router-CiT7hlJn.js";
import { t as MessageSquare } from "./message-square-lc5PShzW.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { a as isCiphertext, t as formatDateLabel } from "./format-CU7iKhQo.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/agents.session.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function PublicAgentSessionPage() {
	const { signedIn, session, comments } = Route.useLoaderData();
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
			children: !session ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This chat is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "The link may be expired, or the owner turned sharing off."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-start gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-primary)]",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 18 })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
									children: "Shared chat"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-0.5 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
									children: session.title
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ob-text-subtle)]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "inline-flex items-center gap-1 font-medium",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquare, { size: 11 }),
											session.messages.length,
											" ",
											session.messages.length === 1 ? "message" : "messages"
										]
									}), session.updatedAt && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["· Updated ", formatDateLabel(session.updatedAt)] })]
								})
							]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-6 flex flex-col gap-3",
						children: session.messages.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-6 text-center text-sm text-[var(--ob-text-muted)]",
							children: "This shared chat has no messages yet."
						}) : session.messages.map((message) => {
							const mine = message.role === "user";
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: `flex ${mine ? "justify-end" : "justify-start"}`,
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: `max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${mine ? "border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text)]"}`,
									children: [!mine && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
										children: message.role
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "whitespace-pre-wrap break-words",
										children: isCiphertext(message.content) ? "Encrypted message" : message.content
									})]
								})
							}, message.id);
						})
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-6 text-xs leading-5 text-[var(--ob-text-subtle)]",
					children: "Read-only view. Sign in to start your own chat with Kylrix."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
					targetType: "agent_session",
					targetId: session.id,
					signedIn,
					comments
				})
			] })
		})]
	});
}
export { PublicAgentSessionPage as component };
