import { $t as Link, X as Route, qt as ShieldCheck } from "./router-CiT7hlJn.js";
import { t as ArrowRight } from "./arrow-right-XADueLcG.js";
import { t as Send } from "./send-nBeO0MgR.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/connect.telegram.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var FEATURES = [
	"Idea search & quick capture",
	"Milestone & goal tracking",
	"Encrypted token pairing",
	"Persistent interactive menu"
];
function TelegramConnectPage() {
	const { user } = Route.useLoaderData();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-md rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center sm:p-8",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#0088cc]/30 bg-[#0088cc]/10 text-[#0088cc]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, {
						size: 26,
						className: "-ml-0.5 mt-0.5"
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
					children: "Connect Telegram"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm leading-relaxed text-[var(--ob-text-muted)]",
					children: "Link your Kylrix workspace to receive instant alerts, search ideas, and send commands right inside Telegram."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-6",
					children: user ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col items-center gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 text-xs text-[var(--ob-success)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 15 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["Signed in as ", user.name || user.email] })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/settings",
							className: "flex w-full items-center justify-center gap-2 rounded-xl bg-[#0088cc] px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5]",
							children: ["Open Telegram setup", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 14 })]
						})]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {
							label: "Sign in to link Telegram",
							className: "flex w-full items-center justify-center gap-2 rounded-xl bg-[#0088cc] px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5]"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: "No account? Creating one takes 10 seconds."
						})]
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-6 grid grid-cols-2 gap-3 border-t border-[var(--ob-border)] pt-5 text-left",
					children: FEATURES.map((feature) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-start gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0088cc]" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[11px] font-medium text-[var(--ob-text-muted)]",
							children: feature
						})]
					}, feature))
				})
			]
		})
	});
}
export { TelegramConnectPage as component };
