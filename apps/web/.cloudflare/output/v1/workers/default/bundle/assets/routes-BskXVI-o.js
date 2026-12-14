import { $t as Link, Bt as useLoginDrawer, Jt as KeyRound, Ut as Logo, Zt as Bot, zt as Route } from "./router-CiT7hlJn.js";
import { t as ArrowRight } from "./arrow-right-XADueLcG.js";
import { t as CalendarDays } from "./calendar-days-D96WWLGE.js";
import { t as FileText } from "./file-text-DGFCb91X.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Terminal } from "./terminal-DHZYvHFC.js";
import { t as Users } from "./users-CX_M55ke.js";
import { t as WifiOff } from "./wifi-off-DmPP4O6i.js";
import { t as Workflow } from "./workflow-t2SOtb9T.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/index.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var CLI_STEPS = `npm i -g @kylrix/cli
kylrix login
kylrix agents resume --repo your-org/your-repo`;
var FEATURES = [
	{
		icon: FileText,
		title: "Ideas and notes",
		body: "Capture drafts in one keystroke, pin what matters, and tag everything so it comes back when you need it."
	},
	{
		icon: CalendarDays,
		title: "Goals, events, and forms",
		body: "Plan the week, track what is blocked, and collect answers from people without adding another tool."
	},
	{
		icon: Bot,
		title: "Shared agent memory",
		body: "Claude Code, Codex, and your phone all write into the same session. Start on the train, finish at the desk."
	},
	{
		icon: Lock,
		title: "Private vault",
		body: "Passwords and one-time codes stay sealed on your device. Nothing readable is ever stored on the server."
	},
	{
		icon: Users,
		title: "Workspaces and sharing",
		body: "Invite teammates, connect one plan to a project, or publish a single object with its own link."
	},
	{
		icon: WifiOff,
		title: "Works offline",
		body: "Local-first storage opens instantly and survives dead zones. Changes catch up the moment you are back."
	}
];
function LandingPage() {
	const user = Route.useLoaderData();
	const { open: openLogin } = useLoginDrawer();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
				className: "fixed inset-x-0 top-0 z-40 flex h-[88px] w-full items-center rounded-b-[28px] border-b-2 border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-[0_16px_42px_rgba(0,0,0,0.35)]",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mx-auto flex h-full w-full max-w-[1440px] items-center justify-between px-4 md:px-8",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, { size: 32 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/pricing",
								className: "hidden rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] sm:inline-flex",
								children: "Pricing"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/docs",
								className: "hidden rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] sm:inline-flex",
								children: "Docs"
							}),
							user ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/app",
								className: "rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
								children: "Open workspace"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: openLogin,
								className: "rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
								children: "Sign in"
							})
						]
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "h-[88px]",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
				className: "mx-auto w-full max-w-5xl px-4 sm:px-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "py-16 text-center md:py-24",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1 text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
								children: "Local-first workspace"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
								className: "mx-auto mt-5 max-w-2xl text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-5xl",
								children: "A calm home for your ideas, and your agents' memory."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mx-auto mt-4 max-w-xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7",
								children: "Kylrix keeps notes, plans, forms, and secrets in one private workspace. Connect Claude Code, Codex, or your phone, and every session picks up exactly where the last one stopped."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-8 flex flex-col items-center justify-center gap-2.5 sm:flex-row",
								children: [user ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
									to: "/app",
									className: "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto",
									children: ["Open workspace", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 15 })]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: openLogin,
									className: "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto",
									children: ["Create your workspace", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 15 })]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
									to: "/docs",
									className: "inline-flex w-full items-center justify-center rounded-xl border border-[var(--ob-border)] px-5 py-3 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] sm:w-auto",
									children: "Read the docs"
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
						className: "grid gap-3 pb-16 sm:grid-cols-2 lg:grid-cols-3",
						children: FEATURES.map(({ icon: Icon, title, body }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
							className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-muted)]",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { size: 17 })
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "mt-3 text-sm font-semibold text-[var(--ob-text-strong)]",
									children: title
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-1.5 text-sm leading-6 text-[var(--ob-text-muted)]",
									children: body
								})
							]
						}, title))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "mb-16 grid items-center gap-6 rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 md:grid-cols-2 md:p-10",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
								className: "flex items-center gap-2 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Terminal, { size: 19 }), "Your terminal already remembers"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mt-3 text-sm leading-6 text-[var(--ob-text-muted)]",
								children: "Install the CLI, approve the pairing code in your browser, and each coding session checkpoints into Kylrix. A new harness resumes with the same brief — what changed, what is next, and what is blocking."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
								className: "mt-4 flex flex-col gap-2 text-sm text-[var(--ob-text-muted)]",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
										className: "flex items-start gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, {
											size: 15,
											className: "mt-0.5 shrink-0 text-[var(--ob-text-subtle)]"
										}), "Tokens are scoped and revocable from Settings."]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
										className: "flex items-start gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Workflow, {
											size: 15,
											className: "mt-0.5 shrink-0 text-[var(--ob-text-subtle)]"
										}), "Works with Claude Code, Codex, Cursor, and scripts."]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
										className: "flex items-start gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
											size: 15,
											className: "mt-0.5 shrink-0 text-[var(--ob-text-subtle)]"
										}), "Offline writes flush automatically on reconnect."]
									})
								]
							})
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
							className: "overflow-x-auto rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-xs leading-6 text-[var(--ob-text)]",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: CLI_STEPS })
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "pb-20 text-center",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
								className: "text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
								children: "Keep the momentum between sessions."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--ob-text-muted)]",
								children: "Free to start. Self-host it when you want the whole stack on your own machine."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row",
								children: user ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
									to: "/app",
									className: "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto",
									children: ["Open workspace", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 15 })]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: openLogin,
									className: "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto",
									children: ["Get started free", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { size: 15 })]
								})
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("footer", {
				className: "border-t border-[var(--ob-border)] bg-[var(--ob-panel)]",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-[var(--ob-text-subtle)] sm:flex-row sm:px-6",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Kylrix — private by default, yours to keep." }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/pricing",
								className: "hover:text-[var(--ob-text)]",
								children: "Pricing"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/docs",
								className: "hover:text-[var(--ob-text)]",
								children: "Docs"
							}),
							user ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/app",
								className: "hover:text-[var(--ob-text)]",
								children: "Workspace"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: openLogin,
								className: "hover:text-[var(--ob-text)]",
								children: "Sign in"
							})
						]
					})]
				})
			})
		]
	});
}
export { LandingPage as component };
