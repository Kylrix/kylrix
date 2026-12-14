import { $t as Link, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/terms-of-service.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function Em({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
		className: "font-semibold text-[var(--ob-text-strong)]",
		children
	});
}
var SECTIONS = [
	{
		id: "acceptance",
		title: "1. Acceptance of Terms",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "By creating an account, signing in, downloading, forking, self-hosting, or otherwise using Kylrix software or services, you agree to these Terms of Service and our Privacy Policy. If you do not agree, do not use the software or services." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "If you use Kylrix on behalf of an organization, you confirm that you have authority to bind that organization to these terms." })] })
	},
	{
		id: "provided-as-is",
		title: "2. Provided \"As Is\" — Cloud and Self-Hosted",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Kylrix is provided strictly \"AS IS\" and \"AS AVAILABLE.\"" }), " This applies equally to:"] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "flex list-disc flex-col gap-1.5 pl-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Our hosted cloud platform at kylrix.space and related domains" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Any self-hosted, forked, modified, or repackaged copy of the software you run on your own hardware or cloud account" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "All related documentation, updates, previews, and community builds" })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We disclaim all warranties, whether express, implied, or statutory, including implied warranties of merchantability, fitness for a particular purpose, title, quiet enjoyment, accuracy, and non-infringement. We do not warrant that the software will be uninterrupted, error-free, secure, or free of data loss." }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Self-hosted operators:" }), " If you deploy Kylrix yourself, you alone are responsible for installation, configuration, backups, security hardening, compliance, uptime, and every byte stored on your instance. We provide source code and optional cloud hosting — not a managed guarantee for your deployment."] })
		] })
	},
	{
		id: "liability",
		title: "3. Limitation of Liability",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
				"To the fullest extent permitted by applicable law, Kylrix, its creators, maintainers, contributors, and affiliates shall ",
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "not be liable" }),
				" for any indirect, incidental, special, consequential, exemplary, or punitive damages, or for any loss of profits, revenue, data, goodwill, business interruption, or security breach — whether arising from:"
			] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "flex list-disc flex-col gap-1.5 pl-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Use or inability to use the cloud service or self-hosted software" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Unauthorized access, vault lockout, password loss, or encryption key loss" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Database sync failures, migration errors, or third-party infrastructure outages" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Actions of other users, collaborators, or integrations you enable" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Software bugs, downtime, maintenance, or service changes" })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Where liability cannot be fully excluded, our total aggregate liability for any claim shall not exceed the greater of (a) the amount you paid us for the service in the twelve months before the claim, or (b) fifty US dollars (USD $50)." })
		] })
	},
	{
		id: "open-source",
		title: "4. Open Source & Free-First Design",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Our codebase is open source. Most workspace features are free. You may use, audit, fork, and self-host the software subject to the applicable open-source license and these terms." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Open-source licensing governs the code itself. These Terms of Service govern your use of our hosted service and set expectations for support, liability, and acceptable use regardless of how you obtain the software." })] })
	},
	{
		id: "cloud-vs-selfhosted",
		title: "5. Cloud Service & Self-Hosting",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Hosted cloud:" }), " We may offer accounts, sync, workspaces, and optional paid features. Anonymized stability and diagnostic signals are required on our hosted platform so we can detect crashes and keep the service running. See our Privacy Policy for details."] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Self-hosted:" }), " You may run an isolated copy, disable telemetry, and control your own data boundary. We do not operate, monitor, or guarantee self-hosted instances unless we have a separate written agreement with you."] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "You are responsible for choosing the deployment model that fits your security and compliance needs." })
		] })
	},
	{
		id: "billing",
		title: "6. Billing, Payments & Refunds",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Subscriptions & Fees:" }), " We may offer optional paid subscriptions or features (such as Kylrix Pro). By subscribing, you agree to pay the specified fees."] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Card Payments:" }), " Card payments are processed by Kelviq, which acts as the merchant of record for those transactions. Approved refunds are returned to the original payment method."] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Crypto Payments:" }), " Cryptocurrency payments are processed by BlockBee. Blockchain transactions are irreversible and cannot be reversed, refunded or charged back."] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Em, { children: "Refunds & Cancellations:" }),
				" Refund eligibility is described in our ",
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/refund-policy",
					className: "text-[var(--ob-primary)] underline-offset-2 hover:underline",
					children: "Refund Policy"
				}),
				". You may cancel a subscription at any time; cancellation stops future renewals and access continues until the end of the current billing period."
			] })
		] })
	},
	{
		id: "responsibilities",
		title: "7. Your Responsibilities",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "You agree to:" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "flex list-disc flex-col gap-1.5 pl-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Keep your account credentials, master password, and recovery methods secure" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Maintain your own backups of important data — we are not a backup service" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Use the software lawfully and not to harass, abuse, spam, or distribute malware" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Not attempt to disrupt, scrape, overload, or reverse-engineer our hosted infrastructure beyond what the open-source license allows" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Ensure collaborators you invite comply with these terms" })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "You are solely responsible for content you create, store, share, or export through Kylrix." })
		] })
	},
	{
		id: "suspension",
		title: "8. Account Suspension & Service Changes",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We may suspend or terminate access to our hosted service if you violate these terms, create security risk, or abuse the platform. We may modify, limit, or discontinue features at any time." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Self-hosted copies are under your control; we cannot suspend your private instance. We may still stop providing updates or hosted accounts independently of your self-hosted deployment." })] })
	},
	{
		id: "disputes",
		title: "9. Disputes & Governing Law",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "These terms are governed by the laws applicable to the operator of the hosted Kylrix service, without regard to conflict-of-law rules. Any dispute shall be resolved in the courts of that jurisdiction unless local consumer protection law requires otherwise." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "If a court finds any part of these terms unenforceable, the remaining sections stay in effect." })] })
	},
	{
		id: "changes",
		title: "10. Changes to These Terms",
		body: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "We may update these terms from time to time. We will post the revised version on this page and update the \"Last modified\" date. Continued use of the hosted service after changes take effect constitutes acceptance. For material changes, we may provide additional notice where reasonably practicable." })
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
function TermsOfServicePage() {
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
					children: "Terms of Service"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7",
					children: "These terms apply to our cloud service, the open-source software, and any self-hosted copy you run yourself."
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
						children: "Layered Design Principles"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-2 max-w-md text-xs leading-5 text-[var(--ob-text-subtle)]",
						children: "By using Kylrix — cloud or self-hosted — you accept these terms. The software is provided as is; we bear no liability beyond what the law absolutely requires."
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-[var(--ob-primary)] sm:text-sm",
					children: "RE-AFFIRMATION: By continuing to use Kylrix Cloud or self-hosted services, you unconditionally reaffirm your agreement to these Terms of Service."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("footer", {
					className: "mt-10 flex flex-col gap-4 border-t border-[var(--ob-border)] pt-6 sm:flex-row sm:items-center sm:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-text-subtle)]",
						children: "Last modified: June 2026. Applies to hosted services, open-source distribution, and self-hosted deployments."
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LegalFooter, { current: "terms" })]
				})
			]
		})]
	});
}
export { TermsOfServicePage as component };
