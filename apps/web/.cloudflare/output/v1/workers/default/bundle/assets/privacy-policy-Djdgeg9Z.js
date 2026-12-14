import { $t as Link, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/privacy-policy.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function Em({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
		className: "font-semibold text-[var(--ob-text-strong)]",
		children
	});
}
var SECTIONS = [
	{
		id: "scope",
		title: "1. Scope: Cloud vs Self-Hosted",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
			"This Privacy Policy describes practices for the ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Kylrix hosted cloud service" }),
			" we operate."
		] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
			"If you ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "self-host" }),
			" Kylrix, you (or your organization) are the data controller for that instance. We do not receive, access, or process your self-hosted data unless you choose to connect to our cloud or send us support information. Self-hosted privacy practices are your responsibility; the software is provided as is with no warranty about privacy outcomes on your deployment."
		] })] })
	},
	{
		id: "collection",
		title: "2. What We Collect (Hosted Cloud)",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Depending on how you use the hosted service, we may process:" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "flex list-disc flex-col gap-1.5 pl-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Account data:" }), " username, authentication identifiers, session tokens, and optional email if you provide it for login or notifications"] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Content you store:" }), " ideas, vault entries, messages, tasks, and other workspace data you create — stored to provide the service"] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Usage and stability signals:" }), " anonymized crash reports, performance metrics, and diagnostic events required on our hosted platform"] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Billing data:" }), " if you purchase paid features, payment-related records handled through our payment processors (we do not need to store full card numbers)"] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Support communications:" }), " information you send when contacting us"] })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Social sharing in Kylrix is built around usernames — we do not require exposing email or phone numbers to collaborate." })
		] })
	},
	{
		id: "use",
		title: "3. How We Use Data",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We use collected information to:" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "flex list-disc flex-col gap-1.5 pl-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Provide, maintain, and improve the hosted service" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Authenticate you and protect accounts from abuse" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Sync your workspace across devices" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Detect crashes, errors, and stability issues" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Process subscriptions or payments where applicable" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Respond to support requests and legal obligations" })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We do not sell your personal data. We do not use your private vault or idea content for advertising." })
		] })
	},
	{
		id: "diagnostics",
		title: "4. Diagnostics & Stability Metrics",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Our hosted cloud requires basic anonymized stability and diagnostic signals so we can fix crashes and keep the service reliable. These signals are functional — not for ad targeting." }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Context recording:" }), " You can toggle workspace context recording in Settings. Turning it off limits Smart Action Workflow recording and playback."] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Core analytics on hosted:" }), " Crash and stability signals cannot be fully disabled on our cloud. For zero external telemetry, self-host an isolated copy and configure it to your requirements."] })
		] })
	},
	{
		id: "security",
		title: "5. Security & Encryption",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We apply industry-standard measures to protect data in transit and at rest, including encryption for sensitive vault material where the product design provides it. No system is perfectly secure." }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "You are responsible" }), " for your master password, passkeys, recovery codes, and device security. If you lose unlock credentials, we may be unable to recover encrypted data. Security features are provided as is without guarantee of absolute protection."] })] })
	},
	{
		id: "third-party",
		title: "6. Third-Party Services & Infrastructure",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "The hosted service relies on infrastructure and service providers (for example: hosting, database, authentication, email delivery, payment processing, and push notification bridges). Those providers process data only as needed to operate the service, under their own terms and security practices." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Self-hosted operators choose their own providers and are responsible for reviewing those vendors." })] })
	},
	{
		id: "retention",
		title: "7. Retention, Export & Deletion",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We retain account and content data while your hosted account is active and as needed for legal, security, or backup purposes. You may export workspace data through built-in export tools where available." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "You may request account deletion on our hosted service. Deletion is irreversible for encrypted content if keys are lost. Some logs or billing records may be retained where required by law." })] })
	},
	{
		id: "choices",
		title: "8. Your Choices & Rights",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Depending on your location, you may have rights to access, correct, delete, or restrict processing of personal data. Contact us to submit a request. We may need to verify your identity before acting." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Self-hosted users should exercise rights directly through their instance administrator (often yourself)." })] })
	},
	{
		id: "warranty",
		title: "9. No Warranty; Limitation of Liability",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
			"Privacy and security practices on both our ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "hosted cloud" }),
			" and ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "self-hosted software" }),
			" are provided ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "as is" }),
			" and ",
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "as available" }),
			", without warranties of any kind. We do not guarantee that data will never be lost, accessed improperly, or exposed due to bugs, misconfiguration, user error, or third-party failure."
		] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "To the fullest extent permitted by law, we are not liable for privacy or security incidents arising from your use of Kylrix, including self-hosted deployments you operate. See our Terms of Service for full liability limits." })] })
	},
	{
		id: "updates",
		title: "10. Children & Policy Updates",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Kylrix is not directed at children under 13 (or the minimum age required in your country). We do not knowingly collect data from children." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We may update this policy and will revise the date below. Continued use of the hosted service after updates means you accept the revised policy." })] })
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
function PrivacyPolicyPage() {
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
					to: "/",
					className: "mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back home"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]",
					children: "System integrity & legal"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-3 text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl",
					children: "Privacy Policy"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7",
					children: "How we handle data on our cloud service — and what changes when you self-host."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-[var(--ob-primary)] sm:text-sm",
					children: "IMPORTANT NOTICE: By using Kylrix Cloud or any self-hosted instance of the software, whether directly or indirectly or by whatever means, you agree to these Terms of Service and Privacy Policy."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-6 flex flex-col gap-4",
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
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "mt-8 rounded-2xl border border-dashed border-[var(--ob-primary)]/30 bg-[var(--ob-surface)] p-6 text-center",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm font-semibold text-[var(--ob-text-strong)]",
						children: "Hosted Environment Mandate"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-2 max-w-md text-xs leading-5 text-[var(--ob-text-subtle)]",
						children: "On our cloud, anonymized stability signals are required. Self-host for full control. Privacy practices are provided as is — see Terms of Service for liability limits."
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-[var(--ob-primary)] sm:text-sm",
					children: "RE-AFFIRMATION: By continuing to use Kylrix Cloud or self-hosted services, you unconditionally reaffirm your agreement to these Terms of Service and Privacy Policy."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("footer", {
					className: "mt-10 flex flex-col gap-4 border-t border-[var(--ob-border)] pt-6 sm:flex-row sm:items-center sm:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-text-subtle)]",
						children: "Last modified: June 2026. Applies to the Kylrix hosted cloud service; self-hosted deployments are operated by you."
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LegalFooter, { current: "privacy" })]
				})
			]
		})]
	});
}
export { PrivacyPolicyPage as component };
