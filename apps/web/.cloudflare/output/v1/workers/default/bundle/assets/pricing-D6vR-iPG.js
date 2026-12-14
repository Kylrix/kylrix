import { $t as Link, Bt as useLoginDrawer, Dt as Route, Ut as Logo, en as useNavigate } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as Sparkles } from "./sparkles-jncxrpCa.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/pricing.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var PLANS = [
	{
		name: "Free",
		description: "Universal cloud sync and the full private vault.",
		priceUsd: 0,
		ledgerKey: "FREE",
		features: [
			"Sync across web, CLI, VS Code, and agents",
			"Full private vault and one-time codes",
			"Unlimited workspaces and share links",
			"Unlimited agent keys",
			"30 requests/min · 500 requests/day for API, MCP, and agents"
		]
	},
	{
		name: "Pro",
		description: "Faster API access, background flows, and in-app AI agents.",
		priceUsd: 10,
		ledgerKey: "PRO",
		features: [
			"20x API speed (600/min, 50k calls/day)",
			"Unlimited agent keys",
			"Background webhook flows",
			"AI sidekick and agents",
			"Two-hour sudo window"
		]
	},
	{
		name: "Teams",
		description: "One flat price for the whole team. Unlimited seats.",
		priceUsd: 50,
		ledgerKey: "TEAMS",
		features: [
			"3,000 requests/min (500k calls/day)",
			"Unlimited team roles and collaborators",
			"Shared private vaults",
			"Team audit logs",
			"Projects and team workspaces"
		]
	}
];
function PricingPage() {
	const { signedIn } = Route.useLoaderData();
	const { open: openLogin } = useLoginDrawer();
	const navigate = useNavigate();
	const choose = (plan) => {
		if (plan.priceUsd === 0) {
			navigate({ to: "/app" });
			return;
		}
		if (!signedIn) {
			openLogin();
			return;
		}
		navigate({
			to: "/billing/checkout",
			search: {
				planId: `${plan.ledgerKey}_MONTH`,
				months: "1",
				method: "CRYPTO"
			}
		});
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, { size: 28 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/docs",
						className: "rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: "Docs"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/app",
						className: "rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
						children: "Open workspace"
					})]
				})]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/",
					className: "mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back home"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]",
					children: "Plans & pricing"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl",
					children: "Simple plans for private, local-first work"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7",
					children: "Kylrix is free to start. Paid plans unlock higher API limits, team roles, shared vaults, and audit logs. Teams is one flat monthly price for everyone — never per seat."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
					className: "mt-10 grid gap-4 md:grid-cols-3",
					"aria-label": "Pricing plans",
					children: PLANS.map((plan) => {
						const featured = plan.ledgerKey === "PRO";
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
							className: `flex flex-col rounded-2xl border p-6 ${featured ? "border-[var(--ob-primary)]/50 bg-[var(--ob-surface)]" : "border-[var(--ob-border)] bg-[var(--ob-surface)]"}`,
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
										className: "text-lg font-semibold text-[var(--ob-text-strong)]",
										children: plan.name
									}), featured && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "inline-flex items-center gap-1 rounded-full border border-[var(--ob-primary)]/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-primary)]",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { size: 10 }), "Popular"]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-4 flex items-baseline gap-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-3xl font-semibold text-[var(--ob-text-strong)]",
										children: plan.priceUsd === 0 ? "$0" : `$${plan.priceUsd}`
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-xs text-[var(--ob-text-subtle)]",
										children: plan.priceUsd === 0 ? "forever" : plan.ledgerKey === "TEAMS" ? "USD / month · flat, unlimited seats" : "USD / month"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-2 text-xs leading-5 text-[var(--ob-text-muted)]",
									children: plan.description
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
									className: "mt-5 flex flex-1 flex-col gap-2",
									children: plan.features.map((feature) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
										className: "flex items-start gap-2 text-xs leading-5 text-[var(--ob-text-muted)]",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
											size: 12,
											className: "mt-0.5 shrink-0 text-[var(--ob-primary)]"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: feature })]
									}, feature))
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => choose(plan),
									className: `mt-6 inline-flex h-10 items-center justify-center rounded-xl text-xs font-semibold transition-opacity hover:opacity-90 ${featured ? "bg-[var(--ob-primary)] text-[var(--ob-on-primary)]" : "border border-[var(--ob-border)] text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"}`,
									children: plan.priceUsd === 0 ? "Start free" : `Choose ${plan.name}`
								})
							]
						}, plan.ledgerKey);
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "mt-10 grid gap-4 md:grid-cols-2",
					"aria-label": "Billing details",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "mb-2 text-base font-semibold text-[var(--ob-text-strong)]",
							children: "What you pay for"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs leading-5 text-[var(--ob-text-muted)]",
							children: "Paid plans are monthly subscriptions for hosted software access: faster API limits, team roles, shared vaults, audit logs, and AI features. Access is delivered digitally right after a successful payment. Prices are shown in US dollars."
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "mb-2 text-base font-semibold text-[var(--ob-text-strong)]",
							children: "Payment methods"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
							className: "flex flex-col gap-2 text-xs leading-5 text-[var(--ob-text-muted)]",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-semibold text-[var(--ob-text-strong)]",
									children: "Card:"
								}), " Visa and Mastercard, securely processed by Kelviq."] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-semibold text-[var(--ob-text-strong)]",
									children: "Crypto:"
								}), " BTC, ETH, USDT, and other supported assets, processed by BlockBee."] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Subscriptions renew monthly until cancelled. Cancel any time from your account." })
							]
						})]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("footer", {
					className: "mt-10 flex flex-col items-start justify-between gap-4 border-t border-[var(--ob-border)] pt-6 text-xs text-[var(--ob-text-subtle)] sm:flex-row sm:items-center",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Prices in USD. Taxes may apply where required by law." }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("nav", {
						className: "flex flex-wrap items-center gap-4",
						"aria-label": "Legal",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/terms-of-service",
								className: "transition-colors hover:text-[var(--ob-text)]",
								children: "Terms of Service"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/privacy-policy",
								className: "transition-colors hover:text-[var(--ob-text)]",
								children: "Privacy Policy"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/refund-policy",
								className: "transition-colors hover:text-[var(--ob-text)]",
								children: "Refund Policy"
							})
						]
					})]
				})
			]
		})]
	});
}
export { PricingPage as component };
