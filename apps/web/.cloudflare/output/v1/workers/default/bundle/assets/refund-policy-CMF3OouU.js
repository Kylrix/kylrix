import { $t as Link, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/refund-policy.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function Em({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
		className: "font-semibold text-[var(--ob-text-strong)]",
		children
	});
}
var SECTIONS = [
	{
		id: "card-payments",
		title: "1. Card payments",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
			"Card payments are processed by ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Kelviq" }),
			", which acts as the merchant of record for those transactions. If you believe you were charged in error, or you are unsatisfied with a paid plan, contact us within 14 days of the charge at ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
				href: "mailto:support@kylrix.space",
				className: "text-[var(--ob-primary)] underline-offset-2 hover:underline",
				children: "support@kylrix.space"
			}),
			" with your receipt or order ID. Approved refunds are returned to the original card within 5–10 business days."
		] })
	},
	{
		id: "crypto-payments",
		title: "2. Crypto payments",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
			"Cryptocurrency payments are processed by ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "BlockBee" }),
			". Blockchain transactions are irreversible: once a crypto payment is confirmed, it cannot be reversed, recalled or charged back. Crypto payments are therefore final and non-refundable, except where a refund is required by applicable law."
		] })
	},
	{
		id: "sponsorships",
		title: "3. Sponsorships",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Sponsorships are voluntary one-time contributions that support open-source development. They are not purchases of a paid plan and are non-refundable, except in the case of a duplicate or erroneous charge." })
	},
	{
		id: "cancellations",
		title: "4. Cancellations",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "You can cancel a subscription at any time from your account settings. Cancellation stops future renewals; access continues until the end of the current billing period. Partial periods are not refunded unless required by law." })
	},
	{
		id: "chargebacks",
		title: "5. Chargebacks",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Please contact us before initiating a chargeback so we can resolve the issue directly. Accounts with unpaid chargebacks may be suspended while the dispute is reviewed." })
	}
];
function LegalFooter({ current }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("nav", {
		className: "flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--ob-text-subtle)]",
		"aria-label": "Legal",
		children: [
			current !== "terms" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/terms-of-service",
				className: "transition-colors hover:text-[var(--ob-text)]",
				children: "Terms of Service"
			}),
			current !== "privacy" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/privacy-policy",
				className: "transition-colors hover:text-[var(--ob-text)]",
				children: "Privacy Policy"
			}),
			current !== "refund" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/refund-policy",
				className: "transition-colors hover:text-[var(--ob-text)]",
				children: "Refund Policy"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/pricing",
				className: "transition-colors hover:text-[var(--ob-text)]",
				children: "Plans & Pricing"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
				href: "mailto:support@kylrix.space",
				className: "transition-colors hover:text-[var(--ob-text)]",
				children: "Contact support"
			})
		]
	});
}
function RefundPolicyPage() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 28,
					to: "/"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/docs",
						className: "rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: "Docs"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/pricing",
						className: "rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: "Pricing"
					})]
				})]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/pricing",
					className: "mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to plans & pricing"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]",
					children: "Legal"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-3 text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl",
					children: "Refund Policy"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7",
					children: "Last updated: December 2026. This policy applies to paid plans and sponsorships purchased through Kylrix."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-8 flex flex-col gap-4",
					children: SECTIONS.map((section) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						id: section.id,
						className: "scroll-mt-24 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-semibold text-[var(--ob-text-strong)]",
							children: section.title
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-3 flex flex-col gap-3 text-sm leading-6 text-[var(--ob-text-muted)]",
							children: section.body
						})]
					}, section.id))
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("footer", {
					className: "mt-10 border-t border-[var(--ob-border)] pt-6",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LegalFooter, { current: "refund" })
				})
			]
		})]
	});
}
export { RefundPolicyPage as component };
