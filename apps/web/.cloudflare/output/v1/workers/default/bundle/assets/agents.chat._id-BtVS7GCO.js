import { $t as Link, Qt as createLucideIcon, Ut as Logo, l as Route } from "./router-CiT7hlJn.js";
import { t as MessageSquare } from "./message-square-lc5PShzW.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { a as isCiphertext, t as formatDateLabel } from "./format-CU7iKhQo.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/arrow-up-right.mjs
var __iconData = {
	name: "arrow-up-right",
	size: 24,
	node: [["path", {
		d: "M7 7h10v10",
		key: "1tivn9"
	}], ["path", {
		d: "M7 17 17 7",
		key: "1vkiza"
	}]]
};
__iconData.node;
var ArrowUpRight = createLucideIcon(__iconData);
// src/routes/agents.chat.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function PublicAgentMessagePage() {
	const { payload } = Route.useLoaderData();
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
			children: !payload ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquare, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This message is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "The link may be expired, or the owner turned sharing off."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquare, { size: 12 }),
							"Shared message",
							payload.message.createdAt && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "font-medium normal-case tracking-normal",
								children: ["· ", formatDateLabel(payload.message.createdAt)]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: `mt-4 flex ${payload.message.role === "user" ? "justify-end" : "justify-start"}`,
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: `max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${payload.message.role === "user" ? "border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text)]"}`,
							children: [payload.message.role === "assistant" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
								children: ["assistant", payload.message.author ? ` · ${payload.message.author}` : ""]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "whitespace-pre-wrap break-words",
								children: isCiphertext(payload.message.content) ? "Encrypted message" : payload.message.content
							})]
						})
					}),
					payload.sessionIsPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/agents/session/$id",
						params: { id: payload.sessionId },
						className: "mt-6 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: ["Open the full conversation", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowUpRight, { size: 12 })]
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-6 text-xs leading-5 text-[var(--ob-text-subtle)]",
				children: "Read-only view. Sign in to start your own chat with Kylrix."
			})] })
		})]
	});
}
export { PublicAgentMessagePage as component };
