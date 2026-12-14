import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Jt as KeyRound, Qt as createLucideIcon, Z as Route, Zt as Bot, qt as ShieldCheck } from "./router-CiT7hlJn.js";
import { t as ArrowRight } from "./arrow-right-XADueLcG.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as CircleCheck } from "./circle-check-BSJ-k3zU.js";
import { t as Copy } from "./copy-DrKIFMJs.js";
import { t as ExternalLink } from "./external-link-JSo4rrI9.js";
import { t as FileText } from "./file-text-DGFCb91X.js";
import { t as Sparkles } from "./sparkles-jncxrpCa.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/bookmark.mjs
var __iconData$3 = {
	name: "bookmark",
	size: 24,
	node: [["path", {
		d: "M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z",
		key: "oz39mx"
	}]]
};
__iconData$3.node;
var Bookmark = createLucideIcon(__iconData$3);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/compass.mjs
var __iconData$2 = {
	name: "compass",
	size: 24,
	node: [["circle", {
		cx: "12",
		cy: "12",
		r: "10",
		key: "1mglay"
	}], ["path", {
		d: "m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z",
		key: "9ktpf1"
	}]]
};
__iconData$2.node;
var Compass = createLucideIcon(__iconData$2);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/share-2.mjs
var __iconData$1 = {
	name: "share-2",
	size: 24,
	node: [
		["circle", {
			cx: "18",
			cy: "5",
			r: "3",
			key: "gq8acd"
		}],
		["circle", {
			cx: "6",
			cy: "12",
			r: "3",
			key: "w7nqdw"
		}],
		["circle", {
			cx: "18",
			cy: "19",
			r: "3",
			key: "1xt0gg"
		}],
		["line", {
			x1: "8.59",
			x2: "15.42",
			y1: "13.51",
			y2: "17.49",
			key: "47mynk"
		}],
		["line", {
			x1: "15.41",
			x2: "8.59",
			y1: "6.51",
			y2: "10.49",
			key: "1n3mei"
		}]
	]
};
__iconData$1.node;
var Share2 = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/square-check-big.mjs
var __iconData = {
	name: "square-check-big",
	size: 24,
	node: [["path", {
		d: "M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344",
		key: "2acyp4"
	}], ["path", {
		d: "m9 11 3 3L22 4",
		key: "1pflzl"
	}]],
	aliases: ["check-square"]
};
__iconData.node;
var SquareCheckBig = createLucideIcon(__iconData);
// src/routes/connect.discord.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var DEFAULT_PERMISSIONS = "277025778752";
function installUrlFor(applicationId) {
	if (!applicationId) return "";
	return `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(applicationId)}&scope=bot+applications.commands&permissions=${DEFAULT_PERMISSIONS}&integration_type=0`;
}
var SLASH_COMMANDS = [
	{
		cmd: "/pair",
		desc: "Link Discord user to your workspace",
		icon: KeyRound
	},
	{
		cmd: "/ideas",
		desc: "Browse your recent ideas",
		icon: FileText
	},
	{
		cmd: "/idea",
		desc: "Quick capture idea directly into Kylrix",
		icon: FileText
	},
	{
		cmd: "/save",
		desc: "Save message with auto-generated title",
		icon: Bookmark
	},
	{
		cmd: "/share",
		desc: "Share an item with smart title search",
		icon: Share2
	},
	{
		cmd: "/goals",
		desc: "List active priorities and milestones",
		icon: SquareCheckBig
	},
	{
		cmd: "/goal_done",
		desc: "Complete a goal by title or ID",
		icon: CircleCheck
	},
	{
		cmd: "/menu",
		desc: "Open interactive bot control card",
		icon: Compass
	}
];
function DiscordConnectPage() {
	const config = Route.useLoaderData();
	const search = Route.useSearch();
	const autoRedirect = search.auto === "true" || search.redirect === "true";
	const [applicationId, setApplicationId] = (0, import_react.useState)(search.client_id || search.app_id || config.applicationId);
	const [generatedUrl, setGeneratedUrl] = (0, import_react.useState)("");
	const [copiedCmd, setCopiedCmd] = (0, import_react.useState)(null);
	const effectiveInstallUrl = (0, import_react.useMemo)(() => generatedUrl || installUrlFor(applicationId), [generatedUrl, applicationId]);
	(0, import_react.useEffect)(() => {
		if (autoRedirect && effectiveInstallUrl) window.location.href = effectiveInstallUrl;
	}, [autoRedirect, effectiveInstallUrl]);
	const copyToClipboard = (text) => {
		navigator.clipboard.writeText(text);
		setCopiedCmd(text);
		setTimeout(() => setCopiedCmd(null), 2e3);
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-xl space-y-5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 md:p-8",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3 text-center",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[#5865F2]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 28 }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[var(--ob-surface)] bg-[var(--ob-success)]" })]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
							className: "text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
							children: "Connect Kylrix to Discord"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-sm text-[var(--ob-text-muted)]",
							children: "Add the official Kylrix bot to your Discord servers or user account to manage ideas, goals, and agent workflows."
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "inline-flex items-center gap-2 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1 text-[11px] text-[var(--ob-success)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-2 w-2 rounded-full bg-[var(--ob-success)]" }), "Slash commands and interactions ready"]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-start justify-between gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
							className: "flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, {
								size: 15,
								className: "text-[#5865F2]"
							}), "Step 1: Install the Discord app"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-xs text-[var(--ob-text-muted)]",
							children: "Install to your Discord account as a user app, or invite it to servers you manage."
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "shrink-0 rounded border border-[#5865F2]/40 bg-[#5865F2]/15 px-2 py-0.5 text-[10px] font-semibold text-[#5865F2]",
							children: "OAuth 2.0"
						})]
					}), effectiveInstallUrl ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
						href: effectiveInstallUrl,
						target: "_blank",
						rel: "noopener noreferrer",
						className: "flex w-full items-center justify-center gap-2 rounded-xl bg-[#5865F2] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#4752C4]",
						children: ["Add to Discord", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ExternalLink, { size: 14 })]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-[var(--ob-text-subtle)]",
							children: "Set DISCORD_APPLICATION_ID in your environment, or pass ?client_id=YOUR_APP_ID in the URL."
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "text",
								placeholder: "Paste Discord Application ID",
								value: applicationId,
								onChange: (event) => setApplicationId(event.target.value.trim()),
								className: "flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 font-mono text-xs text-[var(--ob-text)] placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)] focus:outline-none"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setGeneratedUrl(installUrlFor(applicationId)),
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-xs font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]",
								children: "Generate link"
							})]
						})]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
							className: "flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, {
								size: 15,
								className: "text-[var(--ob-success)]"
							}), "Step 2: Link your workspace"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-[var(--ob-text-muted)]",
							children: [
								"After adding the bot, type",
								" ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "rounded bg-[var(--ob-chip)] px-1 py-0.5 font-mono",
									children: "/pair"
								}),
								" in Discord to receive your 8-character verification code, then enter it on the pairing screen."
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/pair",
							className: "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]",
							children: ["Open pairing screen", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 14 })]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
						children: "Available slash commands"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid grid-cols-1 gap-2 text-xs sm:grid-cols-2",
						children: SLASH_COMMANDS.map(({ cmd, desc, icon: Icon }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => copyToClipboard(cmd),
							className: "flex items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-2.5 text-left transition-colors hover:bg-[var(--ob-hover)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex min-w-0 items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, {
									size: 14,
									className: "shrink-0 text-[#5865F2]"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "block font-mono font-semibold text-[var(--ob-text-strong)]",
										children: cmd
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "block truncate text-[10px] text-[var(--ob-text-subtle)]",
										children: desc
									})]
								})]
							}), copiedCmd === cmd ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
								size: 12,
								className: "shrink-0 text-[var(--ob-success)]"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, {
								size: 12,
								className: "shrink-0 text-[var(--ob-text-subtle)]"
							})]
						}, cmd))
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-start gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5 text-xs text-[var(--ob-text-muted)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, {
						size: 18,
						className: "mt-0.5 shrink-0 text-[var(--ob-success)]"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "leading-relaxed",
						children: "Interactions are verified with Ed25519 signatures. Access is scoped to your account and never exposed in Discord channels."
					})]
				})
			]
		})
	});
}
export { DiscordConnectPage as component };
