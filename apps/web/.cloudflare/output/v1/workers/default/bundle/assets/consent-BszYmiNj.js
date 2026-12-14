import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { t as ChevronDown } from "./chevron-down-D3KnDly-.js";
import { A as Route, Ht as authClient, Qt as createLucideIcon, Ut as Logo, qt as ShieldCheck } from "./router-CiT7hlJn.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/chevron-up.mjs
var __iconData$2 = {
	name: "chevron-up",
	size: 24,
	node: [["path", {
		d: "m18 15-6-6-6 6",
		key: "153udz"
	}]]
};
__iconData$2.node;
var ChevronUp = createLucideIcon(__iconData$2);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/shield-x.mjs
var __iconData$1 = {
	name: "shield-x",
	size: 24,
	node: [
		["path", {
			d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
			key: "oel41y"
		}],
		["path", {
			d: "m14.5 9.5-5 5",
			key: "17q4r4"
		}],
		["path", {
			d: "m9.5 9.5 5 5",
			key: "18nt4w"
		}]
	],
	aliases: ["shield-close"]
};
__iconData$1.node;
var ShieldX = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/user-check.mjs
var __iconData = {
	name: "user-check",
	size: 24,
	node: [
		["path", {
			d: "m16 11 2 2 4-4",
			key: "9rsbq5"
		}],
		["path", {
			d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
			key: "1yyitq"
		}],
		["circle", {
			cx: "9",
			cy: "7",
			r: "4",
			key: "nufk8"
		}]
	]
};
__iconData.node;
var UserCheck = createLucideIcon(__iconData);
// src/routes/oauth/consent.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var LOCKED_SCOPES = /* @__PURE__ */ new Set([
	"openid",
	"profile",
	"email",
	"offline_access",
	"phone"
]);
var SCOPE_LABELS = {
	"notes:read": "Read your ideas",
	"notes:write": "Create and edit ideas",
	"goals:read": "Read your goals",
	"goals:write": "Create and edit goals",
	"forms:read": "Read your forms",
	"forms:write": "Create and edit forms",
	"events:read": "Read your events",
	"events:write": "Create and edit events",
	"flows:read": "Read your flows",
	"flows:write": "Create and edit flows",
	"flows:install": "Install flows",
	"vault:read": "Read vault item metadata",
	"vault:write": "Change vault items",
	"workspaces:read": "Read your workspaces",
	"workspaces:write": "Change your workspaces",
	"collaborators:read": "Read collaborators and invites",
	"collaborators:write": "Invite and remove collaborators",
	"chats:read": "Read chats",
	"chats:write": "Send chats",
	"agents:read": "Read agent sessions",
	"agents:write": "Write agent sessions",
	"tags:read": "Read tags",
	"tags:write": "Change tags",
	"pats:read": "List access tokens",
	"pats:write": "Create or revoke access tokens",
	"tools:execute": "Run tools on your behalf",
	"billing:read": "Read your plan and billing",
	"billing:write": "Create checkouts and change your plan"
};
function scopeLabel(scope) {
	if (scope === "openid" || scope === "profile") return "Confirm who you are";
	if (scope === "email") return "Share your email address";
	if (scope === "offline_access") return "Stay connected when you are away";
	if (scope === "phone") return "Share your phone number";
	return SCOPE_LABELS[scope] ?? scope.replace(/[:_]/g, " ");
}
function ConsentPage() {
	const search = Route.useSearch();
	const { data: session, isPending: sessionPending } = authClient.useSession();
	const clientId = search.client_id || search.clientId || "";
	const scopes = (0, import_react.useMemo)(() => (search.scope || "openid profile email").split(/\s+/).filter(Boolean), [search.scope]);
	const [loading, setLoading] = (0, import_react.useState)(true);
	const [acting, setActing] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [request, setRequest] = (0, import_react.useState)(null);
	const [selected, setSelected] = (0, import_react.useState)(scopes);
	const [showAllScopes, setShowAllScopes] = (0, import_react.useState)(false);
	const [app, setApp] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (sessionPending) return;
		setSelected(scopes);
	}, [scopes, sessionPending]);
	(0, import_react.useEffect)(() => {
		if (sessionPending) return;
		if (!clientId) {
			setError("This permission request is incomplete. Open it again from the app.");
			setLoading(false);
			return;
		}
		if (!session) {
			setLoading(false);
			return;
		}
		const job = { cancelled: false };
		setLoading(true);
		setError(null);
		(async () => {
			const meta = {
				name: "Unnamed app",
				tagline: "Connected app",
				logoUri: ""
			};
			try {
				const res = await fetch(`/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`, { credentials: "include" });
				if (res.ok) {
					const data = await res.json().catch(() => null);
					const name = data?.client_name || data?.name;
					const uri = data?.client_uri || data?.uri;
					const logo = data?.logo_uri || data?.icon;
					if (name) meta.name = String(name);
					if (uri) meta.tagline = String(uri);
					if (logo) meta.logoUri = String(logo);
				}
			} catch {}
			if (job.cancelled) return;
			setApp(meta);
			setRequest({
				clientId,
				scopes
			});
			setSelected(scopes);
			setLoading(false);
		})();
		return () => {
			job.cancelled = true;
		};
	}, [
		clientId,
		scopes,
		session,
		sessionPending
	]);
	const toggleScope = (scope) => {
		if (LOCKED_SCOPES.has(scope)) return;
		setSelected((prev) => prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]);
	};
	const submitConsent = async (accept, scope) => {
		setActing(true);
		setError(null);
		try {
			const res = await fetch("/api/auth/oauth2/consent", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					accept,
					...scope ? { scope } : {},
					oauth_query: window.location.search
				})
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data?.message || data?.error_description || "Consent processing failed");
			const redirect = data?.redirect_uri || data?.redirectUrl || data?.url;
			if (redirect) {
				window.location.assign(redirect);
				return;
			}
			throw new Error(data?.message || data?.error_description || "Consent processing failed");
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not process this request");
			setActing(false);
		}
	};
	const approve = async () => {
		const locked = scopes.filter((scope) => LOCKED_SCOPES.has(scope));
		const optional = selected.filter((scope) => !LOCKED_SCOPES.has(scope));
		await submitConsent(true, Array.from(/* @__PURE__ */ new Set([...locked, ...optional])).join(" "));
	};
	const appName = app?.name.trim() || "this app";
	const primaryScopes = scopes.slice(0, 6);
	const visibleScopes = showAllScopes ? scopes : primaryScopes;
	const hasMoreScopes = scopes.length > primaryScopes.length;
	const accountLabel = session?.user.name || session?.user.email || "";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-md rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex items-center justify-between",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
						size: 24,
						to: "/"
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-text-subtle)]",
					children: "Sign in with Kylrix"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
					className: "mt-1 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
					children: [
						"Allow ",
						appName,
						"?"
					]
				}),
				app?.tagline ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-1 break-words text-sm text-[var(--ob-text-muted)]",
					children: app.tagline
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-1 text-sm text-[var(--ob-text-muted)]",
					children: "This app wants permission to use your Kylrix account."
				}),
				app?.logoUri ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
					src: app.logoUri,
					alt: "",
					className: "mt-4 h-14 w-14 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] object-cover"
				}) : null,
				loading || sessionPending ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-center gap-2 py-10 text-sm text-[var(--ob-text-muted)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
						size: 18,
						className: "animate-spin"
					}), "Loading request…"]
				}) : !session ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-5 space-y-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-[var(--ob-text-muted)]",
						children: "Sign in to continue. You will return here to review permissions."
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "w-full rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)]" })]
				}) : error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-5 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-4 py-3 text-sm text-[var(--ob-danger)]",
					children: error
				}) : request ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-5 flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex min-w-0 items-center gap-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-primary)]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserCheck, { size: 15 })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "block text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
									children: "Signed in as"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "block truncate text-xs font-semibold text-[var(--ob-text-strong)]",
									children: accountLabel || "Your account"
								})]
							})]
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 space-y-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
									children: "Permissions"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-[10px] text-[var(--ob-text-subtle)]",
									children: [request.scopes.length, " requested"]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
								className: "space-y-2",
								children: visibleScopes.map((scope) => {
									const locked = LOCKED_SCOPES.has(scope);
									const on = selected.includes(scope);
									return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
										className: `flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 ${on ? "border-[var(--ob-primary)]/40 bg-[var(--ob-chip)]" : "border-[var(--ob-border)] bg-[var(--ob-canvas)]"} ${locked ? "cursor-default opacity-90" : ""}`,
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											type: "checkbox",
											className: "mt-1 accent-[var(--ob-primary)]",
											checked: on,
											disabled: locked || acting,
											onChange: () => toggleScope(scope)
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "min-w-0",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "block text-sm font-medium text-[var(--ob-text-strong)]",
												children: scopeLabel(scope)
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "block font-mono text-[11px] text-[var(--ob-text-subtle)]",
												children: scope
											})]
										})]
									}) }, scope);
								})
							}),
							hasMoreScopes && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setShowAllScopes((value) => !value),
								"aria-expanded": showAllScopes,
								className: "inline-flex items-center gap-1.5 px-1 py-1 text-xs font-semibold text-[var(--ob-primary)] hover:underline",
								children: showAllScopes ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: ["Show fewer permissions", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronUp, { size: 14 })] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
									"Show all ",
									scopes.length,
									" permissions",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronDown, { size: 14 })
								] })
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-5 grid grid-cols-2 gap-2.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: acting,
							onClick: () => void submitConsent(false),
							className: "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] py-2.5 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-40",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldX, { size: 16 }), "Deny"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: acting || selected.length === 0,
							onClick: () => void approve(),
							className: "inline-flex min-w-0 items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, {
								size: 16,
								className: "shrink-0"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "min-w-0 truncate",
								children: ["Allow ", appName]
							})]
						})]
					})
				] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-6 text-center text-sm text-[var(--ob-text-muted)]",
					children: "Nothing to review."
				})
			]
		})
	});
}
export { ConsentPage as component };
