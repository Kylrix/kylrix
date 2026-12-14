import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Lt as readCache, Rt as writeCache, T as Route, Zt as Bot, en as useNavigate } from "./router-CiT7hlJn.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Pin } from "./pin-LenkqCnS.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { c as deleteLocalAgentSession, f as listLocalAgentSessions, h as saveLocalAgentSession, r as buildLocalAgentSession } from "./agent-store-CKPvPn_Y.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
import { br as updateAgentSession, lr as createAgentSession, ur as deleteAgentSession } from "./api-v1-zb3c3I23.js";
// src/routes/_app.agents.index.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function AgentSessionsPage() {
	const { signedIn, sessions, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const router = useRouter();
	const navigate = useNavigate();
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [chosenScope, setChosenScope] = (0, import_react.useState)(null);
	const [localSessions, setLocalSessions] = (0, import_react.useState)([]);
	const [cachedSessions, setCachedSessions] = (0, import_react.useState)([]);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		listLocalAgentSessions().then((rows) => {
			if (!state.cancelled) setLocalSessions(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) writeCache("agent-sessions", sessions);
	}, [
		signedIn,
		offline,
		sessions
	]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		const state = { cancelled: false };
		readCache("agent-sessions").then((rows) => {
			if (!state.cancelled) setCachedSessions(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn || localSessions.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const session of localSessions) {
					if (session.pendingDelete) {
						if (session.pendingAction !== "create") await deleteAgentSession({ data: { id: session.id } });
					} else if (session.pendingAction === "update") await updateAgentSession({ data: {
						id: session.id,
						title: session.title,
						isPinned: session.isPinned
					} });
					else await createAgentSession({ data: {
						id: session.id,
						title: session.title,
						workspaceId: session.workspaceId
					} });
					await deleteLocalAgentSession(session.id);
					pushed.push(session.id);
				}
				setLocalSessions((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalSessions((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		offline,
		signedIn,
		localSessions,
		router,
		onlineTick
	]);
	const allSessions = (0, import_react.useMemo)(() => {
		const source = offline || !signedIn ? cachedSessions : sessions;
		const localById = new Map(localSessions.map((row) => [row.id, row]));
		const deletedIds = new Set(localSessions.filter((row) => row.pendingDelete).map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const session of source) {
			if (deletedIds.has(session.id)) continue;
			seen.add(session.id);
			merged.push(localById.get(session.id) ?? session);
		}
		for (const session of localSessions) {
			if (seen.has(session.id) || session.pendingDelete) continue;
			seen.add(session.id);
			merged.push(session);
		}
		return merged;
	}, [
		offline,
		signedIn,
		cachedSessions,
		sessions,
		localSessions
	]);
	const refreshLocal = async () => {
		setLocalSessions(await listLocalAgentSessions());
	};
	const scope = chosenScope ?? (active ? "workspace" : "personal");
	const inScope = (session) => {
		if (scope === "all") return true;
		if (scope === "personal") return !session.workspaceId;
		return active ? session.workspaceId === active.id : Boolean(session.workspaceId);
	};
	const visible = allSessions.filter(inScope);
	const counts = {
		workspace: allSessions.filter((session) => active ? session.workspaceId === active.id : Boolean(session.workspaceId)).length,
		personal: allSessions.filter((session) => !session.workspaceId).length,
		all: allSessions.length
	};
	const start = async () => {
		if (busy) return;
		setBusy(true);
		try {
			if (!offline) try {
				const { id } = await createAgentSession({ data: { workspaceId: scope === "workspace" ? active?.id ?? null : null } });
				await router.invalidate();
				await navigate({
					to: "/agents/$id",
					params: { id }
				});
				return;
			} catch {}
			const local = buildLocalAgentSession({ workspaceId: scope === "workspace" ? active?.id ?? null : null });
			await saveLocalAgentSession(local);
			await refreshLocal();
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Agents",
			description: "Sessions shared across Claude Code, Codex, and your phone — pick up where you left off.",
			action: signedIn || offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				disabled: busy,
				onClick: () => void start(),
				className: "inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { size: 15 }), "New session"]
			}) : void 0
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing sessions saved on this device." })]
		}),
		signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "mb-4 inline-flex items-center gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1",
			children: [
				"workspace",
				"personal",
				"all"
			].map((tab) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setChosenScope(tab),
				className: `rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${scope === tab ? "bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"}`,
				children: [
					tab === "workspace" && active ? active.name : tab,
					" (",
					counts[tab],
					")"
				]
			}, tab))
		}),
		!signedIn && !offline && allSessions.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 22 }),
			title: "No sessions on this device yet",
			description: "Start one here and it is saved first. Sign in and it follows you across harnesses.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		}) : visible.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 22 }),
			title: offline ? "Sessions not saved on this device" : scope === "workspace" ? "No sessions in this workspace yet" : scope === "personal" ? "No personal sessions yet" : "No agent sessions yet",
			description: offline ? "Open a session while online so it can open here next time." : "Start one here, or connect Claude Code or Codex and it will appear automatically.",
			action: !offline && scope !== "all" && allSessions.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setChosenScope("all"),
				className: "rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: "Show all sessions"
			}) : void 0
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
			className: "flex flex-col gap-2",
			children: visible.map((session) => {
				const cardClass = "flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 transition-colors hover:border-[var(--ob-border-mid)]";
				const body = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 15 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "min-w-0 flex-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "flex items-center gap-1.5 truncate text-sm font-semibold text-[var(--ob-text-strong)]",
							children: [session.isPinned && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pin, {
								size: 12,
								className: "shrink-0 text-[var(--ob-primary)]"
							}), session.title || "Untitled session"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: [
								session.harness ?? "kylrix",
								" · ",
								formatRelativeTime(session.updatedAt)
							]
						})]
					}),
					session.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
						children: session.pendingAction === "update" ? "Waiting to sync" : "On this device"
					}),
					session.cachedOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
						children: "Saved copy"
					}),
					session.status && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
						children: session.status
					})
				] });
				if (session.localOnly && session.pendingAction !== "update") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", {
					className: cardClass,
					children: body
				}, session.id);
				return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/agents/$id",
					params: { id: session.id },
					className: cardClass,
					children: body
				}) }, session.id);
			})
		})
	] });
}
export { AgentSessionsPage as component };
