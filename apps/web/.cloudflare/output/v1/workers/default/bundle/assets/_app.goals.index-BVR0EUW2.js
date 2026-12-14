import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Bt as useLoginDrawer, F as deleteGoal, Gt as X, I as setGoalPublic, Lt as readCache, P as createGoal, R as updateGoal, Rt as writeCache, _ as Route, z as updateGoalStatus } from "./router-CiT7hlJn.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Target } from "./target-DqvS4wyP.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { t as WifiOff } from "./wifi-off-DmPP4O6i.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { c as saveLocalGoal, i as deleteLocalGoal, n as buildPendingGoalDelete, o as listLocalGoals, r as buildPendingGoalUpdate, t as buildLocalGoal } from "./goal-store-DE-GFI9-.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { t as formatDateLabel } from "./format-CU7iKhQo.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/components/goals/GoalComposer.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function GoalComposer({ open, onClose, workspaceId, signedIn, onLocalSaved }) {
	const router = useRouter();
	const [title, setTitle] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [priority, setPriority] = (0, import_react.useState)("medium");
	const [dueDate, setDueDate] = (0, import_react.useState)("");
	const [error, setError] = (0, import_react.useState)(null);
	const [busy, setBusy] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		const onKeyDown = (event) => {
			if (event.key === "Escape" && !busy) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		open,
		busy,
		onClose
	]);
	if (!open) return null;
	const submit = async (event) => {
		event.preventDefault();
		if (busy) return;
		setError(null);
		setBusy(true);
		try {
			if (!signedIn) {
				const goal = buildLocalGoal({
					title,
					description,
					priority,
					dueDate: dueDate || null,
					workspaceId
				});
				await saveLocalGoal(goal);
				onLocalSaved?.(goal);
			} else try {
				await createGoal({ data: {
					title,
					description,
					priority,
					dueDate: dueDate || null,
					workspaceId
				} });
				await router.invalidate();
			} catch {
				const goal = buildLocalGoal({
					title,
					description,
					priority,
					dueDate: dueDate || null,
					workspaceId
				});
				await saveLocalGoal(goal);
				onLocalSaved?.(goal);
			}
			setTitle("");
			setDescription("");
			setPriority("medium");
			setDueDate("");
			onClose();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the goal");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
			type: "button",
			"aria-label": "Close composer",
			className: "absolute inset-0 bg-black/50",
			onClick: () => {
				if (!busy) onClose();
			}
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
			onSubmit: submit,
			className: "relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-y-auto rounded-t-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-5 shadow-2xl sm:rounded-2xl",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-4 flex items-center justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-base font-semibold text-[var(--ob-text-strong)]",
						children: "New goal"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						"aria-label": "Close",
						onClick: onClose,
						className: "flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { size: 16 })
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: title,
					onChange: (event) => setTitle(event.target.value),
					placeholder: "Goal title",
					autoFocus: true,
					maxLength: 206,
					className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: description,
					onChange: (event) => setDescription(event.target.value),
					placeholder: "What does done look like?",
					rows: 4,
					className: "mt-3 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 grid gap-3 sm:grid-cols-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex flex-col gap-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]",
							children: "Priority"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
							value: priority,
							onChange: (event) => setPriority(event.target.value),
							className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "low",
									children: "Low"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "medium",
									children: "Medium"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "high",
									children: "High"
								})
							]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex flex-col gap-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]",
							children: "Due date"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "date",
							value: dueDate,
							onChange: (event) => setDueDate(event.target.value),
							className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
						})]
					})]
				}),
				!signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]",
					children: "This goal saves on this device first. Sign in whenever you want it to sync everywhere."
				}),
				error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
					children: error
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-4 flex items-center justify-end gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: onClose,
						disabled: busy,
						className: "rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60",
						children: "Cancel"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "submit",
						disabled: busy || !title.trim(),
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Saving…" : "Save goal"
					})]
				})
			]
		})]
	});
}
// src/routes/_app.goals.index.tsx?tsr-split=component
var STATUS_META = {
	todo: {
		label: "To do",
		className: "text-[var(--ob-text-muted)]"
	},
	in_progress: {
		label: "In progress",
		className: "text-[var(--ob-warning)]"
	},
	done: {
		label: "Done",
		className: "text-[var(--ob-success)]"
	},
	blocked: {
		label: "Blocked",
		className: "text-[var(--ob-danger)]"
	}
};
var FILTERS = [
	{
		value: "all",
		label: "All"
	},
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
function GoalsPage() {
	const { signedIn, goals, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const { open: openLogin } = useLoginDrawer();
	const router = useRouter();
	const [localGoals, setLocalGoals] = (0, import_react.useState)([]);
	const [cachedGoals, setCachedGoals] = (0, import_react.useState)([]);
	const [composerOpen, setComposerOpen] = (0, import_react.useState)(false);
	const [filter, setFilter] = (0, import_react.useState)("all");
	const [busyId, setBusyId] = (0, import_react.useState)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		listLocalGoals().then((rows) => {
			if (!cancelled) setLocalGoals(rows);
		});
		return () => {
			cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn) writeCache("goals", goals);
	}, [signedIn, goals]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		let cancelled = false;
		readCache("goals").then((rows) => {
			if (!cancelled) setCachedGoals(rows);
		});
		return () => {
			cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		if (!signedIn || localGoals.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const goal of localGoals) {
					if (goal.pendingDelete) {
						if (goal.pendingAction !== "create") await deleteGoal({ data: { id: goal.id } });
					} else if (goal.pendingAction === "update") {
						await updateGoal({ data: {
							id: goal.id,
							title: goal.title,
							description: goal.description,
							status: goal.status,
							priority: goal.priority,
							dueDate: goal.dueDate,
							tags: goal.tags
						} });
						if (goal.shareChanged) await setGoalPublic({ data: {
							id: goal.id,
							isPublic: goal.isPublic
						} });
					} else {
						await createGoal({ data: {
							id: goal.id,
							title: goal.title,
							description: goal.description,
							status: goal.status,
							priority: goal.priority,
							dueDate: goal.dueDate,
							tags: goal.tags,
							workspaceId: goal.workspaceId ?? active?.id ?? null
						} });
						if (goal.shareChanged) await setGoalPublic({ data: {
							id: goal.id,
							isPublic: goal.isPublic
						} });
					}
					await deleteLocalGoal(goal.id);
					pushed.push(goal.id);
				}
				setLocalGoals((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalGoals((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		signedIn,
		localGoals,
		active,
		router,
		onlineTick
	]);
	const allGoals = (0, import_react.useMemo)(() => {
		const localById = new Map(localGoals.map((row) => [row.id, row]));
		const deletedIds = new Set(localGoals.filter((row) => row.pendingDelete).map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const goal of goals) {
			if (deletedIds.has(goal.id)) continue;
			seen.add(goal.id);
			merged.push(localById.get(goal.id) ?? goal);
		}
		for (const goal of cachedGoals) {
			if (seen.has(goal.id) || deletedIds.has(goal.id)) continue;
			seen.add(goal.id);
			merged.push(localById.get(goal.id) ?? {
				...goal,
				cachedOnly: true
			});
		}
		for (const goal of localGoals) {
			if (seen.has(goal.id) || goal.pendingDelete) continue;
			seen.add(goal.id);
			merged.push(goal);
		}
		return merged;
	}, [
		goals,
		cachedGoals,
		localGoals
	]);
	const scoped = (0, import_react.useMemo)(() => offline || !signedIn ? allGoals : allGoals.filter((goal) => active ? goal.workspaceId === active.id : !goal.workspaceId), [
		allGoals,
		active,
		offline,
		signedIn
	]);
	const visible = (0, import_react.useMemo)(() => filter === "all" ? scoped : scoped.filter((goal) => goal.status === filter), [scoped, filter]);
	const changeStatus = async (goal, status) => {
		setBusyId(goal.id);
		try {
			if (goal.localOnly && goal.pendingAction !== "update") {
				const updated = {
					...goal,
					localOnly: true,
					status,
					updatedAt: (/* @__PURE__ */ new Date()).toISOString()
				};
				await saveLocalGoal(updated);
				setLocalGoals((rows) => rows.map((row) => row.id === goal.id ? updated : row));
			} else if (goal.localOnly || goal.cachedOnly) {
				const updated = buildPendingGoalUpdate(goal, { status });
				await saveLocalGoal(updated);
				setLocalGoals((rows) => rows.some((row) => row.id === goal.id) ? rows.map((row) => row.id === goal.id ? updated : row) : [updated, ...rows]);
			} else try {
				await updateGoalStatus({ data: {
					id: goal.id,
					status
				} });
				await router.invalidate();
			} catch {
				const updated = buildPendingGoalUpdate(goal, { status });
				await saveLocalGoal(updated);
				setLocalGoals((rows) => rows.some((row) => row.id === goal.id) ? rows.map((row) => row.id === goal.id ? updated : row) : [updated, ...rows]);
			}
		} finally {
			setBusyId(null);
		}
	};
	const remove = async (goal) => {
		setBusyId(goal.id);
		try {
			if (goal.localOnly && goal.pendingAction !== "update") {
				await deleteLocalGoal(goal.id);
				setLocalGoals((rows) => rows.filter((row) => row.id !== goal.id));
			} else try {
				await deleteGoal({ data: { id: goal.id } });
				await router.invalidate();
			} catch {
				const pending = buildPendingGoalDelete(goal);
				await saveLocalGoal(pending);
				setLocalGoals((rows) => rows.some((row) => row.id === goal.id) ? rows.map((row) => row.id === goal.id ? pending : row) : [pending, ...rows]);
			}
		} finally {
			setBusyId(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Goals",
			description: active ? `Track what matters in ${active.name}.` : "Turn intentions into tracked work with clear status and owners.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
					size: 16,
					strokeWidth: 2.5
				}), "New goal"]
			})
		}),
		offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing goals saved on this device." })]
		}) : !signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Goals save on this device first. Nothing is lost when the network drops." }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: openLogin,
					className: "font-semibold text-[var(--ob-primary)] hover:underline",
					children: "Sign in to sync"
				})
			]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "mb-5 flex flex-wrap gap-1.5",
			children: FILTERS.map((option) => {
				const count = option.value === "all" ? scoped.length : scoped.filter((goal) => goal.status === option.value).length;
				const isActive = filter === option.value;
				return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					"aria-pressed": isActive,
					onClick: () => setFilter(option.value),
					className: `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${isActive ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
					children: [option.label, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "ml-1.5 text-[var(--ob-text-subtle)]",
						children: count
					})]
				}, option.value);
			})
		}),
		visible.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Target, { size: 22 }),
			title: filter === "all" ? "No goals yet" : "Nothing here yet",
			description: filter === "all" ? "Start with one goal. It is kept on this device and syncs when you sign in." : "Try another filter or add a goal in this state.",
			action: filter === "all" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Create your first goal"
			}) : void 0
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
			className: "flex flex-col gap-2",
			children: visible.map((goal) => {
				const meta = STATUS_META[goal.status];
				const due = formatDateLabel(goal.dueDate);
				return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "group flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
							value: goal.status,
							disabled: busyId === goal.id,
							onChange: (event) => changeStatus(goal, event.target.value),
							"aria-label": "Goal status",
							className: `rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-1 text-xs font-medium outline-none ${meta.className}`,
							children: Object.keys(STATUS_META).map((status) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: status,
								className: "text-[var(--ob-text)]",
								children: STATUS_META[status].label
							}, status))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: `truncate text-sm font-semibold ${goal.status === "done" ? "text-[var(--ob-text-subtle)] line-through" : "text-[var(--ob-text-strong)]"}`,
								children: goal.localOnly ? goal.title : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
									to: "/goals/$id",
									params: { id: goal.id },
									className: "hover:underline",
									children: goal.title
								})
							}), goal.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "truncate text-xs text-[var(--ob-text-muted)]",
								children: goal.description
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [
								goal.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: goal.pendingAction === "update" ? "Waiting to sync" : "On this device"
								}),
								goal.cachedOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: "Saved copy"
								}),
								goal.priority !== "medium" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
									children: goal.priority
								}),
								due && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] text-[var(--ob-text-subtle)]",
									children: due
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									"aria-label": "Move goal to trash",
									disabled: busyId === goal.id,
									onClick: () => remove(goal),
									className: "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
								})
							]
						})
					]
				}, goal.id);
			})
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(GoalComposer, {
			open: composerOpen,
			onClose: () => setComposerOpen(false),
			workspaceId: active?.id ?? null,
			signedIn,
			onLocalSaved: (goal) => setLocalGoals((rows) => [{
				...goal,
				localOnly: true
			}, ...rows])
		})
	] });
}
export { GoalsPage as component };
