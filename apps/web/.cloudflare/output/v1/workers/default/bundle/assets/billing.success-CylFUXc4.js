import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Q as Route, Qt as createLucideIcon, Ut as Logo, qt as ShieldCheck, vt as getBillingStatus } from "./router-CiT7hlJn.js";
import { t as CircleCheck } from "./circle-check-BSJ-k3zU.js";
import { t as Clock } from "./clock-MAFE5R8I.js";
import { t as Heart } from "./heart-yfDWXP6J.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { t as Sparkles } from "./sparkles-jncxrpCa.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/refresh-cw.mjs
var __iconData = {
	name: "refresh-cw",
	size: 24,
	node: [
		["path", {
			d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
			key: "v9h5vc"
		}],
		["path", {
			d: "M21 3v5h-5",
			key: "1q7to0"
		}],
		["path", {
			d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
			key: "3uifl3"
		}],
		["path", {
			d: "M8 16H3v5",
			key: "1cv678"
		}]
	]
};
__iconData.node;
var RefreshCw = createLucideIcon(__iconData);
// src/routes/billing.success.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var POLL_INTERVAL_MS = 5e3;
var MAX_POLLS = 24;
function BillingSuccessPage() {
	const { signedIn, status: initialStatus } = Route.useLoaderData();
	const { sponsor } = Route.useSearch();
	const [status, setStatus] = (0, import_react.useState)(initialStatus);
	const [checking, setChecking] = (0, import_react.useState)(false);
	const polls = (0, import_react.useRef)(0);
	const refresh = async () => {
		const next = await getBillingStatus().catch(() => null);
		if (next) setStatus(next);
		return next;
	};
	(0, import_react.useEffect)(() => {
		if (sponsor || !signedIn || status?.active) return;
		let cancelled = false;
		const timer = setInterval(() => {
			polls.current += 1;
			if (polls.current > MAX_POLLS) {
				clearInterval(timer);
				return;
			}
			getBillingStatus().then((next) => {
				if (!cancelled && next) setStatus(next);
			}).catch(() => void 0);
		}, POLL_INTERVAL_MS);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, [
		sponsor,
		signedIn,
		status?.active
	]);
	const onCheck = async () => {
		setChecking(true);
		await refresh();
		setChecking(false);
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, { size: 28 }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/app",
					className: "rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Open workspace"
				})]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-lg px-4 py-12 sm:px-6",
			children: sponsor ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Section, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-[var(--ob-primary)]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Heart, { size: 28 })
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-4 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
					children: "Thank you for sponsoring"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm text-[var(--ob-text-muted)]",
					children: "Your contribution funds open-source development and independent infrastructure. If you signed in before paying, your sponsor badge is now attached to your profile."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-6 space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/sponsor",
						className: "inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90",
						children: "Back to sponsors"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/app",
						className: "inline-flex h-10 w-full items-center justify-center rounded-xl border border-[var(--ob-border)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]",
						children: "Open workspace"
					})]
				})
			] }) : !signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Section, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 24 })
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-4 text-lg font-semibold text-[var(--ob-text-strong)]",
					children: "Sign in to confirm"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm text-[var(--ob-text-muted)]",
					children: "This page can only confirm a plan on the account that paid. Sign in and we'll check again."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {
					label: "Sign in",
					className: "mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
				})
			] }) : status?.active ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Section, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-[var(--ob-success)]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { size: 30 })
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
					className: "mt-4 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
					children: ["You're on ", status.tier]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm text-[var(--ob-text-muted)]",
					children: "Your plan is active. Higher limits and paid features are unlocked across web, CLI, VS Code, and agents."
				}),
				status.expiresAt && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-3 text-xs text-[var(--ob-text-subtle)]",
					children: [
						"Current period ends",
						" ",
						new Date(status.expiresAt).toLocaleDateString(void 0, { dateStyle: "medium" })
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-6 grid gap-2 text-left sm:grid-cols-2",
					children: [{
						icon: Sparkles,
						label: "AI sidekick and agents"
					}, {
						icon: ShieldCheck,
						label: "Faster API and agent limits"
					}].map(({ icon: Icon, label }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs text-[var(--ob-text-muted)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, {
							size: 14,
							className: "shrink-0 text-[var(--ob-primary)]"
						}), label]
					}, label))
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/app",
					className: "mt-6 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90",
					children: "Launch workspace"
				})
			] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Section, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-primary)]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
						size: 24,
						className: "animate-spin"
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-4 text-lg font-semibold text-[var(--ob-text-strong)]",
					children: "Confirming your payment"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm text-[var(--ob-text-muted)]",
					children: "Payments usually confirm within a minute. This page refreshes on its own — keep it open for a moment."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[var(--ob-text-subtle)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { size: 12 }), "Crypto payments can take a little longer to settle."]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => void onCheck(),
					disabled: checking,
					className: "mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)] disabled:opacity-60",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, {
						size: 13,
						className: checking ? "animate-spin" : ""
					}), "Check again"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 flex items-center justify-center gap-4 text-[11px] text-[var(--ob-text-subtle)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/app",
						className: "hover:text-[var(--ob-text)]",
						children: "Return to workspace"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/pricing",
						className: "hover:text-[var(--ob-text)]",
						children: "View pricing"
					})]
				})
			] })
		})]
	});
}
function Section({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
		children
	});
}
export { BillingSuccessPage as component };
