import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $ as Route, $t as Link, Bt as useLoginDrawer, Qt as createLucideIcon, Ut as Logo, jt as startCheckout, qt as ShieldCheck } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as CreditCard } from "./credit-card-BRkowoM8.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/bitcoin.mjs
var __iconData = {
	name: "bitcoin",
	size: 24,
	node: [["path", {
		d: "M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727",
		key: "yr8idg"
	}]]
};
__iconData.node;
var Bitcoin = createLucideIcon(__iconData);
// src/routes/billing.checkout.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function ledgerFromPlanId(planId) {
	return (planId ?? "PRO").toUpperCase().replace(/_MONTH$/, "").replace(/_YEAR$/, "");
}
function priceFor(priceUsd, months, method) {
	const yearlyUnits = method === "CARD" ? 10.5 : 10;
	if (months >= 12) {
		const years = Math.floor(months / 12);
		const remaining = months % 12;
		return Math.round((years * yearlyUnits * priceUsd + remaining * priceUsd) * 100) / 100;
	}
	return Math.round(priceUsd * Math.max(1, months) * 100) / 100;
}
function BillingCheckoutPage() {
	const { user, options, coupon } = Route.useLoaderData();
	const search = Route.useSearch();
	const { open: openLogin } = useLoginDrawer();
	const appliedCoupon = coupon && coupon.ok ? coupon : null;
	const couponError = coupon && !coupon.ok ? coupon.error : null;
	const requestedMethod = search.method === "CARD" ? "CARD" : search.method === "CRYPTO" ? "CRYPTO" : null;
	const availableMethods = options.methods.map((method) => method.id);
	const initialMethod = requestedMethod && availableMethods.includes(requestedMethod) ? requestedMethod : availableMethods[0] ?? null;
	const couponMonths = appliedCoupon ? Math.min(appliedCoupon.months, 36) : null;
	const requestedMonths = couponMonths ?? Number.parseInt(search.months ?? "", 10);
	const [months, setMonths] = (0, import_react.useState)(couponMonths ?? (requestedMonths >= 12 ? 12 : 1));
	const [method, setMethod] = (0, import_react.useState)(initialMethod);
	const [error, setError] = (0, import_react.useState)(null);
	const [starting, setStarting] = (0, import_react.useState)(false);
	const ledgerKey = appliedCoupon ? appliedCoupon.planId.replace(/_MONTH$/, "").replace(/_YEAR$/, "") : ledgerFromPlanId(search.planId);
	const plan = options.plans.find((entry) => entry.ledgerKey === ledgerKey && entry.priceUsd > 0) ?? options.plans.find((entry) => entry.priceUsd > 0);
	if (!options.enabled || !plan) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BillingShell, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-lg font-semibold text-[var(--ob-text-strong)]",
				children: "Checkout isn't available here"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-[var(--ob-text-muted)]",
				children: "This deployment doesn't sell plans. Everything in the free tier still works."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/pricing",
				className: "mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-[var(--ob-border)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]",
				children: "Back to pricing"
			})
		]
	}) });
	if (!user) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BillingShell, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-[var(--ob-primary)]",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 24 })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "mt-4 text-lg font-semibold text-[var(--ob-text-strong)]",
				children: "Sign in to continue checkout"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-[var(--ob-text-muted)]",
				children: "Plans are tied to your account so they follow you across devices. Your local work stays on this device either way."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {
				label: "Sign in to continue",
				className: "mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/pricing",
				className: "mt-3 inline-block text-[11px] text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]",
				children: "Back to pricing"
			})
		]
	}) });
	if (couponError) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BillingShell, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-lg font-semibold text-[var(--ob-text-strong)]",
				children: "This pass can't be applied"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-[var(--ob-text-muted)]",
				children: couponError
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/pricing",
				className: "mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-[var(--ob-border)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]",
				children: "Back to pricing"
			})
		]
	}) });
	const onContinue = async () => {
		if (!method || starting) return;
		setStarting(true);
		setError(null);
		try {
			const result = await startCheckout({ data: {
				planId: `${plan.ledgerKey}_${months >= 12 ? "YEAR" : "MONTH"}`,
				method,
				months,
				countryCode: "US",
				couponId: search.couponId ?? null,
				giftRecipientId: search.giftRecipientId ?? null,
				giftRecipientName: search.giftRecipientName ?? null,
				giftMessage: search.giftMessage ?? null
			} });
			if (result.ok) {
				window.location.assign(result.url);
				return;
			}
			if (result.authRequired) openLogin();
			setError(result.error);
		} catch {
			setError("Could not reach the payment provider. Please try again.");
		} finally {
			setStarting(false);
		}
	};
	const effectiveMonths = method === "CARD" ? months >= 12 ? 12 : 1 : months;
	const baseTotal = method ? priceFor(plan.priceUsd, effectiveMonths, method) : plan.priceUsd * effectiveMonths;
	const discountPercent = appliedCoupon?.discountPercent ?? 0;
	const total = Math.round(baseTotal * (1 - discountPercent / 100) * 100) / 100;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BillingShell, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]",
						children: search.giftRecipientId ? "Gift checkout" : "Checkout"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
						className: "mt-2 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: [plan.name, " plan"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-1 text-xs text-[var(--ob-text-muted)]",
						children: plan.description
					})
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "rounded-full border border-[var(--ob-border)] px-3 py-1 text-[11px] font-medium text-[var(--ob-text-muted)]",
					children: [
						"$",
						plan.priceUsd,
						"/mo"
					]
				})]
			}),
			search.giftRecipientId && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]",
				children: [
					"This is a gift for ",
					search.giftRecipientName || search.giftRecipientId,
					".",
					search.giftMessage ? ` Message: “${search.giftMessage}”` : ""
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-6 space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mb-2 text-xs font-semibold text-[var(--ob-text-strong)]",
						children: "Billing period"
					}), appliedCoupon ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs text-[var(--ob-text-muted)]",
						children: [
							"Duration is fixed by your pass:",
							" ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "font-semibold text-[var(--ob-text-strong)]",
								children: [
									effectiveMonths,
									" month",
									effectiveMonths > 1 ? "s" : ""
								]
							}),
							appliedCoupon.isLifetime ? " (lifetime access)" : "",
							"."
						]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid grid-cols-2 gap-2",
						children: [1, 12].map((option) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setMonths(option),
							className: `rounded-xl border px-3 py-2.5 text-left transition-colors ${months === option ? "border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10" : "border-[var(--ob-border)] hover:bg-[var(--ob-hover)]"}`,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "block text-xs font-semibold text-[var(--ob-text-strong)]",
								children: option === 1 ? "Monthly" : "Yearly"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "mt-0.5 block text-[10px] text-[var(--ob-text-subtle)]",
								children: option === 1 ? "Cancel any time" : "2 months free on crypto"
							})]
						}, option))
					})] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mb-2 text-xs font-semibold text-[var(--ob-text-strong)]",
						children: "Payment method"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid gap-2 sm:grid-cols-2",
						children: options.methods.map((option) => {
							const active = method === option.id;
							const Icon = option.id === "CARD" ? CreditCard : Bitcoin;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setMethod(option.id),
								className: `flex items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${active ? "border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10" : "border-[var(--ob-border)] hover:bg-[var(--ob-hover)]"}`,
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, {
										size: 16,
										className: "mt-0.5 shrink-0 text-[var(--ob-primary)]"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "block text-xs font-semibold text-[var(--ob-text-strong)]",
										children: option.label
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "mt-0.5 block text-[10px] leading-4 text-[var(--ob-text-subtle)]",
										children: option.description
									})] }),
									active && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
										size: 14,
										className: "ml-auto shrink-0 text-[var(--ob-primary)]"
									})
								]
							}, option.id);
						})
					})] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between text-xs text-[var(--ob-text-muted)]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
									plan.name,
									" · ",
									effectiveMonths,
									" month",
									effectiveMonths > 1 ? "s" : ""
								] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
									"$",
									plan.priceUsd,
									" / month"
								] })]
							}),
							appliedCoupon && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-2 flex items-center justify-between text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-[var(--ob-text-muted)]",
									children: [
										"Pass discount (",
										discountPercent,
										"%)"
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-mono text-xs font-semibold text-[var(--ob-success)]",
									children: ["-$", (Math.round((baseTotal - total) * 100) / 100).toFixed(2)]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-2 flex items-center justify-between border-t border-[var(--ob-border)] pt-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-xs font-semibold text-[var(--ob-text-strong)]",
									children: "Total due today"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-mono text-base font-semibold text-[var(--ob-text-strong)]",
									children: ["$", total.toFixed(2)]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mt-2 text-[10px] leading-4 text-[var(--ob-text-subtle)]",
								children: "Prices in USD. Paid plans unlock higher API limits, teams, and AI features right after payment confirms."
							})
						]
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void onContinue(),
						disabled: !method || starting,
						className: "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60",
						children: [starting ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
							size: 14,
							className: "animate-spin"
						}) : null, starting ? "Opening secure checkout…" : appliedCoupon && discountPercent >= 100 ? "Claim pass and activate" : "Continue to secure checkout"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "flex items-center justify-center gap-1.5 text-[10px] text-[var(--ob-text-subtle)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 11 }), "Payment is handled by the selected provider. Kylrix never sees your card details."]
					})
				]
			})
		]
	}) });
}
function BillingShell({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, { size: 28 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/pricing",
					className: "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 13 }), "Pricing"]
				})]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-lg px-4 py-10 sm:px-6",
			children
		})]
	});
}
export { BillingCheckoutPage as component };
