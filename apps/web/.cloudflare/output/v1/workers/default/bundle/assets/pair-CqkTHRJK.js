import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Jt as KeyRound, Ot as Route, Qt as createLucideIcon, et as approvePairing, qt as ShieldCheck, tt as verifyPairing } from "./router-CiT7hlJn.js";
import { t as CircleCheck } from "./circle-check-BSJ-k3zU.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/laptop.mjs
var __iconData$1 = {
	name: "laptop",
	size: 24,
	node: [["path", {
		d: "M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z",
		key: "1pdavp"
	}], ["path", {
		d: "M20.054 15.987H3.946",
		key: "14rxg9"
	}]]
};
__iconData$1.node;
var Laptop = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/shield-exclamation-point.mjs
var __iconData = {
	name: "shield-exclamation-point",
	size: 24,
	node: [
		["path", {
			d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
			key: "oel41y"
		}],
		["path", {
			d: "M12 8v4",
			key: "1got3b"
		}],
		["path", {
			d: "M12 16h.01",
			key: "1drbdi"
		}]
	],
	aliases: ["shield-alert"]
};
__iconData.node;
var ShieldExclamationPoint = createLucideIcon(__iconData);
// src/routes/pair.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function PairPage() {
	const { signedIn } = Route.useLoaderData();
	const { code: initialCode } = Route.useSearch();
	const [code, setCode] = (0, import_react.useState)((initialCode ?? "").toUpperCase());
	const [session, setSession] = (0, import_react.useState)(null);
	const [loading, setLoading] = (0, import_react.useState)(false);
	const [deciding, setDeciding] = (0, import_react.useState)(false);
	const [done, setDone] = (0, import_react.useState)(null);
	const [error, setError] = (0, import_react.useState)(null);
	const lookup = async (raw) => {
		const clean = raw.trim().toUpperCase();
		if (!clean) return;
		setLoading(true);
		setError(null);
		try {
			const found = await verifyPairing({ data: { code: clean } });
			if (found) setSession(found);
			else {
				setSession(null);
				setError("Pairing code not found or expired.");
			}
		} catch {
			setError("Could not verify that pairing code.");
		} finally {
			setLoading(false);
		}
	};
	(0, import_react.useEffect)(() => {
		if (!initialCode) return;
		let active = true;
		setLoading(true);
		verifyPairing({ data: { code: initialCode } }).then((found) => {
			if (!active) return;
			if (found) setSession(found);
			else setError("Pairing code not found or expired.");
		}).catch(() => {
			if (active) setError("Could not verify that pairing code.");
		}).finally(() => {
			if (active) setLoading(false);
		});
		return () => {
			active = false;
		};
	}, [initialCode]);
	const decide = async (action) => {
		if (deciding) return;
		if (action === "approve" && !signedIn) {
			setError("Sign in on this browser first, then approve again.");
			return;
		}
		setDeciding(true);
		setError(null);
		try {
			await approvePairing({ data: {
				code,
				action
			} });
			setDone(action === "approve" ? "approved" : "denied");
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Authorization failed.");
		} finally {
			setDeciding(false);
		}
	};
	const allScopes = session && (session.requestedScopes.length === 0 || session.requestedScopes.length >= 20);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-md rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 shadow-xl sm:p-8",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2 text-center",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-primary)]",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, { size: 24 })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
							className: "text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
							children: "Authorize client pairing"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-[var(--ob-text-muted)]",
							children: "Connect a CLI, self-hosted node, or companion app to your Kylrix account."
						})
					]
				}),
				done ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-8 space-y-3 text-center",
					children: [done === "approved" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, {
							size: 44,
							className: "mx-auto text-[var(--ob-primary)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-semibold text-[var(--ob-text-strong)]",
							children: "Client authorized"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-[var(--ob-text-muted)]",
							children: "The client received its access token and can continue. You can close this window."
						})
					] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldExclamationPoint, {
							size: 44,
							className: "mx-auto text-[var(--ob-danger)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-semibold text-[var(--ob-text-strong)]",
							children: "Pairing denied"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-[var(--ob-text-muted)]",
							children: "The client was not authorized to access your account."
						})
					] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/",
						className: "mt-2 inline-flex rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: "Back to Kylrix"
					})]
				}) : !session ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: (event) => {
						event.preventDefault();
						lookup(code);
					},
					className: "mt-8 space-y-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							htmlFor: "pairing-code",
							className: "mb-1.5 block text-xs font-medium text-[var(--ob-text-muted)]",
							children: "Enter your 8-character pairing code"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							id: "pairing-code",
							value: code,
							onChange: (event) => setCode(event.target.value.toUpperCase()),
							placeholder: "XXXX-XXXX",
							maxLength: 9,
							autoComplete: "one-time-code",
							className: "w-full rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3 text-center font-mono text-xl uppercase tracking-widest text-[var(--ob-text-strong)] outline-none focus:border-[var(--ob-primary)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1.5 text-center text-[10px] text-[var(--ob-text-subtle)]",
							children: "Shown in your terminal, self-hosted sync screen, or app."
						})
					] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "submit",
						disabled: loading || !code.trim(),
						className: "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40",
						children: [loading ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
							size: 16,
							className: "animate-spin"
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 16 }), loading ? "Verifying code…" : "Continue"]
					})]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-8 space-y-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-text-muted)]",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Laptop, { size: 19 })
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0 flex-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
										className: "truncate text-sm font-semibold text-[var(--ob-text-strong)]",
										children: session.clientName
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-[11px] capitalize text-[var(--ob-text-subtle)]",
										children: session.clientType.replace(/_/g, " ")
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
									children: session.status
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "block text-[11px] font-medium text-[var(--ob-text-muted)]",
								children: "Requested capabilities"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3",
								children: allScopes ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-lg bg-[var(--ob-chip)] px-2.5 py-1 text-[10px] font-semibold text-[var(--ob-text-strong)]",
									children: "Full account and workspace access"
								}) : session.requestedScopes.map((scope) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded bg-[var(--ob-chip)] px-2 py-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]",
									children: scope
								}, scope))
							})]
						}),
						signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-2 text-center text-[11px] text-[var(--ob-text-subtle)]",
							children: "You are signed in and authorizing this client."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {
							label: "Not signed in. Sign in to authorize this client.",
							className: "block w-full rounded-xl border border-[var(--ob-warning,var(--ob-border))] bg-[var(--ob-chip)] p-2 text-center text-[11px] font-medium text-[var(--ob-text-strong)] hover:opacity-90"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: deciding,
								onClick: () => void decide("deny"),
								className: "flex-1 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft,var(--ob-chip))] py-2.5 text-center text-xs font-semibold text-[var(--ob-danger)] transition-opacity hover:opacity-90 disabled:opacity-40",
								children: "Deny"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								disabled: deciding,
								onClick: () => void decide("approve"),
								className: "inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] py-2.5 text-center text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40",
								children: [deciding ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
									size: 14,
									className: "animate-spin"
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 14 }), deciding ? "Authorizing…" : "Authorize"]
							})]
						})
					]
				}),
				error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 text-center text-xs text-[var(--ob-danger)]",
					children: error
				})
			]
		})
	});
}
export { PairPage as component };
