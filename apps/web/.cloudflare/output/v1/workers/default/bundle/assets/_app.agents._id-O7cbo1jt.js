import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Lt as readCache, Qt as createLucideIcon, Rt as writeCache, Zt as Bot, en as useNavigate, w as Route } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as ChevronDown } from "./chevron-down-D3KnDly-.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Copy } from "./copy-DrKIFMJs.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { t as Pin } from "./pin-LenkqCnS.js";
import { t as Send } from "./send-nBeO0MgR.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as CopyPublicLinkButton } from "./CopyPublicLinkButton-B1q1lq8p.js";
import { a as isCiphertext, i as formatTimeLabel } from "./format-CU7iKhQo.js";
import { a as buildPendingAgentUpdate, c as deleteLocalAgentSession, d as listLocalAgentMessages, h as saveLocalAgentSession, i as buildPendingAgentDelete, l as getLocalAgentSession, m as saveLocalAgentMessage, n as buildLocalAgentMessage, o as deleteLocalAgentCheckpoint, p as saveLocalAgentCheckpoint, s as deleteLocalAgentMessage, t as buildLocalAgentCheckpoint, u as listLocalAgentCheckpoints } from "./agent-store-CKPvPn_Y.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
import { _r as postAgentMessage, br as updateAgentSession, cr as addAgentCheckpoint, hr as listAgentMessages, lr as createAgentSession, ur as deleteAgentSession, vr as setAgentMessagePublic, yr as setAgentSessionPublic } from "./api-v1-zb3c3I23.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/pin-off.mjs
var __iconData$1 = {
	name: "pin-off",
	size: 24,
	node: [
		["path", {
			d: "M12 17v5",
			key: "bb1du9"
		}],
		["path", {
			d: "M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89",
			key: "znwnzq"
		}],
		["path", {
			d: "m2 2 20 20",
			key: "1ooewy"
		}],
		["path", {
			d: "M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11",
			key: "c9qhm2"
		}]
	]
};
__iconData$1.node;
var PinOff = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/waypoints.mjs
var __iconData = {
	name: "waypoints",
	size: 24,
	node: [
		["path", {
			d: "m10.586 5.414-5.172 5.172",
			key: "4mc350"
		}],
		["path", {
			d: "m18.586 13.414-5.172 5.172",
			key: "8c96vv"
		}],
		["path", {
			d: "M6 12h12",
			key: "8npq4p"
		}],
		["circle", {
			cx: "12",
			cy: "20",
			r: "2",
			key: "144qzu"
		}],
		["circle", {
			cx: "12",
			cy: "4",
			r: "2",
			key: "muu5ef"
		}],
		["circle", {
			cx: "20",
			cy: "12",
			r: "2",
			key: "1xzzfp"
		}],
		["circle", {
			cx: "4",
			cy: "12",
			r: "2",
			key: "1hvhnz"
		}]
	]
};
__iconData.node;
var Waypoints = createLucideIcon(__iconData);
// src/routes/_app.agents.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var CHECKPOINT_KINDS = [
	"progress",
	"decision",
	"blocker",
	"handoff"
];
function HandoffPanel({ handoff, pending, onSave }) {
	const [open, setOpen] = (0, import_react.useState)(Boolean(handoff.brief?.next));
	const [copied, setCopied] = (0, import_react.useState)(false);
	const [adding, setAdding] = (0, import_react.useState)(false);
	const [summary, setSummary] = (0, import_react.useState)("");
	const [next, setNext] = (0, import_react.useState)("");
	const [kind, setKind] = (0, import_react.useState)("progress");
	const [saving, setSaving] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const { brief, checkpoints } = handoff;
	const count = (brief?.checkpointCount ?? checkpoints.length) + pending.length;
	const recentCheckpoints = [...checkpoints, ...pending].slice(-6).map((checkpoint) => "localOnly" in checkpoint ? {
		id: checkpoint.id,
		seqLabel: "Draft",
		kind: checkpoint.kind,
		harness: null,
		title: null,
		summary: checkpoint.summary,
		pending: true
	} : {
		id: checkpoint.id,
		seqLabel: `#${checkpoint.seq}`,
		kind: checkpoint.kind,
		harness: checkpoint.harness,
		title: checkpoint.title,
		summary: checkpoint.summary,
		pending: false
	});
	const saveCheckpoint = async (event) => {
		event.preventDefault();
		if (!summary.trim() || saving) return;
		setSaving(true);
		setError(null);
		try {
			await onSave({
				summary,
				next: next || void 0,
				kind
			});
			setSummary("");
			setNext("");
			setKind("progress");
			setAdding(false);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the checkpoint");
		} finally {
			setSaving(false);
		}
	};
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(handoff.markdown);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "mb-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
			type: "button",
			onClick: () => setOpen((value) => !value),
			"aria-expanded": open,
			className: "flex w-full items-center gap-2 px-4 py-2.5 text-left",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Waypoints, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-muted)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "flex-1 text-sm font-semibold text-[var(--ob-text-strong)]",
					children: "Handoff"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "text-[11px] text-[var(--ob-text-subtle)]",
					children: [
						count,
						" checkpoint",
						count === 1 ? "" : "s"
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronDown, {
					size: 14,
					className: `shrink-0 text-[var(--ob-text-subtle)] transition-transform ${open ? "rotate-180" : ""}`
				})
			]
		}), open && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "border-t border-[var(--ob-border)] px-4 py-3",
			children: [
				brief?.next && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
						children: "Start here"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-0.5 whitespace-pre-wrap break-words text-sm text-[var(--ob-text)]",
						children: brief.next
					})]
				}),
				brief?.summary && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-2 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--ob-text-muted)]",
					children: brief.summary
				}),
				brief && (brief.blockers.length > 0 || brief.open.length > 0) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-2 flex flex-col gap-1.5",
					children: [brief.blockers.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-[var(--ob-danger)]",
						children: ["Blockers: ", brief.blockers.join("; ")]
					}), brief.open.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-[var(--ob-text-muted)]",
						children: ["Open: ", brief.open.slice(-6).join("; ")]
					})]
				}),
				recentCheckpoints.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
					className: "flex flex-col gap-1.5",
					children: recentCheckpoints.map((checkpoint) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
						className: "rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-[var(--ob-text-subtle)]",
							children: [
								checkpoint.seqLabel,
								" · ",
								checkpoint.kind,
								checkpoint.harness ? ` · ${checkpoint.harness}` : "",
								checkpoint.pending ? " · waiting to sync" : ""
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "mt-0.5 whitespace-pre-wrap break-words text-xs text-[var(--ob-text)]",
							children: [checkpoint.title ? `${checkpoint.title}: ` : "", checkpoint.summary]
						})]
					}, checkpoint.id))
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-2 flex flex-wrap items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void copy(),
						className: "inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: [copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { size: 12 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, { size: 12 }), copied ? "Copied handoff" : "Copy handoff for the next agent"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setAdding((value) => !value),
						className: "inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Waypoints, { size: 12 }), "Record checkpoint"]
					})]
				}),
				adding && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: saveCheckpoint,
					className: "mt-2 flex flex-col gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex flex-wrap gap-1.5",
							children: CHECKPOINT_KINDS.map((option) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setKind(option),
								className: `rounded-full border px-2.5 py-0.5 text-[10px] font-medium capitalize ${kind === option ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)]"}`,
								children: option
							}, option))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
							value: summary,
							onChange: (event) => setSummary(event.target.value),
							rows: 2,
							maxLength: 8e3,
							placeholder: "What changed since the last checkpoint?",
							className: "resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: next,
							onChange: (event) => setNext(event.target.value),
							maxLength: 2e3,
							placeholder: "Next step (optional)",
							className: "h-8 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-xs text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "submit",
								disabled: saving || !summary.trim(),
								className: "rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40",
								children: saving ? "Saving…" : "Save checkpoint"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setAdding(false),
								className: "rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]",
								children: "Cancel"
							})]
						})
					]
				}),
				error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-xs text-[var(--ob-danger)]",
					children: error
				})
			]
		})]
	});
}
function AgentSessionPage() {
	const { signedIn, sessionId, messages, session, handoff, offline } = Route.useLoaderData();
	const router = useRouter();
	const navigate = useNavigate();
	const [draft, setDraft] = (0, import_react.useState)("");
	const [sending, setSending] = (0, import_react.useState)(false);
	const [title, setTitle] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [messageShareId, setMessageShareId] = (0, import_react.useState)(null);
	const [cachedThread, setCachedThread] = (0, import_react.useState)(null);
	const [pendingSession, setPendingSession] = (0, import_react.useState)(null);
	const [pendingMessages, setPendingMessages] = (0, import_react.useState)([]);
	const [pendingCheckpoints, setPendingCheckpoints] = (0, import_react.useState)([]);
	const bottomRef = (0, import_react.useRef)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const localMode = offline || !signedIn;
	const current = pendingSession ? pendingSession : localMode ? cachedThread?.session ?? null : session;
	(0, import_react.useEffect)(() => {
		setTitle(current?.title ?? "");
	}, [current?.title]);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn) return;
		writeCache(`agent:session:${sessionId}`, session ? [session] : []);
		writeCache(`agent:messages:${sessionId}`, messages);
		writeCache(`agent:handoff:${sessionId}`, handoff ? [handoff] : []);
	}, [
		offline,
		signedIn,
		sessionId,
		session,
		messages,
		handoff
	]);
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		Promise.all([
			getLocalAgentSession(sessionId),
			listLocalAgentMessages(sessionId),
			listLocalAgentCheckpoints(sessionId)
		]).then(([row, localMessages, localCheckpoints]) => {
			if (state.cancelled) return;
			setPendingSession(row);
			setPendingMessages(localMessages);
			setPendingCheckpoints(localCheckpoints);
		});
		return () => {
			state.cancelled = true;
		};
	}, [sessionId]);
	(0, import_react.useEffect)(() => {
		if (!localMode) return;
		const state = { cancelled: false };
		Promise.all([
			readCache(`agent:session:${sessionId}`),
			readCache(`agent:messages:${sessionId}`),
			readCache(`agent:handoff:${sessionId}`)
		]).then(([cachedSessions, cachedMessages, cachedHandoffs]) => {
			if (state.cancelled) return;
			setCachedThread({
				session: cachedSessions.find((row) => row.id === sessionId) ?? null,
				messages: cachedMessages,
				handoff: cachedHandoffs[0] ?? null
			});
		});
		return () => {
			state.cancelled = true;
		};
	}, [localMode, sessionId]);
	(0, import_react.useEffect)(() => {
		if (localMode || syncing.current) return;
		if (!(Boolean(pendingSession) || pendingMessages.length > 0 || pendingCheckpoints.length > 0)) return;
		syncing.current = true;
		(async () => {
			try {
				if (pendingSession?.pendingDelete) {
					await deleteAgentSession({ data: { id: sessionId } });
					await deleteLocalAgentSession(sessionId);
					setPendingSession(null);
					await router.invalidate();
					return;
				}
				if (pendingSession?.pendingAction === "create") {
					await createAgentSession({ data: {
						id: sessionId,
						title: pendingSession.title,
						workspaceId: pendingSession.workspaceId
					} });
					if (pendingSession.isPublic) await setAgentSessionPublic({ data: {
						id: sessionId,
						isPublic: true
					} });
					await deleteLocalAgentSession(sessionId);
					setPendingSession(null);
				} else if (pendingSession?.pendingAction === "update") {
					await updateAgentSession({ data: {
						id: sessionId,
						title: pendingSession.title,
						isPinned: pendingSession.isPinned
					} });
					await setAgentSessionPublic({ data: {
						id: sessionId,
						isPublic: pendingSession.isPublic
					} });
					await deleteLocalAgentSession(sessionId);
					setPendingSession(null);
				}
				for (const message of pendingMessages) {
					await postAgentMessage({ data: {
						sessionId,
						content: message.content
					} });
					await deleteLocalAgentMessage(message.id);
					setPendingMessages((rows) => rows.filter((row) => row.id !== message.id));
				}
				for (const checkpoint of pendingCheckpoints) {
					await addAgentCheckpoint({ data: {
						id: sessionId,
						summary: checkpoint.summary,
						next: checkpoint.next,
						kind: checkpoint.kind
					} });
					await deleteLocalAgentCheckpoint(checkpoint.id);
					setPendingCheckpoints((rows) => rows.filter((row) => row.id !== checkpoint.id));
				}
				await router.invalidate();
			} catch {} finally {
				syncing.current = false;
			}
		})();
	}, [
		offline,
		signedIn,
		sessionId,
		pendingSession,
		pendingMessages,
		pendingCheckpoints,
		router,
		onlineTick
	]);
	const baseMessages = (0, import_react.useMemo)(() => {
		if (pendingSession?.pendingDelete) return [];
		return localMode ? cachedThread?.messages ?? [] : messages;
	}, [
		pendingSession,
		localMode,
		cachedThread,
		messages
	]);
	const allMessages = (0, import_react.useMemo)(() => [...baseMessages, ...pendingMessages], [baseMessages, pendingMessages]);
	const displayHandoff = (0, import_react.useMemo)(() => {
		if (pendingSession?.pendingDelete) return null;
		return localMode ? cachedThread?.handoff ?? null : handoff;
	}, [
		pendingSession,
		localMode,
		cachedThread,
		handoff
	]);
	(0, import_react.useEffect)(() => {
		bottomRef.current?.scrollIntoView({ block: "end" });
	}, [allMessages.length]);
	const signature = `${messages.length}:${messages[messages.length - 1]?.id ?? ""}`;
	const signatureRef = (0, import_react.useRef)(signature);
	signatureRef.current = signature;
	(0, import_react.useEffect)(() => {
		if (!signedIn || offline) return;
		const tick = async () => {
			if (document.hidden) return;
			try {
				const latest = await listAgentMessages({ data: { sessionId } });
				const next = `${latest.length}:${latest[latest.length - 1]?.id ?? ""}`;
				if (next !== signatureRef.current) {
					signatureRef.current = next;
					await router.invalidate();
				}
			} catch {}
		};
		const interval = window.setInterval(() => void tick(), 1e4);
		const onVisible = () => void tick();
		document.addEventListener("visibilitychange", onVisible);
		window.addEventListener("focus", onVisible);
		return () => {
			window.clearInterval(interval);
			document.removeEventListener("visibilitychange", onVisible);
			window.removeEventListener("focus", onVisible);
		};
	}, [
		signedIn,
		offline,
		sessionId,
		router
	]);
	const queueSessionUpdate = async (patch) => {
		if (!current) return;
		const queued = buildPendingAgentUpdate(current, patch);
		await saveLocalAgentSession(queued);
		setPendingSession(queued);
	};
	const saveTitle = async () => {
		const next = title.trim();
		if (!next || next === current?.title || busy) return;
		setBusy(true);
		try {
			if (!localMode) try {
				await updateAgentSession({ data: {
					id: sessionId,
					title: next
				} });
				await router.invalidate();
				return;
			} catch {}
			await queueSessionUpdate({ title: next });
		} finally {
			setBusy(false);
		}
	};
	const togglePin = async () => {
		if (!current || busy) return;
		setBusy(true);
		try {
			if (!localMode) try {
				await updateAgentSession({ data: {
					id: sessionId,
					isPinned: !current.isPinned
				} });
				await router.invalidate();
				return;
			} catch {}
			await queueSessionUpdate({ isPinned: !current.isPinned });
		} finally {
			setBusy(false);
		}
	};
	const togglePublic = async () => {
		if (!current || busy) return;
		setBusy(true);
		try {
			if (!localMode) try {
				await setAgentSessionPublic({ data: {
					id: sessionId,
					isPublic: !current.isPublic
				} });
				await router.invalidate();
				return;
			} catch {}
			await queueSessionUpdate({ isPublic: !current.isPublic });
		} finally {
			setBusy(false);
		}
	};
	const toggleMessagePublic = async (message) => {
		if (localMode || messageShareId) return;
		setMessageShareId(message.id);
		try {
			const next = !message.isPublic;
			await setAgentMessagePublic({ data: {
				sessionId,
				messageId: message.id,
				isPublic: next
			} });
			if (next) await navigator.clipboard.writeText(`${window.location.origin}/agents/chat/${sessionId}__${message.id}`).catch(() => {});
			await router.invalidate();
		} catch {} finally {
			setMessageShareId(null);
		}
	};
	const remove = async () => {
		if (busy) return;
		setBusy(true);
		try {
			try {
				if (localMode) throw new Error("offline");
				await deleteAgentSession({ data: { id: sessionId } });
				await router.invalidate();
			} catch {
				if (current) {
					const tombstone = buildPendingAgentDelete(current);
					await saveLocalAgentSession(tombstone);
					setPendingSession(tombstone);
				}
			}
			await navigate({ to: "/agents" });
		} finally {
			setBusy(false);
		}
	};
	const saveCheckpoint = async (input) => {
		if (!localMode) try {
			await addAgentCheckpoint({ data: {
				id: sessionId,
				summary: input.summary,
				next: input.next,
				kind: input.kind
			} });
			await router.invalidate();
			return;
		} catch {}
		const queued = buildLocalAgentCheckpoint(sessionId, input);
		await saveLocalAgentCheckpoint(queued);
		setPendingCheckpoints((rows) => [...rows, queued]);
	};
	const send = async () => {
		const content = draft.trim();
		if (!content || sending) return;
		setSending(true);
		try {
			if (!localMode) try {
				await postAgentMessage({ data: {
					sessionId,
					content
				} });
				setDraft("");
				await router.invalidate();
				return;
			} catch {}
			const queued = buildLocalAgentMessage(sessionId, content);
			await saveLocalAgentMessage(queued);
			setPendingMessages((rows) => [...rows, queued]);
			setDraft("");
		} finally {
			setSending(false);
		}
	};
	if (!current) {
		if (localMode) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Session",
			description: "Conversation shared with your harness."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 22 }),
			title: offline ? "You are offline" : "Not saved on this device",
			description: offline ? "This session is not saved on this device. Open it again when you reconnect." : "Sign in to open this session, or start a new one here and it will save first.",
			action: offline ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		})] });
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Session not found",
			description: "It may have been removed."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
			to: "/agents",
			className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), " Back to sessions"]
		})] });
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex min-h-[70dvh] flex-col",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/agents",
						className: "mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 13 }), "All sessions"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								value: title,
								onChange: (event) => setTitle(event.target.value),
								onBlur: () => void saveTitle(),
								onKeyDown: (event) => {
									if (event.key === "Enter") {
										event.preventDefault();
										event.currentTarget.blur();
									}
								},
								placeholder: "Session name",
								maxLength: 120,
								className: "min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none transition-colors hover:border-[var(--ob-border)] focus:border-[var(--ob-primary)] focus:bg-[var(--ob-surface)]"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy,
								onClick: () => void togglePin(),
								"aria-label": current.isPinned ? "Unpin session" : "Pin session",
								className: `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${current.isPinned ? "text-[var(--ob-primary)]" : "text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"}`,
								children: current.isPinned ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PinOff, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pin, { size: 14 })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy,
								onClick: () => void togglePublic(),
								"aria-label": current.isPublic ? "Stop sharing session" : "Share session publicly",
								className: `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${current.isPublic ? "text-[var(--ob-success)]" : "text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"}`,
								children: current.isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 14 })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy,
								onClick: () => void remove(),
								"aria-label": "Delete session",
								className: "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
							})
						]
					}),
					current.isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-2 flex flex-wrap items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
							to: "/agents/session/$id",
							params: { id: sessionId },
							className: "rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
							children: "Public page"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CopyPublicLinkButton, { path: `/agents/session/${sessionId}` })]
					})
				]
			}),
			offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. New messages and checkpoints are saved on this device." })]
			}),
			pendingSession && !offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: pendingSession.pendingDelete ? "This session will be deleted when you reconnect." : "Saved on this device. It syncs when you reconnect." })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex-1 overflow-y-auto",
				children: [
					(displayHandoff || pendingCheckpoints.length > 0) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(HandoffPanel, {
						handoff: {
							...displayHandoff ?? {
								brief: null,
								checkpoints: [],
								markdown: ""
							},
							sessionId
						},
						pending: pendingCheckpoints,
						onSave: saveCheckpoint
					}),
					allMessages.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 22 }),
						title: "Nothing here yet",
						description: "Post the first message and any connected harness will see it on its next poll."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "flex flex-col gap-2 pb-4",
						children: allMessages.map((message) => {
							const mine = message.role === "user";
							if (message.role === "system") return null;
							const encrypted = isCiphertext(message.content);
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", {
								className: `flex ${mine ? "justify-end" : "justify-start"}`,
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: `max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${mine ? "border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text)]"}`,
									children: [
										!mine && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
											className: "mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
											children: [message.role, message.author ? ` · ${message.author}` : ""]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "whitespace-pre-wrap break-words",
											children: encrypted ? "Encrypted message" : message.content
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "mt-1 flex items-center justify-end gap-1.5 text-[10px] text-[var(--ob-text-subtle)]",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "localOnly" in message && message.localOnly ? "Waiting to sync" : message.createdAt ? formatTimeLabel(message.createdAt) : "" }), !localMode && !("localOnly" in message && message.localOnly) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												disabled: messageShareId === message.id,
												onClick: () => void toggleMessagePublic(message),
												"aria-label": message.isPublic ? "Stop sharing message" : "Share message publicly",
												title: message.isPublic ? "Public link copied — click to stop sharing" : "Copy public message link",
												className: `flex h-4 w-4 items-center justify-center rounded transition-colors hover:text-[var(--ob-text)] disabled:opacity-50 ${message.isPublic ? "text-[var(--ob-success)]" : "text-[var(--ob-text-subtle)]"}`,
												children: message.isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 10 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 10 })
											})]
										})
									]
								})
							}, message.id);
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { ref: bottomRef })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: (event) => {
					event.preventDefault();
					send();
				},
				className: "sticky bottom-0 mt-4 flex items-end gap-2 border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] py-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: draft,
					onChange: (event) => setDraft(event.target.value),
					onKeyDown: (event) => {
						if (event.key === "Enter" && !event.shiftKey) {
							event.preventDefault();
							send();
						}
					},
					rows: 1,
					placeholder: "Message this session",
					className: "max-h-40 min-h-[42px] flex-1 resize-none rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					disabled: sending || !draft.trim(),
					"aria-label": "Send message",
					className: "flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, { size: 16 })
				})]
			})
		]
	});
}
export { AgentSessionPage as component };
