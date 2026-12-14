import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Lt as readCache, Rt as writeCache, Tt as Route, en as useNavigate } from "./router-CiT7hlJn.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Workflow } from "./workflow-t2SOtb9T.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { i as deleteLocalFlow, o as listLocalFlows, s as saveLocalFlow, t as buildLocalFlow } from "./flow-store-CoCB7LCl.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
import { Un as createFlow, Wn as deleteFlow, Xn as installSharedFlow, ar as uninstallSharedFlow, nr as setFlowPublic, or as updateFlow } from "./api-v1-zb3c3I23.js";
// src/routes/_app.flows.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var FLOW_KINDS = [
	"automation",
	"agent",
	"template"
];
function FlowsPage() {
	const { signedIn, flows, installedIds, discover, offline } = Route.useLoaderData();
	const router = useRouter();
	const navigate = useNavigate();
	const [localFlows, setLocalFlows] = (0, import_react.useState)([]);
	const [cachedFlows, setCachedFlows] = (0, import_react.useState)([]);
	const [creating, setCreating] = (0, import_react.useState)(false);
	const [name, setName] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [kind, setKind] = (0, import_react.useState)("automation");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [installBusyId, setInstallBusyId] = (0, import_react.useState)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		listLocalFlows().then((rows) => {
			if (!state.cancelled) setLocalFlows(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) writeCache("flows", flows);
	}, [
		signedIn,
		offline,
		flows
	]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		const state = { cancelled: false };
		readCache("flows").then((rows) => {
			if (!state.cancelled) setCachedFlows(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn || localFlows.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const flow of localFlows) {
					if (flow.pendingDelete) {
						if (flow.pendingAction !== "create") await deleteFlow({ data: { id: flow.id } });
					} else if (flow.pendingAction === "update") {
						await updateFlow({ data: {
							id: flow.id,
							name: flow.name,
							description: flow.description,
							steps: flow.detailSteps ?? [],
							triggers: flow.detailTriggers ?? []
						} });
						await setFlowPublic({ data: {
							id: flow.id,
							isPublic: flow.isPublic
						} });
					} else {
						await createFlow({ data: {
							id: flow.id,
							name: flow.name,
							description: flow.description,
							kind: flow.kind
						} });
						if (flow.detailSteps || flow.detailTriggers) await updateFlow({ data: {
							id: flow.id,
							steps: flow.detailSteps ?? [],
							triggers: flow.detailTriggers ?? []
						} });
						await setFlowPublic({ data: {
							id: flow.id,
							isPublic: flow.isPublic
						} });
					}
					await deleteLocalFlow(flow.id);
					pushed.push(flow.id);
				}
				setLocalFlows((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalFlows((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		offline,
		signedIn,
		localFlows,
		router,
		onlineTick
	]);
	const allFlows = (0, import_react.useMemo)(() => {
		const localById = new Map(localFlows.map((row) => [row.id, row]));
		const deletedIds = new Set(localFlows.filter((row) => row.pendingDelete).map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const flow of flows) {
			if (deletedIds.has(flow.id)) continue;
			seen.add(flow.id);
			merged.push(localById.get(flow.id) ?? {
				...flow,
				installed: installedIds.includes(flow.id)
			});
		}
		for (const flow of cachedFlows) {
			if (seen.has(flow.id) || deletedIds.has(flow.id)) continue;
			seen.add(flow.id);
			merged.push(localById.get(flow.id) ?? {
				...flow,
				cachedOnly: true
			});
		}
		for (const flow of localFlows) {
			if (seen.has(flow.id) || flow.pendingDelete) continue;
			seen.add(flow.id);
			merged.push(flow);
		}
		return merged;
	}, [
		flows,
		cachedFlows,
		localFlows
	]);
	const refreshLocal = async () => {
		setLocalFlows(await listLocalFlows());
	};
	const submit = async (event) => {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			if (signedIn && !offline) {
				const { id } = await createFlow({ data: {
					name,
					description,
					kind
				} });
				setCreating(false);
				setName("");
				setDescription("");
				setKind("automation");
				await router.invalidate();
				await navigate({
					to: "/flows/$id",
					params: { id }
				});
				return;
			}
			const local = buildLocalFlow({
				name,
				description,
				kind
			});
			await saveLocalFlow(local);
			await refreshLocal();
			setCreating(false);
			setName("");
			setDescription("");
			setKind("automation");
		} catch {
			const local = buildLocalFlow({
				name,
				description,
				kind
			});
			await saveLocalFlow(local);
			await refreshLocal();
			setCreating(false);
			setName("");
			setDescription("");
			setKind("automation");
		} finally {
			setBusy(false);
		}
	};
	const toggleShared = async (flowId) => {
		if (installBusyId) return;
		setInstallBusyId(flowId);
		try {
			if (installedIds.includes(flowId)) await uninstallSharedFlow({ data: { id: flowId } });
			else await installSharedFlow({ data: { id: flowId } });
			await router.invalidate();
		} catch {} finally {
			setInstallBusyId(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Flows",
			description: "Automations that run the busywork while you do the real work.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setCreating(true),
				className: "inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
					size: 16,
					strokeWidth: 2.5
				}), "New flow"]
			})
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing flows saved on this device." })]
		}),
		allFlows.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Workflow, { size: 22 }),
			title: !signedIn && !offline ? "No flows on this device yet" : "No flows yet",
			description: !signedIn && !offline ? "Flows you build are saved here first. Sign in later and they will follow you to every device." : "Write down the triggers and steps once, then reuse them whenever the work comes back.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setCreating(true),
				className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Create your first flow"
			})
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "grid gap-3 sm:grid-cols-2",
			children: allFlows.map((flow) => {
				const cardClass = "flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-primary)]/50";
				const body = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "text-sm font-semibold text-[var(--ob-text-strong)]",
						children: flow.name || "Untitled flow"
					}),
					flow.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "line-clamp-2 text-sm text-[var(--ob-text-muted)]",
						children: flow.description
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-auto flex flex-wrap items-center gap-1.5 pt-1",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ob-text-subtle)]",
								children: flow.kind
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: `rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${flow.isPublic ? "border-[var(--ob-success)] text-[var(--ob-success)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)]"}`,
								children: flow.isPublic ? "Public" : "Private"
							}),
							flow.installed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-full border border-[var(--ob-primary)]/50 px-2 py-0.5 text-[10px] font-medium text-[var(--ob-primary)]",
								children: "Installed"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
								children: [
									flow.stepCount,
									" ",
									flow.stepCount === 1 ? "step" : "steps"
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
								children: [
									flow.triggerCount,
									" ",
									flow.triggerCount === 1 ? "trigger" : "triggers"
								]
							}),
							flow.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
								children: flow.pendingAction === "update" ? "Waiting to sync" : "On this device"
							}),
							flow.cachedOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
								children: "Saved copy"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "ml-auto text-[11px] text-[var(--ob-text-subtle)]",
								children: formatRelativeTime(flow.updatedAt)
							})
						]
					})
				] });
				if (flow.localOnly && flow.pendingAction !== "update") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: cardClass,
					children: body
				}, flow.id);
				return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/flows/$id",
					params: { id: flow.id },
					className: cardClass,
					children: body
				}, flow.id);
			})
		}),
		signedIn && !offline && discover.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
			className: "mt-8",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-sm font-semibold text-[var(--ob-text-strong)]",
					children: "Discover"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-1 text-sm text-[var(--ob-text-muted)]",
					children: "Public flows shared by others. Install one to let it run here."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-3 grid gap-3 sm:grid-cols-2",
					children: discover.map((flow) => {
						const installed = installedIds.includes(flow.id);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
									className: "text-sm font-semibold text-[var(--ob-text-strong)]",
									children: flow.name || "Untitled flow"
								}),
								flow.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "line-clamp-2 text-sm text-[var(--ob-text-muted)]",
									children: flow.description
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-auto flex flex-wrap items-center gap-1.5 pt-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ob-text-subtle)]",
											children: flow.kind
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
											children: [
												flow.installCount,
												" ",
												flow.installCount === 1 ? "install" : "installs"
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: installBusyId === flow.id,
											onClick: () => void toggleShared(flow.id),
											className: `ml-auto rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${installed ? "border-[var(--ob-primary)]/50 text-[var(--ob-primary)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
											children: installed ? "Installed" : "Install"
										})
									]
								})
							]
						}, flow.id);
					})
				})
			]
		}),
		creating && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				"aria-label": "Close",
				className: "absolute inset-0 bg-black/50",
				onClick: () => {
					if (!busy) setCreating(false);
				}
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: submit,
				className: "relative w-full max-w-md rounded-t-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-5 shadow-2xl sm:rounded-2xl",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "mb-3 text-base font-semibold text-[var(--ob-text-strong)]",
						children: "New flow"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: name,
						onChange: (event) => setName(event.target.value),
						placeholder: "Weekly project review",
						autoFocus: true,
						maxLength: 200,
						className: "w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						value: description,
						onChange: (event) => setDescription(event.target.value),
						rows: 3,
						placeholder: "What does this flow take care of?",
						className: "mt-2 w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-2 flex flex-wrap gap-1.5",
						children: FLOW_KINDS.map((value) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setKind(value),
							className: `rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${kind === value ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"}`,
							children: value
						}, value))
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-xs text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex items-center justify-end gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setCreating(false),
							disabled: busy,
							className: "rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60",
							children: "Cancel"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "submit",
							disabled: busy,
							className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
							children: busy ? "Creating…" : "Create flow"
						})]
					})
				]
			})]
		})
	] });
}
export { FlowsPage as component };
