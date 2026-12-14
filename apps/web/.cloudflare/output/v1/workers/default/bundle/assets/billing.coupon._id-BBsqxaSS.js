import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Bt as useLoginDrawer, Qt as createLucideIcon, Ut as Logo, en as useNavigate, qt as ShieldCheck, s as Route } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as ArrowRight } from "./arrow-right-XADueLcG.js";
import { t as CircleCheck } from "./circle-check-BSJ-k3zU.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { t as Sparkles } from "./sparkles-jncxrpCa.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as claimCoupon } from "./coupons-B2wHE9Jh.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/circle-exclamation-point.mjs
var __iconData$1 = {
	name: "circle-exclamation-point",
	size: 24,
	node: [
		["circle", {
			cx: "12",
			cy: "12",
			r: "10",
			key: "1mglay"
		}],
		["line", {
			x1: "12",
			x2: "12",
			y1: "8",
			y2: "12",
			key: "1pkeuh"
		}],
		["line", {
			x1: "12",
			x2: "12.01",
			y1: "16",
			y2: "16",
			key: "4dfq90"
		}]
	],
	aliases: ["alert-circle", "circle-alert"]
};
__iconData$1.node;
var CircleExclamationPoint = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/ticket.mjs
var __iconData = {
	name: "ticket",
	size: 24,
	node: [
		["path", {
			d: "M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z",
			key: "qn84l0"
		}],
		["path", {
			d: "M13 5v2",
			key: "dyzc3o"
		}],
		["path", {
			d: "M13 17v2",
			key: "1ont0d"
		}],
		["path", {
			d: "M13 11v2",
			key: "1wjjxi"
		}]
	]
};
__iconData.node;
var Ticket = createLucideIcon(__iconData);
// src/routes/billing.coupon.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function formatFriendlyError(raw) {
	const message = raw.toLowerCase();
	if (message.includes("not found") || message.includes("no pass code")) return "This pass code could not be found. Check the link or try another code.";
	if (message.includes("no longer valid") || message.includes("expired") || message.includes("depleted") || message.includes("revoked")) return "This pass has expired or is no longer active.";
	if (message.includes("limit reached")) return "This pass has already reached its maximum redemptions.";
	if (message.includes("reserved") || message.includes("another account")) return "This pass is reserved for a specific account.";
	if (message.includes("authentication")) return "Please sign in to claim this pass.";
	return "This pass is currently unavailable. Verify the link or try another code.";
}
function CouponPage() {
	const { id } = Route.useParams();
	const { user, coupon } = Route.useLoaderData();
	const { open: openLogin } = useLoginDrawer();
	const navigate = useNavigate();
	const [attempt, setAttempt] = (0, import_react.useState)(id);
	const [claiming, setClaiming] = (0, import_react.useState)(false);
	const [customError, setCustomError] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (!user) openLogin();
	}, [user, openLogin]);
	const offer = coupon && coupon.ok ? coupon : null;
	const initialState = !user ? "signed-out" : coupon === null ? "error" : coupon.ok ? coupon.alreadyClaimed ? "claimed" : "ready" : "error";
	const state = customError ? "error" : initialState;
	const errorMessage = customError ?? (coupon && !coupon.ok ? formatFriendlyError(coupon.error) : "");
	const onClaim = async () => {
		if (!offer || claiming) return;
		setClaiming(true);
		setCustomError(null);
		try {
			const result = await claimCoupon({ data: { couponId: offer.couponId } });
			if (!result.ok) {
				setCustomError(formatFriendlyError(result.error));
				return;
			}
			if (result.requiresPayment) {
				await navigate({
					to: "/billing/checkout",
					search: {
						planId: result.planId,
						months: String(result.months),
						couponId: result.couponId
					}
				});
				return;
			}
			await navigate({ to: "/billing/success" });
		} catch {
			setCustomError("We could not reach the billing service. Please try again.");
		} finally {
			setClaiming(false);
		}
	};
	const tryAnother = () => {
		const next = attempt.trim();
		if (!next) return;
		setCustomError(null);
		navigate({
			to: "/billing/coupon/$id",
			params: { id: next }
		});
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, { size: 28 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/settings",
					className: "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 13 }), "Settings"]
				})]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:px-6",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center sm:p-8",
				children: [
					state === "signed-out" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col items-center gap-4 py-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-primary)]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ticket, { size: 26 })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-text-subtle)]",
									children: "Kylrix access pass"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
									children: "Sign in to claim"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "mt-1 text-xs text-[var(--ob-text-muted)]",
									children: [
										"Link pass ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-mono text-[var(--ob-text)]",
											children: id
										}),
										" to your account."
									]
								})
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {
								label: "Sign in to redeem",
								className: "inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
							})
						]
					}),
					state === "ready" && offer && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col items-center gap-5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-primary)]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { size: 26 })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: `text-[10px] font-semibold uppercase tracking-[0.2em] ${offer.isLifetime ? "text-[var(--ob-warning,var(--ob-primary))]" : "text-[var(--ob-success)]"}`,
									children: offer.isLifetime ? "Lifetime access" : "Valid pass"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
									children: offer.isLifetime ? "Lifetime access pass" : offer.discountPercent >= 100 ? "Free access pass" : `${offer.discountPercent}% off`
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-1 text-xs text-[var(--ob-text-muted)]",
									children: offer.isLifetime ? "Claim permanent access with no renewals." : offer.discountPercent >= 100 ? `Claim ${offer.months} month${offer.months > 1 ? "s" : ""} of paid access for free.` : `Apply ${offer.discountPercent}% off your ${offer.planId.replace("_MONTH", "").replace("_YEAR", "").toLowerCase()} plan.`
								})
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-left",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
										label: "Discount",
										value: offer.discountPercent >= 100 ? "100% free" : `${offer.discountPercent}% off`,
										accent: true
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
										label: "Duration",
										value: offer.isLifetime ? "Permanent" : `${offer.months} month${offer.months > 1 ? "s" : ""}`
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
										label: "Plan",
										value: offer.planId.replace(/_/g, " "),
										last: true
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => void onClaim(),
								disabled: claiming,
								className: "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60",
								children: [
									claiming ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
										size: 14,
										className: "animate-spin"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 14 }),
									claiming ? "Applying pass…" : offer.discountPercent >= 100 ? "Redeem pass" : "Apply to checkout",
									!claiming && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 14 })
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/settings",
								className: "text-[11px] text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]",
								children: "Cancel and return to settings"
							})
						]
					}),
					state === "claimed" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col items-center gap-5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-[var(--ob-success)]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { size: 26 })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-success)]",
									children: "Pass active"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
									children: "Already applied"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-1 text-xs text-[var(--ob-text-muted)]",
									children: "This pass is already linked to your account. Paid features are unlocked."
								})
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
								to: "/billing/success",
								className: "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90",
								children: ["View subscription", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 14 })]
							})
						]
					}),
					state === "error" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col items-center gap-5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-warning,var(--ob-border))] bg-[var(--ob-canvas)] text-[var(--ob-warning,var(--ob-text-muted))]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleExclamationPoint, { size: 26 })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-text-subtle)]",
									children: "Pass status"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
									children: "Pass unavailable"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-1 text-xs leading-5 text-[var(--ob-text-muted)]",
									children: errorMessage || "This pass is no longer active."
								})
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-left",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									htmlFor: "coupon-code",
									className: "block text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
									children: "Try another pass code"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-2 flex gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										id: "coupon-code",
										type: "text",
										value: attempt,
										onChange: (event) => setAttempt(event.target.value),
										onKeyDown: (event) => {
											if (event.key === "Enter") tryAnother();
										},
										placeholder: "Enter code",
										className: "h-9 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 font-mono text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: tryAnother,
										disabled: !attempt.trim(),
										className: "inline-flex h-9 items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40",
										children: "Verify"
									})]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/settings",
								className: "inline-flex h-10 w-full items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]",
								children: "Return to settings"
							})
						]
					})
				]
			})
		})]
	});
}
function Row({ label, value, accent = false, last = false }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: `flex items-center justify-between py-1.5 ${last ? "" : "border-b border-[var(--ob-border)]"}`,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "text-xs text-[var(--ob-text-muted)]",
			children: label
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: `font-mono text-xs font-semibold ${accent ? "text-[var(--ob-success)]" : "text-[var(--ob-text-strong)]"}`,
			children: value
		})]
	});
}
export { CouponPage as component };
