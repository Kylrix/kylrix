import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Qt as createLucideIcon, gt as resolveBadgeForAmount, ht as createSponsorshipCheckout, mt as SPONSOR_BADGE_DEFINITIONS, pt as Route } from "./router-CiT7hlJn.js";
import { t as ArrowRight } from "./arrow-right-XADueLcG.js";
import { t as CreditCard } from "./credit-card-BRkowoM8.js";
import { t as ExternalLink } from "./external-link-JSo4rrI9.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as Heart } from "./heart-yfDWXP6J.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { t as MessageSquare } from "./message-square-lc5PShzW.js";
import { t as Sparkles } from "./sparkles-jncxrpCa.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/award.mjs
var __iconData$4 = {
	name: "award",
	size: 24,
	node: [["path", {
		d: "m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526",
		key: "1yiouv"
	}], ["circle", {
		cx: "12",
		cy: "8",
		r: "6",
		key: "1vp47v"
	}]]
};
__iconData$4.node;
var Award = createLucideIcon(__iconData$4);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/coins.mjs
var __iconData$3 = {
	name: "coins",
	size: 24,
	node: [
		["path", {
			d: "M13.744 17.736a6 6 0 1 1-7.48-7.48",
			key: "bq4yh3"
		}],
		["path", {
			d: "M15 6h1v4",
			key: "11y1tn"
		}],
		["path", {
			d: "m6.134 14.768.866-.5 2 3.464",
			key: "17snzx"
		}],
		["circle", {
			cx: "16",
			cy: "8",
			r: "6",
			key: "14bfc9"
		}]
	]
};
__iconData$3.node;
var Coins = createLucideIcon(__iconData$3);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/crown.mjs
var __iconData$2 = {
	name: "crown",
	size: 24,
	node: [["path", {
		d: "M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z",
		key: "1vdc57"
	}], ["path", {
		d: "M5 21h14",
		key: "11awu3"
	}]]
};
__iconData$2.node;
var Crown = createLucideIcon(__iconData$2);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/hammer.mjs
var __iconData$1 = {
	name: "hammer",
	size: 24,
	node: [
		["path", {
			d: "m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9",
			key: "1hayfq"
		}],
		["path", {
			d: "m18 15 4-4",
			key: "16gjal"
		}],
		["path", {
			d: "m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5",
			key: "15ts47"
		}]
	]
};
__iconData$1.node;
var Hammer = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/user.mjs
var __iconData = {
	name: "user",
	size: 24,
	node: [["path", {
		d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
		key: "975kel"
	}], ["circle", {
		cx: "12",
		cy: "7",
		r: "4",
		key: "17ys0d"
	}]]
};
__iconData.node;
var User = createLucideIcon(__iconData);
// src/routes/_app.sponsor.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var PRESET_TIERS = [
	{
		tier: "supporter",
		amount: 5,
		label: "Supporter",
		description: "Community backer badge",
		icon: "heart"
	},
	{
		tier: "patron",
		amount: 25,
		label: "Patron",
		description: "Patron badge on your profile",
		icon: "sparkles"
	},
	{
		tier: "builder",
		amount: 100,
		label: "Builder",
		description: "Builder badge and priority",
		icon: "hammer"
	},
	{
		tier: "sovereign",
		amount: 500,
		label: "Founding Sponsor",
		description: "Top-tier founding sponsor",
		icon: "crown"
	}
];
function badgeIcon(icon, size = 16) {
	const props = { size };
	switch (icon) {
		case "heart": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Heart, { ...props });
		case "sparkles": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { ...props });
		case "hammer": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hammer, { ...props });
		case "crown": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Crown, { ...props });
		default: return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Award, { ...props });
	}
}
function definitionFor(tier) {
	return Object.values(SPONSOR_BADGE_DEFINITIONS).find((entry) => entry.tier === tier) ?? SPONSOR_BADGE_DEFINITIONS.sponsor_supporter;
}
function TierChip({ tier, name }) {
	const definition = definitionFor(tier);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
		className: "inline-flex select-none items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs",
		style: {
			color: definition.color,
			borderColor: `${definition.color}55`,
			backgroundColor: `${definition.color}14`
		},
		title: definition.description,
		children: [badgeIcon(definition.icon, 13), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "truncate",
			children: name ?? definition.name
		})]
	});
}
function SponsorPage() {
	const { sponsors, badges, viewerName } = Route.useLoaderData();
	const [tab, setTab] = (0, import_react.useState)("sponsor");
	const [amountInput, setAmountInput] = (0, import_react.useState)("25");
	const [name, setName] = (0, import_react.useState)(viewerName ?? "");
	const [url, setUrl] = (0, import_react.useState)("");
	const [message, setMessage] = (0, import_react.useState)("");
	const [isPublic, setIsPublic] = (0, import_react.useState)(true);
	const [isAnonymous, setIsAnonymous] = (0, import_react.useState)(false);
	const [submitting, setSubmitting] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const amount = Number.parseFloat(amountInput) || 0;
	const resolvedBadge = resolveBadgeForAmount(amount);
	const onSubmit = async () => {
		if (submitting) return;
		if (amount < 1) {
			setError("Minimum sponsorship amount is $1.00 USD.");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			const result = await createSponsorshipCheckout({ data: {
				amountUsd: amount,
				tier: resolvedBadge?.tier ?? "supporter",
				sponsorName: name.trim() || null,
				sponsorUrl: url.trim() || null,
				sponsorMessage: message.trim() || null,
				isPublic,
				isAnonymous,
				method: "CRYPTO"
			} });
			if (result.ok) {
				window.location.assign(result.url);
				return;
			}
			setError(result.error);
		} catch {
			setError("Could not start sponsorship checkout. Please try again.");
		} finally {
			setSubmitting(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Heart, {
							size: 13,
							className: "fill-[var(--ob-primary)]"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Open source and independent" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl",
						children: "Sponsor Kylrix"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ob-text-muted)]",
						children: "Kylrix is open source and independently funded. Sponsorships pay for continuous development, security research, and the tools that keep your work private."
					}),
					badges.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex min-w-0 items-center gap-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, {
								size: 16,
								className: "shrink-0 text-[var(--ob-primary)]"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "block truncate text-xs font-medium text-[var(--ob-text-strong)]",
									children: "Your sponsor badges"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "block text-[11px] text-[var(--ob-text-subtle)]",
									children: "These appear on your public profile"
								})]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex flex-wrap gap-1.5",
							children: badges.map((badge) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TierChip, {
								tier: badge.tier,
								name: badge.name
							}, badge.id))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-6 flex gap-2 border-b border-[var(--ob-border)] pb-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setTab("sponsor"),
							className: `rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${tab === "sponsor" ? "border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]" : "border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"}`,
							children: "Become a sponsor"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setTab("wall"),
							className: `inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${tab === "wall" ? "border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]" : "border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"}`,
							children: ["Wall of sponsors", sponsors.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-full bg-[var(--ob-chip)] px-1.5 text-[10px] font-mono text-[var(--ob-text-muted)]",
								children: sponsors.length
							})]
						})]
					})
				]
			}),
			tab === "sponsor" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-8",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-6",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mb-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
								children: "Choose a sponsorship tier"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "grid grid-cols-2 gap-3 lg:grid-cols-4",
								children: PRESET_TIERS.map((preset) => {
									const definition = Object.values(SPONSOR_BADGE_DEFINITIONS).find((entry) => entry.tier === preset.tier);
									const selected = amount === preset.amount;
									return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => {
											setAmountInput(String(preset.amount));
											setError(null);
										},
										className: `rounded-xl border p-4 text-left transition-colors ${selected ? "border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10" : "border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:bg-[var(--ob-hover)]"}`,
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "mb-2 flex items-center justify-between",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]",
													style: { color: definition?.color },
													children: badgeIcon(preset.icon, 15)
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
													className: "font-mono text-sm font-semibold text-[var(--ob-text-strong)]",
													children: ["$", preset.amount]
												})]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "block text-xs font-medium text-[var(--ob-text-strong)]",
												children: preset.label
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "mt-0.5 block text-[11px] leading-snug text-[var(--ob-text-subtle)]",
												children: preset.description
											})
										]
									}, preset.tier);
								})
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mb-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
								children: "Payment method"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 opacity-55",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "mb-1.5 flex items-center justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "flex items-center gap-2 text-xs font-semibold text-[var(--ob-text-muted)]",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CreditCard, { size: 15 }), "Card"]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-[9px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
											children: "Unavailable"
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-[11px] leading-snug text-[var(--ob-text-subtle)]",
										children: "Crypto is the only method for sponsorships."
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-xl border border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10 p-4",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "mb-1.5 flex items-center justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "flex items-center gap-2 text-xs font-semibold text-[var(--ob-text-strong)]",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Coins, {
												size: 15,
												className: "text-[var(--ob-primary)]"
											}), "Crypto"]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-2 w-2 rounded-full bg-[var(--ob-primary)]" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-[11px] leading-snug text-[var(--ob-text-subtle)]",
										children: "BTC, ETH, USDT and more via BlockBee."
									})]
								})]
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-col justify-between gap-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:flex-row sm:items-center",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "block text-xs font-medium text-[var(--ob-text-strong)]",
									children: "Custom amount"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "block text-[11px] text-[var(--ob-text-subtle)]",
									children: "Any USD amount, $1 minimum"
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-mono text-sm text-[var(--ob-text-muted)]",
											children: "$"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											type: "number",
											min: 1,
											step: 1,
											value: amountInput,
											onChange: (event) => {
												setAmountInput(event.target.value);
												setError(null);
											},
											className: "w-28 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 font-mono text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-mono text-xs text-[var(--ob-text-muted)]",
											children: "USD"
										})
									]
								})]
							}),
							resolvedBadge && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
										children: "Badge"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TierChip, { tier: resolvedBadge.tier })]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "hidden text-[11px] text-[var(--ob-text-subtle)] sm:inline",
									children: resolvedBadge.description
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-4 border-t border-[var(--ob-border)] pt-5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
										children: "Recognition details"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "grid gap-4 sm:grid-cols-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "sponsor-name",
											className: "mb-1 block text-xs font-medium text-[var(--ob-text)]",
											children: "Display name"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "relative",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(User, {
												size: 14,
												className: "absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												id: "sponsor-name",
												type: "text",
												disabled: isAnonymous,
												value: name,
												onChange: (event) => setName(event.target.value),
												placeholder: viewerName ?? "Your name or handle",
												className: "w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)] disabled:opacity-40"
											})]
										})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "sponsor-url",
											className: "mb-1 block text-xs font-medium text-[var(--ob-text)]",
											children: "Website or social link"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "relative",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, {
												size: 14,
												className: "absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												id: "sponsor-url",
												type: "url",
												disabled: isAnonymous,
												value: url,
												onChange: (event) => setUrl(event.target.value),
												placeholder: "https://example.com",
												className: "w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)] disabled:opacity-40"
											})]
										})] })]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										htmlFor: "sponsor-message",
										className: "mb-1 block text-xs font-medium text-[var(--ob-text)]",
										children: "Public message"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "relative",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquare, {
											size: 14,
											className: "absolute left-3 top-3 text-[var(--ob-text-subtle)]"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
											id: "sponsor-message",
											rows: 2,
											value: message,
											onChange: (event) => setMessage(event.target.value),
											placeholder: "Keep up the great work on private, local-first software.",
											className: "w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
										})]
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex flex-col gap-3 sm:flex-row sm:gap-5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "flex cursor-pointer select-none items-center gap-2",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: isPublic && !isAnonymous,
												disabled: isAnonymous,
												onChange: (event) => setIsPublic(event.target.checked),
												className: "h-4 w-4 accent-[var(--ob-primary)]"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-xs text-[var(--ob-text-muted)]",
												children: "Show on the public wall"
											})]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "flex cursor-pointer select-none items-center gap-2",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: isAnonymous,
												onChange: (event) => {
													setIsAnonymous(event.target.checked);
													if (event.target.checked) setIsPublic(false);
												},
												className: "h-4 w-4 accent-[var(--ob-primary)]"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-xs text-[var(--ob-text-muted)]",
												children: "Stay anonymous"
											})]
										})]
									})
								]
							}),
							error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs text-[var(--ob-danger)]",
								children: error
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-col items-center justify-between gap-4 border-t border-[var(--ob-border)] pt-5 sm:flex-row",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[11px] leading-relaxed text-[var(--ob-text-subtle)]",
									children: "Processed by BlockBee (BTC, ETH, SOL, LTC, USDT, USDC). Sign in first if you want the badge attached to your profile."
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => void onSubmit(),
									disabled: submitting || amount < 1,
									className: "inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-6 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50 sm:w-auto",
									children: submitting ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
										size: 14,
										className: "animate-spin"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Opening checkout…" })] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["Sponsor with crypto · $", amount.toFixed(0)] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 14 })] })
								})]
							})
						]
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
					children: "Badge tiers"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4",
					children: Object.values(SPONSOR_BADGE_DEFINITIONS).map((definition) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col justify-between rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mb-2.5 flex items-center justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)]",
									style: { color: definition.color },
									children: badgeIcon(definition.icon, 15)
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-mono text-xs text-[var(--ob-text-subtle)]",
									children: [
										"$",
										definition.minAmountUsd,
										"+"
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h4", {
								className: "mb-1 text-sm font-medium text-[var(--ob-text-strong)]",
								children: definition.name
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs leading-relaxed text-[var(--ob-text-muted)]",
								children: definition.description
							})
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-4 border-t border-[var(--ob-border)] pt-3",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TierChip, { tier: definition.tier })
						})]
					}, definition.id))
				})] })]
			}),
			tab === "wall" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "text-lg font-medium text-[var(--ob-text-strong)]",
						children: "Wall of sponsors"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-text-muted)]",
						children: "People and organizations supporting Kylrix."
					})]
				}), sponsors.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "py-12 text-center",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Heart, {
							size: 30,
							className: "mx-auto mb-2 text-[var(--ob-text-subtle)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mb-3 text-xs text-[var(--ob-text-muted)]",
							children: "Be the first founding sponsor on the wall."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setTab("sponsor"),
							className: "rounded-lg bg-[var(--ob-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)]",
							children: "Become a sponsor"
						})
					]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid grid-cols-1 gap-3 sm:grid-cols-2",
					children: sponsors.map((sponsor) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col justify-between rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mb-2 flex items-center justify-between gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex min-w-0 items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "truncate text-sm font-medium text-[var(--ob-text-strong)]",
									children: sponsor.sponsorName || "Supporter"
								}), sponsor.sponsorUrl && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
									href: sponsor.sponsorUrl,
									target: "_blank",
									rel: "noreferrer noopener",
									className: "text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]",
									title: "Visit website",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ExternalLink, { size: 12 })
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TierChip, { tier: sponsor.tier })]
						}), sponsor.sponsorMessage && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "mb-3 text-xs italic leading-relaxed text-[var(--ob-text-muted)]",
							children: [
								"“",
								sponsor.sponsorMessage,
								"”"
							]
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between border-t border-[var(--ob-border)] pt-2 font-mono text-[10px] text-[var(--ob-text-subtle)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
								"$",
								sponsor.amount.toFixed(2),
								" USD"
							] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: sponsor.createdAt ? new Date(sponsor.createdAt).toLocaleDateString() : "" })]
						})]
					}, sponsor.id))
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-6 text-center text-[11px] text-[var(--ob-text-subtle)]",
				children: [
					"Prefer subscriptions?",
					" ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/pricing",
						className: "text-[var(--ob-primary)] hover:underline",
						children: "Compare plans"
					})
				]
			})
		]
	});
}
export { SponsorPage as component };
