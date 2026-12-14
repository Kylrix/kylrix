import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, F as deleteGoal, I as setGoalPublic, L as setGoalReminderEnabled, Lt as readCache, P as createGoal, R as updateGoal, en as useNavigate, g as Route } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as Bell } from "./bell-CGq25zCX.js";
import { t as BellOff } from "./bell-off-BV4IemjN.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { t as Target } from "./target-DqvS4wyP.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as CopyPublicLinkButton } from "./CopyPublicLinkButton-B1q1lq8p.js";
import { t as ObjectFlowMenu } from "./ObjectFlowMenu-D19RFBDM.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as formatDateLabel } from "./format-CU7iKhQo.js";
import { a as getLocalGoal, c as saveLocalGoal, i as deleteLocalGoal, n as buildPendingGoalDelete, r as buildPendingGoalUpdate } from "./goal-store-DE-GFI9-.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/routes/_app.goals.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var STATUS_OPTIONS = [
	{
		value: "todo",
		label: "To do"
	},
	{
		value: "in_progress",
		label: "In progress"
	},
	{
		value: "done",
		label: "Done"
	},
	{
		value: "blocked",
		label: "Blocked"
	}
];
var PRIORITIES = [
	"low",
	"medium",
	"high"
];
function GoalDetailPage() {
	const { signedIn, goal, offline } = Route.useLoaderData();
	const { id } = Route.useParams();
	const router = useRouter();
	const navigate = useNavigate();
	const [title, setTitle] = (0, import_react.useState)(goal?.title ?? "");
	const [description, setDescription] = (0, import_react.useState)(goal?.description ?? "");
	const [status, setStatus] = (0, import_react.useState)(goal?.status ?? "todo");
	const [priority, setPriority] = (0, import_react.useState)(goal?.priority ?? "medium");
	const [dueDate, setDueDate] = (0, import_react.useState)(goal?.dueDate?.slice(0, 10) ?? "");
	const [tags, setTags] = (0, import_react.useState)(goal?.tags ?? []);
	const [tagDraft, setTagDraft] = (0, import_react.useState)("");
	const [isPublic, setIsPublic] = (0, import_react.useState)(goal?.isPublic ?? false);
	const [reminderEnabled, setReminderEnabled] = (0, import_react.useState)(goal?.reminderEnabled ?? true);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [saved, setSaved] = (0, import_react.useState)(false);
	const [confirmDelete, setConfirmDelete] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [cachedGoal, setCachedGoal] = (0, import_react.useState)(null);
	const [pendingGoal, setPendingGoal] = (0, import_react.useState)(null);
	const [offlineTitle, setOfflineTitle] = (0, import_react.useState)("");
	const [offlineDescription, setOfflineDescription] = (0, import_react.useState)("");
	const [offlineStatus, setOfflineStatus] = (0, import_react.useState)("todo");
	const [offlinePriority, setOfflinePriority] = (0, import_react.useState)("medium");
	const [offlineDueDate, setOfflineDueDate] = (0, import_react.useState)("");
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const localMode = offline || !signedIn;
	(0, import_react.useEffect)(() => {
		if (!localMode) return;
		const state = { cancelled: false };
		(async () => {
			const local = await getLocalGoal(id);
			if (state.cancelled) return;
			if (local) {
				setCachedGoal(local);
				return;
			}
			const rows = await readCache("goals");
			setCachedGoal(rows.find((row) => row.id === id) ?? null);
		})();
		return () => {
			state.cancelled = true;
		};
	}, [localMode, id]);
	(0, import_react.useEffect)(() => {
		if (localMode) return;
		const state = { cancelled: false };
		getLocalGoal(id).then((local) => {
			if (state.cancelled || !local) return;
			setPendingGoal(local);
			setTitle(local.title);
			setDescription(local.description);
			setStatus(local.status);
			setPriority(local.priority);
			setDueDate(local.dueDate?.slice(0, 10) ?? "");
			setTags(local.tags);
			setIsPublic(local.isPublic);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, id]);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn || syncing.current) return;
		const state = { cancelled: false };
		(async () => {
			const local = await getLocalGoal(id);
			if (!local) return;
			syncing.current = true;
			try {
				if (local.pendingDelete) {
					if (local.pendingAction !== "create") await deleteGoal({ data: { id: local.id } });
				} else if (local.pendingAction === "create") {
					await createGoal({ data: {
						id: local.id,
						title: local.title,
						description: local.description,
						status: local.status,
						priority: local.priority,
						dueDate: local.dueDate,
						tags: local.tags,
						workspaceId: local.workspaceId
					} });
					if (local.shareChanged) await setGoalPublic({ data: {
						id: local.id,
						isPublic: local.isPublic
					} });
				} else {
					await updateGoal({ data: {
						id: local.id,
						title: local.title,
						description: local.description,
						status: local.status,
						priority: local.priority,
						dueDate: local.dueDate,
						tags: local.tags
					} });
					if (local.shareChanged) await setGoalPublic({ data: {
						id: local.id,
						isPublic: local.isPublic
					} });
				}
				await deleteLocalGoal(id);
				setPendingGoal(null);
				await router.invalidate();
			} catch {} finally {
				syncing.current = false;
			}
		})();
		return () => {
			state.cancelled = true;
		};
	}, [
		onlineTick,
		offline,
		signedIn,
		id,
		router
	]);
	(0, import_react.useEffect)(() => {
		if (!localMode || !cachedGoal) return;
		setOfflineTitle(cachedGoal.title);
		setOfflineDescription(cachedGoal.description);
		setOfflineStatus(cachedGoal.status);
		setOfflinePriority(cachedGoal.priority);
		setOfflineDueDate(cachedGoal.dueDate?.slice(0, 10) ?? "");
	}, [localMode, cachedGoal]);
	const saveOffline = async () => {
		if (!cachedGoal || busy) return;
		const dueDateValue = offlineDueDate ? (/* @__PURE__ */ new Date(`${offlineDueDate}T00:00:00`)).toISOString() : null;
		if (offlineTitle === cachedGoal.title && offlineDescription === cachedGoal.description && offlineStatus === cachedGoal.status && offlinePriority === cachedGoal.priority && dueDateValue === cachedGoal.dueDate) return;
		setBusy(true);
		try {
			const base = cachedGoal;
			const local = buildPendingGoalUpdate(base, {
				title: offlineTitle,
				description: offlineDescription,
				status: offlineStatus,
				priority: offlinePriority,
				dueDate: dueDateValue
			}, Boolean(base.shareChanged));
			await saveLocalGoal(local);
			setCachedGoal(local);
			setSaved(true);
		} finally {
			setBusy(false);
		}
	};
	(0, import_react.useEffect)(() => {
		setTitle(goal?.title ?? "");
		setDescription(goal?.description ?? "");
		setStatus(goal?.status ?? "todo");
		setPriority(goal?.priority ?? "medium");
		setDueDate(goal?.dueDate?.slice(0, 10) ?? "");
		setTags(goal?.tags ?? []);
		setIsPublic(goal?.isPublic ?? false);
	}, [
		goal?.id,
		goal?.title,
		goal?.description,
		goal?.status,
		goal?.priority,
		goal?.dueDate,
		goal?.isPublic
	]);
	if (localMode) {
		if (!cachedGoal) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Target, { size: 22 }),
			title: offline ? "You are offline" : "Not saved on this device",
			description: offline ? "This goal is not saved on this device. Open it again when you reconnect." : "Sign in to open this goal, or create it again and it will save here first.",
			action: offline ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		});
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
			to: "/goals",
			className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to goals"]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-3 flex flex-wrap items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: "Saved copy"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
							children: STATUS_OPTIONS.find((option) => option.value === cachedGoal.status)?.label ?? cachedGoal.status
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "ml-auto text-[11px] text-[var(--ob-text-subtle)]",
							children: formatDateLabel(cachedGoal.dueDate)
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: offlineTitle,
					onChange: (event) => setOfflineTitle(event.target.value),
					placeholder: "Goal title",
					maxLength: 206,
					className: "w-full bg-transparent text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: offlineDescription,
					onChange: (event) => setOfflineDescription(event.target.value),
					placeholder: "What does done look like?",
					rows: 5,
					className: "mt-3 w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-4 flex flex-wrap items-end gap-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
							children: ["Status", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
								value: offlineStatus,
								onChange: (event) => setOfflineStatus(event.target.value),
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]",
								children: STATUS_OPTIONS.map((option) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: option.value,
									children: option.label
								}, option.value))
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
							children: ["Priority", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
								value: offlinePriority,
								onChange: (event) => setOfflinePriority(event.target.value),
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] capitalize outline-none focus:border-[var(--ob-primary)]",
								children: PRIORITIES.map((value) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value,
									children: value
								}, value))
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
							children: ["Due date", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "date",
								value: offlineDueDate,
								onChange: (event) => setOfflineDueDate(event.target.value),
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-4 flex items-center justify-end gap-2 border-t border-[var(--ob-border)] pt-4",
					children: [saved && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-xs text-[var(--ob-success)]",
						children: "Saved on this device"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => void saveOffline(),
						disabled: busy,
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Saving…" : "Save"
					})]
				}),
				cachedGoal.tags.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-4 flex flex-wrap gap-1.5",
					children: cachedGoal.tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
						children: tag
					}, tag))
				})
			]
		})] });
	}
	if (!goal) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
		title: "Goal not found",
		description: "It may have been moved to trash."
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
		to: "/goals",
		className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to goals"]
	})] });
	const save = async () => {
		if (busy || !title.trim()) return;
		setBusy(true);
		setError(null);
		const base = pendingGoal ?? goal;
		try {
			await updateGoal({ data: {
				id,
				title,
				description,
				status,
				priority,
				dueDate: dueDate ? (/* @__PURE__ */ new Date(`${dueDate}T00:00:00`)).toISOString() : null,
				tags
			} });
			await deleteLocalGoal(id);
			setPendingGoal(null);
			await router.invalidate();
			setSaved(true);
		} catch {
			const local = buildPendingGoalUpdate(base, {
				title,
				description,
				status,
				priority,
				dueDate: dueDate ? (/* @__PURE__ */ new Date(`${dueDate}T00:00:00`)).toISOString() : null,
				tags
			}, Boolean(pendingGoal?.shareChanged));
			await saveLocalGoal(local);
			setPendingGoal(local);
			setSaved(true);
		} finally {
			setBusy(false);
		}
	};
	const toggleShare = async () => {
		setBusy(true);
		setError(null);
		const base = pendingGoal ?? goal;
		try {
			const result = await setGoalPublic({ data: {
				id,
				isPublic: !isPublic
			} });
			setIsPublic(result.isPublic);
			await deleteLocalGoal(id);
			setPendingGoal(null);
			await router.invalidate();
		} catch {
			const local = buildPendingGoalUpdate(base, { isPublic: !isPublic }, true);
			await saveLocalGoal(local);
			setPendingGoal(local);
			setIsPublic(!isPublic);
		} finally {
			setBusy(false);
		}
	};
	const toggleReminder = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const result = await setGoalReminderEnabled({ data: {
				id,
				enabled: !reminderEnabled
			} });
			setReminderEnabled(result.reminderEnabled);
			await router.invalidate();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not change this reminder");
		} finally {
			setBusy(false);
		}
	};
	const remove = async () => {
		setBusy(true);
		try {
			await deleteGoal({ data: { id } });
			await deleteLocalGoal(id);
			await router.invalidate();
			await navigate({ to: "/goals" });
		} catch {
			const local = buildPendingGoalDelete(pendingGoal ?? goal);
			await saveLocalGoal(local);
			setPendingGoal(local);
			await navigate({ to: "/goals" });
		} finally {
			setBusy(false);
		}
	};
	const selectClass = "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-3xl",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/goals",
					className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 15 }), "Goals"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-1.5",
					children: [
						isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/g/$id",
							params: { id },
							className: "inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 12 }), "Public page"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CopyPublicLinkButton, { path: `/g/${id}` })] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectFlowMenu, {
							kind: "goal",
							id,
							workspaceId: goal.workspaceId
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void toggleReminder(),
							disabled: busy,
							"aria-pressed": reminderEnabled,
							"aria-label": reminderEnabled ? "Turn off the due-date reminder" : "Remind me before the due date",
							className: `flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${reminderEnabled ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
							children: reminderEnabled ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bell, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BellOff, { size: 14 })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void toggleShare(),
							disabled: busy,
							"aria-pressed": isPublic,
							"aria-label": isPublic ? "Stop sharing publicly" : "Share publicly",
							className: `flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${isPublic ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
							children: isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 14 })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => {
								if (!confirmDelete) {
									setConfirmDelete(true);
									return;
								}
								setConfirmDelete(false);
								remove();
							},
							disabled: busy,
							"aria-label": confirmDelete ? "Confirm move to trash" : "Move goal to trash",
							title: confirmDelete ? "Click again to move to trash" : "Move goal to trash",
							className: `flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${confirmDelete ? "px-2 text-xs font-semibold text-[var(--ob-danger)]" : "w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]"}`,
							children: confirmDelete ? "Trash?" : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
						})
					]
				})]
			}),
			pendingGoal && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-xs text-[var(--ob-text-muted)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
					size: 13,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Saved on this device. It syncs automatically when you reconnect." })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: title,
						onChange: (event) => {
							setTitle(event.target.value);
							setSaved(false);
						},
						placeholder: "Goal title",
						maxLength: 206,
						className: "w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						value: description,
						onChange: (event) => {
							setDescription(event.target.value);
							setSaved(false);
						},
						placeholder: "What does done look like?",
						rows: 6,
						className: "mt-4 min-h-[140px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-end gap-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
								children: ["Status", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
									value: status,
									onChange: (event) => {
										setStatus(event.target.value);
										setSaved(false);
									},
									className: selectClass,
									children: STATUS_OPTIONS.map((option) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: option.value,
										children: option.label
									}, option.value))
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
								children: ["Priority", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
									value: priority,
									onChange: (event) => {
										setPriority(event.target.value);
										setSaved(false);
									},
									className: `${selectClass} capitalize`,
									children: PRIORITIES.map((value) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value,
										children: value
									}, value))
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
								children: ["Due date", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "date",
									value: dueDate,
									onChange: (event) => {
										setDueDate(event.target.value);
										setSaved(false);
									},
									className: selectClass
								})]
							})
						]
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-center gap-1.5",
						children: [tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: [tag, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => {
									setTags((current) => current.filter((item) => item !== tag));
									setSaved(false);
								},
								"aria-label": `Remove tag ${tag}`,
								className: "transition-colors hover:text-[var(--ob-danger)]",
								children: "×"
							})]
						}, tag)), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: tagDraft,
							onChange: (event) => setTagDraft(event.target.value),
							onKeyDown: (event) => {
								if (event.key === "Enter" || event.key === ",") {
									event.preventDefault();
									const tag = tagDraft.trim().toLowerCase();
									if (tag) {
										setTags((current) => current.includes(tag) ? current : [...current, tag]);
										setSaved(false);
									}
									setTagDraft("");
								}
							},
							placeholder: "Add tag",
							maxLength: 40,
							className: "w-20 rounded-full border border-dashed border-[var(--ob-border)] bg-transparent px-2 py-0.5 text-[10px] text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: goal.completedAt ? `Completed ${formatDateLabel(goal.completedAt)}` : "Not completed yet"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [saved && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-[var(--ob-success)]",
								children: pendingGoal ? "Saved on this device" : "Saved"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => void save(),
								disabled: busy || !title.trim(),
								className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
								children: busy ? "Saving…" : "Save"
							})]
						})]
					})
				]
			})
		]
	});
}
export { GoalDetailPage as component };
