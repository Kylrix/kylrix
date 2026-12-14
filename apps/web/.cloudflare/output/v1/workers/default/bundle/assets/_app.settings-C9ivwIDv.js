import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Gt as X, Ht as authClient, Jt as KeyRound, Lt as readCache, Mt as exportAccountData, Nt as importAccountData, Qt as createLucideIcon, St as cancelMyScheduledJob, Xt as FingerprintPattern, _t as Route, bt as unlinkIdentity, xt as updateProfileDetails, yt as revokeAuthorizedApp } from "./router-CiT7hlJn.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { a as Moon, i as Sun, n as readThemeChoice, o as Monitor, s as LogOut, t as applyTheme } from "./theme-D1k2Zb0Z.js";
import { t as MessageCircle } from "./message-circle-Dho9-ovQ.js";
import { t as Send } from "./send-nBeO0MgR.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { o as listLocalEvents } from "./event-store-C7-DFRe1.js";
import { o as listLocalFlows } from "./flow-store-CoCB7LCl.js";
import { o as listLocalForms } from "./form-store-Cwdiv9KQ.js";
import { o as listLocalGoals } from "./goal-store-DE-GFI9-.js";
import { o as listLocalIdeas } from "./idea-store-C9XxU26S.js";
import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { On as revokeToken, Tn as listTokens, xn as createToken } from "./api-v1-zb3c3I23.js";
import { a as deleteWorkspace, l as leaveWorkspace, m as updateWorkspace, o as getWorkspaceInvite, p as removeWorkspaceMember, t as addWorkspaceMember, u as listWorkspaceMembers } from "./workspaces-H5fRHDT-.js";
import { a as initializeTelegramConnection, n as disconnectTelegram, r as getTelegramStatus } from "./telegram-CbeQk7h2.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/app-window.mjs
var __iconData$4 = {
	name: "app-window",
	size: 24,
	node: [
		["rect", {
			x: "2",
			y: "4",
			width: "20",
			height: "16",
			rx: "2",
			key: "izxlao"
		}],
		["path", {
			d: "M14 4v4",
			key: "o72zus"
		}],
		["path", {
			d: "M18 4v4",
			key: "3b56o8"
		}],
		["path", {
			d: "M2 8h20",
			key: "d11cs7"
		}]
	]
};
__iconData$4.node;
var AppWindow = createLucideIcon(__iconData$4);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/bell-ring.mjs
var __iconData$3 = {
	name: "bell-ring",
	size: 24,
	node: [
		["path", {
			d: "M10.268 21a2 2 0 0 0 3.464 0",
			key: "vwvbt9"
		}],
		["path", {
			d: "M22 8c0-2.3-.8-4.3-2-6",
			key: "5bb3ad"
		}],
		["path", {
			d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326",
			key: "11g9vi"
		}],
		["path", {
			d: "M4 2C2.8 3.7 2 5.7 2 8",
			key: "tap9e0"
		}]
	]
};
__iconData$3.node;
var BellRing = createLucideIcon(__iconData$3);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/download.mjs
var __iconData$2 = {
	name: "download",
	size: 24,
	node: [
		["path", {
			d: "M12 15V3",
			key: "m9g1x1"
		}],
		["path", {
			d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
			key: "ih7n3h"
		}],
		["path", {
			d: "m7 10 5 5 5-5",
			key: "brsn70"
		}]
	]
};
__iconData$2.node;
var Download = createLucideIcon(__iconData$2);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/upload.mjs
var __iconData$1 = {
	name: "upload",
	size: 24,
	node: [
		["path", {
			d: "M12 3v12",
			key: "1x0j5s"
		}],
		["path", {
			d: "m17 8-5-5-5 5",
			key: "7q97r8"
		}],
		["path", {
			d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
			key: "ih7n3h"
		}]
	]
};
__iconData$1.node;
var Upload = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/user-plus.mjs
var __iconData = {
	name: "user-plus",
	size: 24,
	node: [
		["path", {
			d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
			key: "1yyitq"
		}],
		["circle", {
			cx: "9",
			cy: "7",
			r: "4",
			key: "nufk8"
		}],
		["line", {
			x1: "19",
			x2: "19",
			y1: "8",
			y2: "14",
			key: "1bvyxn"
		}],
		["line", {
			x1: "22",
			x2: "16",
			y1: "11",
			y2: "11",
			key: "1shjgl"
		}]
	]
};
__iconData.node;
var UserPlus = createLucideIcon(__iconData);
// src/server/security.ts
var import_react = /* @__PURE__ */ __toESM(require_react());
var listActiveSessions = createServerFn({ method: "GET" }).handler(createSsrRpc("acd11dbaa85bc10765b9b82754e82147467fdd3b1ee860d5684d7cc4017ed53f"));
var revokeActiveSession = createServerFn({ method: "POST" }).validator((input) => ({ sessionId: String(input.sessionId) })).handler(createSsrRpc("c8681ee55f4b68e7556fe00379f3a5d42bdebb415765545b044f6fd01e5bf731"));
var revokeOtherSessions = createServerFn({ method: "POST" }).handler(createSsrRpc("682d1ce418eef540ea4c79afe2aea0308b2592cce017ca024b703cea346f78f4"));
var changeAccountPassword = createServerFn({ method: "POST" }).validator((input) => ({
	currentPassword: String(input.currentPassword),
	newPassword: String(input.newPassword)
})).handler(createSsrRpc("71d03bbd67aba7351405ef91aeae615979a6d44e018bd0ade728fa16ce90fe14"));
// src/routes/_app.settings.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function downloadJson(payload, filename) {
	const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	URL.revokeObjectURL(url);
}
var THEME_OPTIONS = [
	{
		value: "system",
		label: "System",
		icon: Monitor
	},
	{
		value: "light",
		label: "Light",
		icon: Sun
	},
	{
		value: "dark",
		label: "Dark",
		icon: Moon
	}
];
function planSummary(tier) {
	switch (tier) {
		case "CONTRIBUTOR": return "Contributor thanks: everything is unlocked.";
		case "PRO": return "Everything unlocked for one person.";
		case "TEAMS": return "Shared workspaces for a small team.";
		case "ORG": return "Organization-wide access and controls.";
		case "LIFETIME": return "Lifetime access, no renewal.";
		default: return "Free plan. Your data stays yours.";
	}
}
function SettingsPage() {
	const { health, user, tokens, profile, billing, identities, schedules, offline } = Route.useLoaderData();
	const { workspaces, active } = useWorkspace();
	const [theme, setTheme] = (0, import_react.useState)(readThemeChoice);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Settings",
			description: "Appearance, workspace, and runtime details."
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Appearance still works; account, workspace, and security changes need a connection." })]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-col gap-4",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-sm font-semibold text-[var(--ob-text-strong)]",
						children: "Account"
					}), user ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ProfileForm, {
						user,
						profile
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2 text-sm text-[var(--ob-text-muted)]",
						children: [
							"You are browsing as a guest.",
							" ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "font-medium text-[var(--ob-primary)] hover:underline" }),
							" ",
							"to sync ideas, goals, and vault items."
						]
					})]
				}),
				user && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Connected accounts"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Link Google or GitHub to sign in with one tap, and review apps you allowed to use Sign in with Kylrix."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ConnectedAccounts, {
							identities: identities.identities,
							apps: identities.apps
						})
					]
				}),
				user && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Connections"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Capture ideas, track goals, and search your workspace from Telegram or Discord."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TelegramConnectionCard, {}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-4 flex flex-wrap gap-2",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
								to: "/connect/discord",
								className: "inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageCircle, { size: 14 }), "Discord"]
							})
						})
					]
				}),
				user && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
							className: "flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(BellRing, {
								size: 15,
								className: "text-[var(--ob-text-subtle)]"
							}), "Scheduled reminders"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Goal deadlines and event start times schedule a reminder automatically. Cancel one here to stop it."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ScheduledReminders, { jobs: schedules })
					]
				}),
				user && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Security"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Control your password and the devices signed in to your account."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(AccountSecurity, {})
					]
				}),
				user && billing && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Plan"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-2 flex flex-wrap items-center gap-2 text-sm",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-full border border-[var(--ob-primary)] bg-[var(--ob-chip)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ob-text-strong)]",
								children: billing.tier
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[var(--ob-text-muted)]",
								children: planSummary(billing.tier)
							})]
						}),
						billing.expiresAt && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "mt-1 text-xs text-[var(--ob-text-subtle)]",
							children: ["Active until ", new Date(billing.expiresAt).toLocaleDateString()]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-3 flex flex-wrap items-center gap-2",
							children: [billing.tier === "FREE" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/billing/checkout",
								search: {
									planId: "PRO_MONTH",
									months: "1",
									method: "CRYPTO"
								},
								className: "inline-flex items-center rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
								children: "Upgrade your plan"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/pricing",
								className: "inline-flex items-center rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
								children: "View plans"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/billing/checkout",
								search: {
									planId: "PRO_MONTH",
									months: "12",
									method: "CRYPTO"
								},
								className: "inline-flex items-center rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]",
								children: "Yearly option"
							})]
						}),
						billing.transactions.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
							className: "mt-4 divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]",
							children: billing.transactions.slice(0, 5).map((tx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
								className: "flex items-center justify-between gap-3 py-2 text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "min-w-0 truncate text-[var(--ob-text-muted)]",
									children: [tx.plan, tx.createdAt ? ` · ${new Date(tx.createdAt).toLocaleDateString(void 0, { dateStyle: "medium" })}` : ""]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "flex shrink-0 items-center gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: tx.status === "completed" ? "text-[var(--ob-success)]" : "text-[var(--ob-text-subtle)]",
										children: tx.status
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono text-[var(--ob-text-strong)]",
										children: tx.amountUsd
									})]
								})]
							}, tx.id))
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Workspace"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: active ? `You are in ${active.name}. Switch workspaces from the sidebar.` : "You are in your personal space. Switch workspaces from the sidebar."
						}),
						workspaces.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
							className: "mt-3 flex flex-wrap gap-1.5",
							children: workspaces.map((workspace) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
								className: `rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${workspace.id === active?.id ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)]"}`,
								children: [workspace.name, workspace.role === "member" ? " · shared" : ""]
							}, workspace.id))
						}),
						active && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(WorkspaceManagement, {
							id: active.id,
							name: active.name,
							description: active.description,
							role: active.role
						}),
						active && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(WorkspaceMembers, {
							workspaceId: active.id,
							canManage: active.role === "owner"
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Appearance"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Follow your device, or pin a theme for this browser."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-4 flex flex-wrap gap-2",
							children: THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
								const isActive = theme === value;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									"aria-pressed": isActive,
									onClick: () => {
										setTheme(value);
										applyTheme(value);
									},
									className: `flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition-colors ${isActive ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { size: 15 }),
										label,
										isActive && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
											size: 14,
											className: "text-[var(--ob-primary)]"
										})
									]
								}, value);
							})
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Data"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Export everything as JSON, or bring a previous export back in. Vault and TOTP entries stay encrypted; unlock them with your master password after importing."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DataTransfer, { signedIn: Boolean(user) })
					]
				}),
				user && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Developer"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: [
								"Personal tokens let scripts, MCP clients, and agents talk to your workspace through the API. Each token is shown once, so copy it before you close this page.",
								" ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
									to: "/docs",
									className: "font-medium text-[var(--ob-primary)] hover:underline",
									children: "Read the API guide"
								}),
								"."
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DeveloperTokens, { initialTokens: tokens })
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Runtime"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Names and counts only. Secrets are injected at runtime and never rendered."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
							className: "mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
									className: "text-[var(--ob-text-muted)]",
									children: "Injected variables"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
									className: "font-mono text-[var(--ob-text-strong)]",
									children: health.processKeys
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
									className: "text-[var(--ob-text-muted)]",
									children: "Worker bindings"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
									className: "font-mono text-[var(--ob-text-strong)]",
									children: health.workerEnvKeys
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
									className: "text-[var(--ob-text-muted)]",
									children: "Database URL"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
									className: "font-mono text-[var(--ob-text-strong)]",
									children: health.hasTursoUrl ? "configured" : "missing"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
									className: "text-[var(--ob-text-muted)]",
									children: "Database token"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
									className: "font-mono text-[var(--ob-text-strong)]",
									children: health.hasTursoToken ? "configured" : "missing"
								})
							]
						})
					]
				})
			]
		})
	] });
}
function formatRunAt(epochMs) {
	return new Date(epochMs).toLocaleString(void 0, {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
function ScheduledReminders({ jobs }) {
	const router = useRouter();
	const [busyId, setBusyId] = (0, import_react.useState)(null);
	async function cancel(jobId) {
		setBusyId(jobId);
		try {
			await cancelMyScheduledJob({ data: { id: jobId } });
			await router.invalidate();
		} finally {
			setBusyId(null);
		}
	}
	if (jobs.length === 0) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
		className: "mt-3 text-xs text-[var(--ob-text-subtle)]",
		children: "Nothing scheduled. Add a deadline or a start time and a reminder appears here."
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
		className: "mt-3 divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]",
		children: jobs.map((job) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
			className: "flex items-center justify-between gap-3 py-2.5",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "min-w-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "truncate text-sm text-[var(--ob-text-strong)]",
					children: job.title
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "text-xs text-[var(--ob-text-subtle)]",
					children: [
						formatRunAt(job.nextRunAt),
						job.status === "running" ? " · Running now" : "",
						job.repeats ? " · Repeats" : ""
					]
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => cancel(job.id),
				disabled: busyId === job.id,
				className: "shrink-0 rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50",
				"aria-label": `Cancel ${job.title}`,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
			})]
		}, job.id))
	});
}
var TOKEN_SCOPE_OPTIONS = [
	{
		value: "notes:read",
		label: "Read ideas"
	},
	{
		value: "notes:write",
		label: "Write ideas"
	},
	{
		value: "goals:read",
		label: "Read goals"
	},
	{
		value: "goals:write",
		label: "Write goals"
	},
	{
		value: "events:read",
		label: "Read events"
	},
	{
		value: "events:write",
		label: "Write events"
	},
	{
		value: "forms:read",
		label: "Read forms"
	},
	{
		value: "workspaces:read",
		label: "Read workspaces"
	},
	{
		value: "tags:read",
		label: "Read tags"
	},
	{
		value: "objects:read",
		label: "Search everything"
	},
	{
		value: "agents:read",
		label: "Read agent sessions"
	},
	{
		value: "agents:write",
		label: "Write agent sessions"
	},
	{
		value: "profile:read",
		label: "Read profile"
	}
];
var DEFAULT_SCOPES = [
	"profile:read",
	"notes:read",
	"notes:write",
	"goals:read",
	"goals:write",
	"events:read",
	"events:write",
	"workspaces:read",
	"tags:read",
	"objects:read"
];
function DeveloperTokens({ initialTokens }) {
	const router = useRouter();
	const [tokens, setTokens] = (0, import_react.useState)(initialTokens);
	const [name, setName] = (0, import_react.useState)("");
	const [scopes, setScopes] = (0, import_react.useState)(DEFAULT_SCOPES);
	const [expiry, setExpiry] = (0, import_react.useState)("0");
	const [created, setCreated] = (0, import_react.useState)(null);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [copied, setCopied] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const toggleScope = (scope) => {
		setScopes((current) => current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope]);
	};
	const create = async (event) => {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError(null);
		setCopied(false);
		try {
			const result = await createToken({ data: {
				name,
				scopes,
				expiresInDays: Number(expiry)
			} });
			setCreated(result.token);
			setName("");
			setScopes(DEFAULT_SCOPES);
			setExpiry("0");
			setTokens(await listTokens());
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not create the token");
		} finally {
			setBusy(false);
		}
	};
	const revoke = async (id) => {
		setBusy(true);
		setError(null);
		try {
			await revokeToken({ data: { id } });
			setTokens(await listTokens());
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not revoke the token");
		} finally {
			setBusy(false);
		}
	};
	const copy = async () => {
		if (!created) return;
		try {
			await navigator.clipboard.writeText(created);
			setCopied(true);
		} catch {}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4 flex flex-col gap-4",
		children: [
			tokens.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)]",
				children: tokens.map((token) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "flex items-center gap-3 px-3.5 py-2.5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, {
							size: 15,
							className: "shrink-0 text-[var(--ob-text-subtle)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "truncate text-sm font-medium text-[var(--ob-text-strong)]",
								children: [token.name, /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "ml-2 font-mono text-[11px] text-[var(--ob-text-subtle)]",
									children: [token.prefix, "…"]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "text-[11px] text-[var(--ob-text-subtle)]",
								children: [
									token.scopes.length,
									" permissions",
									token.lastUsedAt ? " · used recently" : " · never used",
									token.status === "revoked" ? " · revoked" : ""
								]
							})]
						}),
						token.status === "active" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: busy,
							onClick: () => void revoke(token.id),
							className: "shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50",
							children: "Revoke"
						})
					]
				}, token.id))
			}),
			created && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-[var(--ob-primary)]/40 bg-[var(--ob-chip)] p-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs font-medium text-[var(--ob-text-strong)]",
						children: "Copy this token now. It will not be shown again."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-2 flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
							className: "min-w-0 flex-1 truncate rounded-lg bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)]",
							children: created
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void copy(),
							className: "shrink-0 rounded-lg bg-[var(--ob-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)]",
							children: copied ? "Copied" : "Copy"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setCreated(null),
						className: "mt-2 text-[11px] font-medium text-[var(--ob-text-muted)] hover:underline",
						children: "I saved it"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: (event) => void create(event),
				className: "flex flex-col gap-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-end gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex min-w-48 flex-1 flex-col gap-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs font-medium text-[var(--ob-text-muted)]",
								children: "Token name"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								value: name,
								onChange: (event) => setName(event.target.value),
								placeholder: "Claude Code on my laptop",
								maxLength: 128,
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex flex-col gap-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs font-medium text-[var(--ob-text-muted)]",
								children: "Expires"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								value: expiry,
								onChange: (event) => setExpiry(event.target.value),
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "0",
										children: "Never"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "30",
										children: "30 days"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "90",
										children: "90 days"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "365",
										children: "1 year"
									})
								]
							})]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex flex-wrap gap-1.5",
						children: TOKEN_SCOPE_OPTIONS.map((option) => {
							const active = scopes.includes(option.value);
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								"aria-pressed": active,
								onClick: () => toggleScope(option.value),
								className: `rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${active ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"}`,
								children: option.label
							}, option.value);
						})
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "submit",
						disabled: busy || !name.trim() || scopes.length === 0,
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Working…" : "Create token"
					}) })
				]
			})
		]
	});
}
function ProfileForm({ user, profile }) {
	const router = useRouter();
	const [name, setName] = (0, import_react.useState)(user.name);
	const [username, setUsername] = (0, import_react.useState)(user.username ?? "");
	const [bio, setBio] = (0, import_react.useState)(profile?.bio ?? "");
	const [website, setWebsite] = (0, import_react.useState)(profile?.website ?? "");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [saved, setSaved] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const accountChanged = name.trim() !== user.name || username.trim() !== (user.username ?? "");
	const detailsChanged = bio.trim() !== (profile?.bio ?? "") || website.trim() !== (profile?.website ?? "");
	const dirty = accountChanged || detailsChanged;
	const save = async (event) => {
		event.preventDefault();
		if (busy || !dirty) return;
		setBusy(true);
		setError(null);
		setSaved(false);
		try {
			if (accountChanged) {
				const payload = {};
				if (name.trim() && name.trim() !== user.name) payload.name = name.trim();
				const nextUsername = username.trim();
				if (nextUsername && nextUsername !== (user.username ?? "")) payload.username = nextUsername;
				const result = await authClient.updateUser(payload);
				if (result.error) {
					setError(result.error.message || "Could not update your profile");
					return;
				}
			}
			if (detailsChanged) await updateProfileDetails({ data: {
				bio: bio.trim(),
				website: website.trim()
			} });
			await router.invalidate();
			setSaved(true);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not update your profile");
		} finally {
			setBusy(false);
		}
	};
	const inputClass = "h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => void save(event),
		className: "mt-3 flex flex-col gap-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 sm:grid-cols-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
					children: ["Display name", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: name,
						onChange: (event) => {
							setName(event.target.value);
							setSaved(false);
						},
						placeholder: "Your name",
						maxLength: 120,
						className: inputClass
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
					children: ["Username", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: username,
						onChange: (event) => {
							setUsername(event.target.value);
							setSaved(false);
						},
						placeholder: "lowercase, 3-32 characters",
						maxLength: 32,
						autoComplete: "username",
						className: inputClass
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
				className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
				children: ["Bio", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: bio,
					onChange: (event) => {
						setBio(event.target.value);
						setSaved(false);
					},
					placeholder: "A short line shown on your public profile",
					maxLength: 500,
					rows: 3,
					className: "w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
				className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
				children: ["Website", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: website,
					onChange: (event) => {
						setWebsite(event.target.value);
						setSaved(false);
					},
					placeholder: "https://example.com",
					maxLength: 300,
					inputMode: "url",
					className: inputClass
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2 text-xs text-[var(--ob-text-muted)]",
				children: ["Email", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "truncate font-medium text-[var(--ob-text-strong)]",
					children: user.email
				})]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
				children: error
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "submit",
						disabled: busy || !dirty || !name.trim(),
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Saving…" : "Save profile"
					}),
					saved && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-xs text-[var(--ob-success)]",
						children: "Saved"
					}),
					user.username && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
						href: `/u/${encodeURIComponent(user.username)}`,
						className: "ml-auto text-xs font-medium text-[var(--ob-primary)] hover:underline",
						children: "View public profile"
					})
				]
			})
		]
	});
}
function WorkspaceManagement({ id, name, description, role }) {
	const router = useRouter();
	const { setActive } = useWorkspace();
	const [nameInput, setNameInput] = (0, import_react.useState)(name);
	const [descriptionInput, setDescriptionInput] = (0, import_react.useState)(description);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [confirming, setConfirming] = (0, import_react.useState)(null);
	const [error, setError] = (0, import_react.useState)(null);
	const [notice, setNotice] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		setNameInput(name);
		setDescriptionInput(description);
	}, [
		id,
		name,
		description
	]);
	const dirty = nameInput.trim() !== name || descriptionInput.trim() !== description;
	const save = async (event) => {
		event.preventDefault();
		if (busy || !dirty) return;
		setBusy(true);
		setError(null);
		setNotice(null);
		try {
			await updateWorkspace({ data: {
				id,
				name: nameInput,
				description: descriptionInput
			} });
			setNotice("Workspace updated.");
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not update the workspace");
		} finally {
			setBusy(false);
		}
	};
	const remove = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			await deleteWorkspace({ data: { id } });
			setActive(null);
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not delete the workspace");
			setBusy(false);
		} finally {
			setConfirming(null);
		}
	};
	const leave = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			await leaveWorkspace({ data: { id } });
			setActive(null);
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not leave the workspace");
			setBusy(false);
		} finally {
			setConfirming(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4 border-t border-[var(--ob-border)] pt-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
				children: "Workspace details"
			}),
			role === "owner" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: save,
				className: "mt-2 flex flex-col gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: nameInput,
						onChange: (event) => setNameInput(event.target.value),
						placeholder: "Workspace name",
						maxLength: 120,
						className: "h-9 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: descriptionInput,
						onChange: (event) => setDescriptionInput(event.target.value),
						placeholder: "What is this workspace for?",
						maxLength: 500,
						className: "h-9 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "submit",
							disabled: busy || !dirty,
							className: "rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40",
							children: busy ? "Saving…" : "Save changes"
						}), confirming === "delete" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: busy,
							onClick: () => void remove(),
							className: "rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] disabled:opacity-40",
							children: "Yes, delete permanently"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setConfirming(null),
							className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]",
							children: "Cancel"
						})] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setConfirming("delete"),
							className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 13 }), "Delete workspace"]
						})]
					}),
					confirming === "delete" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-danger)]",
						children: "This removes the workspace, its members, and its links to shared items. Items themselves are not deleted."
					})
				]
			}) : confirming === "leave" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-2 flex flex-wrap items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					disabled: busy,
					onClick: () => void leave(),
					className: "rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] disabled:opacity-40",
					children: "Yes, leave this workspace"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => setConfirming(null),
					className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]",
					children: "Cancel"
				})]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setConfirming("leave"),
				className: "mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogOut, { size: 13 }), "Leave workspace"]
			}),
			notice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-xs text-[var(--ob-text-muted)]",
				children: notice
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-xs text-[var(--ob-danger)]",
				children: error
			})
		]
	});
}
function WorkspaceMembers({ workspaceId, canManage }) {
	const [members, setMembers] = (0, import_react.useState)([]);
	const [identifier, setIdentifier] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [refresh, setRefresh] = (0, import_react.useState)(0);
	const [inviteCode, setInviteCode] = (0, import_react.useState)(null);
	const [copied, setCopied] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		if (!canManage) return;
		let cancelled = false;
		getWorkspaceInvite({ data: { workspaceId } }).then((invite) => {
			if (!cancelled) setInviteCode(invite.code);
		}).catch(() => {
			if (!cancelled) setInviteCode(null);
		});
		return () => {
			cancelled = true;
		};
	}, [workspaceId, canManage]);
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		const load = async () => {
			try {
				const rows = await listWorkspaceMembers({ data: { workspaceId } });
				if (!cancelled) setMembers(rows);
			} catch {
				if (!cancelled) setMembers([]);
			}
		};
		load();
		return () => {
			cancelled = true;
		};
	}, [workspaceId, refresh]);
	const invite = async (event) => {
		event.preventDefault();
		const value = identifier.trim();
		if (!value || busy) return;
		setBusy(true);
		setError(null);
		try {
			await addWorkspaceMember({ data: {
				workspaceId,
				identifier: value
			} });
			setIdentifier("");
			setRefresh((count) => count + 1);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not add that member");
		} finally {
			setBusy(false);
		}
	};
	const remove = async (userId) => {
		setError(null);
		try {
			await removeWorkspaceMember({ data: {
				workspaceId,
				userId
			} });
			setRefresh((count) => count + 1);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not remove that member");
		}
	};
	const copyInvite = async () => {
		if (!inviteCode) return;
		try {
			await navigator.clipboard.writeText(`${window.location.origin}/join/${inviteCode}`);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4 border-t border-[var(--ob-border)] pt-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
				children: "Members"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "mt-2 flex flex-col gap-1.5",
				children: [members.map((member) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "truncate text-sm text-[var(--ob-text-strong)]",
								children: [member.name, member.isYou ? " (you)" : ""]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "truncate text-xs text-[var(--ob-text-muted)]",
								children: [member.username ? `@${member.username} · ` : "", member.email]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
							children: member.role
						}),
						canManage && member.role !== "owner" && !member.isYou && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void remove(member.userId),
							"aria-label": `Remove ${member.name}`,
							className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { size: 14 })
						})
					]
				}, member.userId)), members.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", {
					className: "text-xs text-[var(--ob-text-subtle)]",
					children: "No members yet."
				})]
			}),
			canManage && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: (event) => void invite(event),
				className: "mt-3 flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: identifier,
					onChange: (event) => {
						setIdentifier(event.target.value);
						setError(null);
					},
					placeholder: "Email or username",
					className: "h-9 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "submit",
					disabled: busy || !identifier.trim(),
					className: "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserPlus, { size: 14 }), "Add"]
				})]
			}),
			canManage && inviteCode && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-3 flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "min-w-0 flex-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
						children: "Invite link"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "truncate text-xs text-[var(--ob-text-muted)]",
						children: ["/join/", inviteCode]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => void copyInvite(),
					className: "shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: copied ? "Copied" : "Copy"
				})]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-xs text-[var(--ob-danger)]",
				children: error
			})
		]
	});
}
function DataTransfer({ signedIn }) {
	const [busy, setBusy] = (0, import_react.useState)(null);
	const [summary, setSummary] = (0, import_react.useState)(null);
	const [imported, setImported] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const doExport = async () => {
		if (busy) return;
		setBusy("export");
		setError(null);
		try {
			if (!signedIn) {
				const [ideas, goals, events, forms, flows, cachedIdeas, cachedGoals, cachedEvents, cachedForms, cachedFlows] = await Promise.all([
					listLocalIdeas(),
					listLocalGoals(),
					listLocalEvents(),
					listLocalForms(),
					listLocalFlows(),
					readCache("ideas"),
					readCache("goals"),
					readCache("events"),
					readCache("forms"),
					readCache("flows")
				]);
				const payload = {
					format: "kylrix-device-export",
					exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
					deviceOnly: true,
					pendingChanges: {
						ideas,
						goals,
						events,
						forms,
						flows
					},
					savedCopies: {
						ideas: cachedIdeas,
						goals: cachedGoals,
						events: cachedEvents,
						forms: cachedForms,
						flows: cachedFlows
					}
				};
				downloadJson(payload, `kylrix-device-export-${payload.exportedAt.slice(0, 10)}.json`);
				return;
			}
			const payload = await exportAccountData();
			downloadJson(payload, `kylrix-export-${payload.exportedAt.slice(0, 10)}.json`);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not export your data");
		} finally {
			setBusy(null);
		}
	};
	const doImport = async (file) => {
		if (busy || !signedIn) return;
		setBusy("import");
		setError(null);
		setSummary(null);
		setImported(false);
		try {
			const text = await file.text();
			const parsed = JSON.parse(text);
			const result = await importAccountData({ data: { payload: parsed } });
			setSummary(result);
			setImported(true);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not import that file");
		} finally {
			setBusy(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-3 flex flex-col gap-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void doExport(),
						disabled: busy !== null,
						className: "inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { size: 15 }), busy === "export" ? "Exporting…" : signedIn ? "Export" : "Export this device"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: `inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] ${busy !== null || !signedIn ? "pointer-events-none opacity-50" : ""}`,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Upload, { size: 15 }),
							busy === "import" ? "Importing…" : "Import",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "file",
								accept: "application/json,.json",
								className: "hidden",
								onChange: (event) => {
									const file = event.target.files?.[0];
									event.target.value = "";
									if (file) doImport(file);
								}
							})
						]
					}),
					!signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-xs text-[var(--ob-text-subtle)]",
						children: "Export downloads everything saved on this device. Sign in to import or sync across devices."
					})
				]
			}),
			imported && summary && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-xs text-[var(--ob-success)]",
				children: [
					"Imported",
					" ",
					Object.entries(summary).filter(([, value]) => value.imported > 0).map(([key, value]) => `${value.imported} ${key}`).join(", ") || "nothing new",
					"."
				]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-[var(--ob-danger)]",
				children: error
			})
		]
	});
}
var SIGN_IN_PROVIDERS = [{
	key: "google",
	name: "Google"
}, {
	key: "github",
	name: "GitHub"
}];
function ProviderMark({ name }) {
	if (name === "Google") return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
		width: 16,
		height: 16,
		viewBox: "0 0 24 24",
		"aria-hidden": true,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				fill: "#4285F4",
				d: "M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				fill: "#34A853",
				d: "M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				fill: "#FBBC05",
				d: "M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				fill: "#EA4335",
				d: "M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
			})
		]
	});
	if (name === "GitHub") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", {
		width: 16,
		height: 16,
		viewBox: "0 0 24 24",
		fill: "currentColor",
		"aria-hidden": true,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
			fillRule: "evenodd",
			d: "M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z",
			clipRule: "evenodd"
		})
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AppWindow, { size: 16 });
}
function ConnectedAccounts({ identities, apps }) {
	const router = useRouter();
	const [busy, setBusy] = (0, import_react.useState)(null);
	const [error, setError] = (0, import_react.useState)(null);
	const identityFor = (provider) => identities.find((identity) => identity.provider.toLowerCase() === provider);
	const connect = async (provider) => {
		if (busy) return;
		setBusy(provider);
		setError(null);
		try {
			const result = await authClient.signIn.social({
				provider,
				callbackURL: `${window.location.origin}/settings`
			});
			if (result.error) throw new Error(result.error.message || "Could not connect this account");
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not connect this account");
			setBusy(null);
		}
	};
	const disconnect = async (id) => {
		if (busy) return;
		setBusy(id);
		setError(null);
		try {
			await unlinkIdentity({ data: { id } });
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not disconnect this account");
		} finally {
			setBusy(null);
		}
	};
	const revoke = async (consentId) => {
		if (busy) return;
		setBusy(consentId);
		setError(null);
		try {
			await revokeAuthorizedApp({ data: { consentId } });
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not revoke this app");
		} finally {
			setBusy(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4 space-y-5",
		children: [
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-danger)]",
				children: error
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
				children: "Sign-in methods"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-2 space-y-2",
				children: SIGN_IN_PROVIDERS.map((provider) => {
					const linked = identityFor(provider.key);
					const isBusy = busy === provider.key || busy === linked?.id;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ProviderMark, { name: provider.name })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-strong)]",
									children: [provider.name, linked && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-2 w-2 rounded-full bg-[var(--ob-success)]" })]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "truncate text-xs text-[var(--ob-text-subtle)]",
									children: linked ? `Connected · ${linked.accountId}` : "Not connected"
								})]
							}),
							linked ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: Boolean(isBusy),
								onClick: () => void disconnect(linked.id),
								className: "rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50",
								children: isBusy ? "…" : "Disconnect"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: Boolean(isBusy),
								onClick: () => void connect(provider.key),
								className: "rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
								children: isBusy ? "…" : "Connect"
							})
						]
					}, provider.key);
				})
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
				children: "Authorized apps"
			}), apps.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-xs text-[var(--ob-text-subtle)]",
				children: "Apps you approve with Sign in with Kylrix will appear here."
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-2 space-y-2",
				children: apps.map((app) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]",
							children: app.icon ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
								src: app.icon,
								alt: "",
								className: "h-full w-full object-cover"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AppWindow, { size: 16 })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "truncate text-sm font-medium text-[var(--ob-text-strong)]",
								children: app.name
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "truncate font-mono text-[11px] text-[var(--ob-text-subtle)]",
								children: app.clientId
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: busy === app.consentId,
							onClick: () => void revoke(app.consentId),
							className: "rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50",
							children: busy === app.consentId ? "…" : "Revoke"
						})
					]
				}, app.consentId))
			})] })
		]
	});
}
function AccountSecurity() {
	const [current, setCurrent] = (0, import_react.useState)("");
	const [next, setNext] = (0, import_react.useState)("");
	const [confirm, setConfirm] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [notice, setNotice] = (0, import_react.useState)(null);
	const [error, setError] = (0, import_react.useState)(null);
	const [sessions, setSessions] = (0, import_react.useState)(null);
	const [sessionsRefresh, setSessionsRefresh] = (0, import_react.useState)(0);
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		const load = async () => {
			try {
				const rows = await listActiveSessions();
				if (!cancelled) setSessions(rows);
			} catch {
				if (!cancelled) setSessions([]);
			}
		};
		load();
		return () => {
			cancelled = true;
		};
	}, [sessionsRefresh]);
	const changePassword = async (event) => {
		event.preventDefault();
		if (busy) return;
		setError(null);
		setNotice(null);
		if (next.length < 8) {
			setError("New password must be at least 8 characters");
			return;
		}
		if (next !== confirm) {
			setError("New passwords do not match");
			return;
		}
		setBusy(true);
		try {
			await changeAccountPassword({ data: {
				currentPassword: current,
				newPassword: next
			} });
			setCurrent("");
			setNext("");
			setConfirm("");
			setNotice("Password updated. Other devices were signed out.");
			setSessionsRefresh((count) => count + 1);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not change your password");
		} finally {
			setBusy(false);
		}
	};
	const revoke = async (sessionId) => {
		setError(null);
		try {
			await revokeActiveSession({ data: { sessionId } });
			setSessionsRefresh((count) => count + 1);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not sign out that device");
		}
	};
	const revokeAll = async () => {
		setError(null);
		try {
			await revokeOtherSessions();
			setSessionsRefresh((count) => count + 1);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not sign out other devices");
		}
	};
	const inputClass = "h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]";
	const otherCount = sessions?.filter((session) => !session.isCurrent).length ?? 0;
	const [passkeyBusy, setPasskeyBusy] = (0, import_react.useState)(false);
	const [passkeyNotice, setPasskeyNotice] = (0, import_react.useState)(null);
	const addPasskey = async () => {
		setError(null);
		setPasskeyNotice(null);
		setPasskeyBusy(true);
		try {
			const result = await authClient.passkey.addPasskey({ name: "This device" });
			if (result.error) {
				setError(result.error.message || "Could not add a passkey to this device");
				return;
			}
			setPasskeyNotice("Passkey added. Next time, continue with a passkey.");
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not add a passkey");
		} finally {
			setPasskeyBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4 flex flex-col gap-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: (event) => void changePassword(event),
				className: "flex flex-col gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
						className: "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, { size: 12 }), "Password"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-2 sm:grid-cols-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "password",
								value: current,
								onChange: (event) => {
									setCurrent(event.target.value);
									setNotice(null);
								},
								placeholder: "Current password",
								autoComplete: "current-password",
								className: inputClass
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "password",
								value: next,
								onChange: (event) => {
									setNext(event.target.value);
									setNotice(null);
								},
								placeholder: "New password",
								autoComplete: "new-password",
								className: inputClass
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "password",
								value: confirm,
								onChange: (event) => {
									setConfirm(event.target.value);
									setNotice(null);
								},
								placeholder: "Confirm new password",
								autoComplete: "new-password",
								className: inputClass
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "submit",
							disabled: busy || !current || !next || !confirm,
							className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
							children: busy ? "Updating…" : "Update password"
						}), notice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs text-[var(--ob-success)]",
							children: notice
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-2 border-t border-[var(--ob-border)] pt-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
						className: "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FingerprintPattern, { size: 12 }), "Passkeys"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-text-muted)]",
						children: "Sign in with your face, fingerprint, or device PIN. No password to remember."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void addPasskey(),
							disabled: passkeyBusy,
							className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50",
							children: passkeyBusy ? "Waiting for your device…" : "Add a passkey"
						}), passkeyNotice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs text-[var(--ob-success)]",
							children: passkeyNotice
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-2 border-t border-[var(--ob-border)] pt-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
							className: "text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
							children: "Signed-in devices"
						}), otherCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void revokeAll(),
							className: "text-xs font-medium text-[var(--ob-danger)] transition-opacity hover:opacity-80",
							children: "Sign out other devices"
						})]
					}),
					sessions === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-text-subtle)]",
						children: "Loading…"
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "flex flex-col gap-1.5",
						children: sessions.map((session) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
							className: "flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "truncate text-sm text-[var(--ob-text-strong)]",
									children: [session.userAgent?.split(" ").slice(0, 3).join(" ") || "Unknown device", session.isCurrent ? " · this device" : ""]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "truncate text-xs text-[var(--ob-text-muted)]",
									children: [
										"Started ",
										session.createdAt.slice(0, 10),
										session.ipAddress ? ` · ${session.ipAddress}` : ""
									]
								})]
							}), !session.isCurrent && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => void revoke(session.token),
								className: "shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]",
								children: "Sign out"
							})]
						}, session.id))
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-danger)]",
						children: error
					})
				]
			})
		]
	});
}
function TelegramConnectionCard() {
	const [status, setStatus] = (0, import_react.useState)(null);
	const [deepLink, setDeepLink] = (0, import_react.useState)(null);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		getTelegramStatus().then((next) => {
			if (!cancelled) setStatus(next);
		}).catch(() => void 0);
		return () => {
			cancelled = true;
		};
	}, []);
	const start = async () => {
		setBusy(true);
		setError(null);
		try {
			const result = await initializeTelegramConnection();
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setDeepLink(result.deepLink);
			setStatus((current) => current ? {
				...current,
				isVerified: result.isVerified,
				tgUsername: result.tgUsername
			} : current);
		} catch {
			setError("Could not start Telegram pairing. Try again.");
		} finally {
			setBusy(false);
		}
	};
	const disconnect = async () => {
		setBusy(true);
		setError(null);
		try {
			const result = await disconnectTelegram();
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setDeepLink(null);
			setStatus((current) => current ? {
				...current,
				isVerified: false,
				tgUsername: null,
				pairCode: null
			} : current);
		} catch {
			setError("Could not disconnect Telegram. Try again.");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "flex h-8 w-8 items-center justify-center rounded-lg bg-[#0088cc]/10 text-[#0088cc]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, { size: 15 })
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm font-medium text-[var(--ob-text-strong)]",
					children: "Telegram"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-[var(--ob-text-muted)]",
					children: status?.isVerified ? `Connected${status.tgUsername ? ` as @${status.tgUsername}` : ""}.` : status && !status.configured ? "This deployment has not enabled the Telegram bot yet." : "Pair once, then chat with your workspace."
				})] })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "flex items-center gap-2",
				children: status?.isVerified ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => void disconnect(),
					disabled: busy,
					className: "rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-60",
					children: "Disconnect"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => void start(),
					disabled: busy || !status?.configured,
					className: "rounded-lg bg-[#0088cc] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5] disabled:opacity-60",
					children: busy ? "Starting…" : "Connect"
				})
			}),
			deepLink && !status?.isVerified && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
				href: deepLink,
				target: "_blank",
				rel: "noreferrer",
				className: "w-full text-xs font-medium text-[#0088cc] hover:underline",
				children: "Open the bot and send the pairing command — this link expires in 3 minutes."
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "w-full text-xs text-[var(--ob-danger)]",
				children: error
			})
		]
	});
}
export { SettingsPage as component };
