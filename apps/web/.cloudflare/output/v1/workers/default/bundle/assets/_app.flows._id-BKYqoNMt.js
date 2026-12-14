import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Gt as X, Lt as readCache, Rt as writeCache, b as Route, en as useNavigate } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { t as Pencil } from "./pencil-VNXxs6UL.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { t as Workflow } from "./workflow-t2SOtb9T.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as CopyPublicLinkButton } from "./CopyPublicLinkButton-B1q1lq8p.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { a as getLocalFlow, i as deleteLocalFlow, n as buildPendingFlowDelete, r as buildPendingFlowUpdate, s as saveLocalFlow } from "./flow-store-CoCB7LCl.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
import { Un as createFlow, Wn as deleteFlow, Yn as installFlow, ir as uninstallFlow, nr as setFlowPublic, or as updateFlow, sr as updateFlowActivation, tr as runFlowNow } from "./api-v1-zb3c3I23.js";
// src/routes/_app.flows.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function StepList({ title, steps, empty, busy, onChange }) {
	const [adding, setAdding] = (0, import_react.useState)(false);
	const [stepTitle, setStepTitle] = (0, import_react.useState)("");
	const [stepDetail, setStepDetail] = (0, import_react.useState)("");
	const add = (event) => {
		event.preventDefault();
		const nextTitle = stepTitle.trim();
		if (!nextTitle) return;
		onChange([...steps, {
			title: nextTitle,
			detail: stepDetail.trim()
		}]);
		setStepTitle("");
		setStepDetail("");
		setAdding(false);
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-sm font-semibold text-[var(--ob-text-strong)]",
					children: title
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setAdding((value) => !value),
					className: "inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: [adding ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { size: 11 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { size: 11 }), adding ? "Cancel" : "Add"]
				})]
			}),
			steps.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-[var(--ob-text-muted)]",
				children: empty
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
				className: "mt-3 flex flex-col gap-2",
				children: steps.map((step, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "flex gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-muted)]",
							children: index + 1
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-sm font-medium text-[var(--ob-text-strong)]",
								children: step.title
							}), step.detail && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--ob-text-muted)]",
								children: step.detail
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							"aria-label": `Remove ${step.title}`,
							disabled: busy,
							onClick: () => onChange(steps.filter((_, i) => i !== index)),
							className: "flex h-6 w-6 shrink-0 items-center justify-center self-start rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-40",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { size: 13 })
						})
					]
				}, `${title}-${index}-${step.title}`))
			}),
			adding && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: add,
				className: "mt-3 flex flex-col gap-1.5 rounded-xl border border-dashed border-[var(--ob-border)] p-2.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: stepTitle,
						onChange: (event) => setStepTitle(event.target.value),
						placeholder: title === "Triggers" ? "When this happens…" : "What to do…",
						autoFocus: true,
						maxLength: 140,
						className: "rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						value: stepDetail,
						onChange: (event) => setStepDetail(event.target.value),
						rows: 2,
						placeholder: "Details (optional)",
						className: "resize-y rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-xs text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "submit",
						disabled: busy || !stepTitle.trim(),
						className: "self-end rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40",
						children: ["Add ", title === "Triggers" ? "trigger" : "step"]
					})
				]
			})
		]
	});
}
function FlowDetailPage() {
	const { signedIn, flow, activation, runs, offline } = Route.useLoaderData();
	const { id } = Route.useParams();
	const router = useRouter();
	const navigate = useNavigate();
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [activationBusy, setActivationBusy] = (0, import_react.useState)(false);
	const [runNote, setRunNote] = (0, import_react.useState)(null);
	const [editing, setEditing] = (0, import_react.useState)(false);
	const [nameDraft, setNameDraft] = (0, import_react.useState)("");
	const [descriptionDraft, setDescriptionDraft] = (0, import_react.useState)("");
	const [confirmDelete, setConfirmDelete] = (0, import_react.useState)(false);
	const [cachedFlow, setCachedFlow] = (0, import_react.useState)(null);
	const [pendingFlow, setPendingFlow] = (0, import_react.useState)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const localMode = offline || !signedIn;
	(0, import_react.useEffect)(() => {
		if (!offline && flow) writeCache(`flow:${id}`, [flow]);
	}, [
		offline,
		flow,
		id
	]);
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		getLocalFlow(id).then((row) => {
			if (!state.cancelled) setPendingFlow(row);
		});
		return () => {
			state.cancelled = true;
		};
	}, [id]);
	(0, import_react.useEffect)(() => {
		if (!localMode) return;
		const state = { cancelled: false };
		readCache(`flow:${id}`).then((rows) => {
			if (!state.cancelled) setCachedFlow(rows.find((row) => row.id === id) ?? null);
		});
		return () => {
			state.cancelled = true;
		};
	}, [localMode, id]);
	(0, import_react.useEffect)(() => {
		if (localMode || !pendingFlow || syncing.current) return;
		syncing.current = true;
		(async () => {
			try {
				if (pendingFlow.pendingDelete) {
					if (pendingFlow.pendingAction !== "create") await deleteFlow({ data: { id } });
				} else if (pendingFlow.pendingAction === "create") {
					await createFlow({ data: {
						id,
						name: pendingFlow.name,
						description: pendingFlow.description,
						kind: pendingFlow.kind
					} });
					await updateFlow({ data: {
						id,
						name: pendingFlow.name,
						description: pendingFlow.description,
						steps: pendingFlow.detailSteps ?? [],
						triggers: pendingFlow.detailTriggers ?? []
					} });
					await setFlowPublic({ data: {
						id,
						isPublic: pendingFlow.isPublic
					} });
				} else if (pendingFlow.pendingAction === "update") {
					await updateFlow({ data: {
						id,
						name: pendingFlow.name,
						description: pendingFlow.description,
						steps: pendingFlow.detailSteps ?? [],
						triggers: pendingFlow.detailTriggers ?? []
					} });
					await setFlowPublic({ data: {
						id,
						isPublic: pendingFlow.isPublic
					} });
				}
				await deleteLocalFlow(id);
				setPendingFlow(null);
				await router.invalidate();
			} catch {} finally {
				syncing.current = false;
			}
		})();
	}, [
		localMode,
		pendingFlow,
		id,
		router,
		onlineTick
	]);
	const current = pendingFlow ? {
		...pendingFlow,
		steps: pendingFlow.detailSteps ?? [],
		triggers: pendingFlow.detailTriggers ?? [],
		isOwner: true
	} : localMode ? cachedFlow : flow;
	if (!current) {
		if (localMode) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Flow",
			description: "Automations and triggers."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Workflow, { size: 22 }),
			title: offline ? "You are offline" : "Not saved on this device",
			description: offline ? "This flow is not saved on this device. Open it again when you reconnect." : "Sign in to open this flow, or create it again and it will save here first.",
			action: offline ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		})] });
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Flow not found",
			description: "It may have been removed."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
			to: "/flows",
			className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), " Back to flows"]
		})] });
	}
	const save = async (patch) => {
		if (busy) return;
		setBusy(true);
		try {
			if (localMode) throw new Error("offline");
			await updateFlow({ data: {
				id: current.id,
				...patch
			} });
			await router.invalidate();
			setEditing(false);
		} catch {
			const queued = buildPendingFlowUpdate(current, patch);
			await saveLocalFlow(queued);
			setPendingFlow(queued);
			setEditing(false);
		} finally {
			setBusy(false);
		}
	};
	const togglePublic = async () => {
		if (busy) return;
		setBusy(true);
		try {
			if (localMode) throw new Error("offline");
			await setFlowPublic({ data: {
				id: current.id,
				isPublic: !current.isPublic
			} });
			await router.invalidate();
		} catch {
			const queued = buildPendingFlowUpdate(current, { isPublic: !current.isPublic });
			await saveLocalFlow(queued);
			setPendingFlow(queued);
		} finally {
			setBusy(false);
		}
	};
	const remove = async () => {
		if (busy) return;
		setBusy(true);
		try {
			if (localMode) throw new Error("offline");
			await deleteFlow({ data: { id: current.id } });
			await router.invalidate();
		} catch {
			await saveLocalFlow(buildPendingFlowDelete(current));
		}
		await navigate({ to: "/flows" });
	};
	const changeActivation = async (patch) => {
		if (activationBusy || localMode) return;
		setActivationBusy(true);
		setRunNote(null);
		try {
			if (patch.installed === true) await installFlow({ data: { id: current.id } });
			else if (patch.installed === false) await uninstallFlow({ data: { id: current.id } });
			else await updateFlowActivation({ data: {
				id: current.id,
				enabled: patch.enabled,
				surfaces: patch.surfaces
			} });
			await router.invalidate();
		} catch (error) {
			setRunNote(error instanceof Error ? error.message : "Could not update this flow");
		} finally {
			setActivationBusy(false);
		}
	};
	const runNow = async () => {
		if (activationBusy || localMode) return;
		setActivationBusy(true);
		setRunNote(null);
		try {
			const result = await runFlowNow({ data: { id: current.id } });
			setRunNote(result.ran ? "Flow started." : result.reason || "Flow did not run.");
		} catch (error) {
			setRunNote(error instanceof Error ? error.message : "Could not run this flow");
		} finally {
			setActivationBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "mb-3",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
				to: "/flows",
				className: "inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 13 }), " All flows"]
			})
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Changes are saved on this device and sync when you reconnect." })]
		}),
		pendingFlow && !offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: pendingFlow.pendingDelete ? signedIn ? "This flow will be deleted when you reconnect." : "This flow will be deleted once you sign in." : signedIn ? "Saved on this device. It syncs when you reconnect." : "Saved on this device. Sign in to sync it." })]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-6 flex flex-wrap items-start justify-between gap-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "min-w-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
					children: current.name || "Untitled flow"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-1 text-sm text-[var(--ob-text-muted)]",
					children: [
						current.kind,
						" · ",
						current.stepCount,
						" ",
						current.stepCount === 1 ? "step" : "steps",
						" ·",
						" ",
						current.triggerCount,
						" ",
						current.triggerCount === 1 ? "trigger" : "triggers",
						" · updated",
						" ",
						formatRelativeTime(current.updatedAt)
					]
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center gap-2",
				children: [
					current.isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/flow/$id",
						params: { id: current.id },
						className: "rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: "Public page"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CopyPublicLinkButton, {
						path: `/flow/${current.id}`,
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
					})] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						disabled: busy,
						onClick: () => {
							setNameDraft(current.name);
							setDescriptionDraft(current.description);
							setEditing((value) => !value);
						},
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, { size: 13 }), "Edit"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						disabled: busy,
						onClick: () => void togglePublic(),
						className: `inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${current.isPublic ? "border-[var(--ob-success)]/50 text-[var(--ob-success)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"}`,
						children: [current.isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 13 }), current.isPublic ? "Public" : "Private"]
					}),
					confirmDelete ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft,var(--ob-chip))] px-2.5 py-1.5 text-xs text-[var(--ob-danger)]",
						children: [
							"Delete this flow?",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy,
								onClick: () => void remove(),
								className: "font-semibold hover:underline disabled:opacity-50",
								children: "Yes"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setConfirmDelete(false),
								className: "hover:underline",
								children: "No"
							})
						]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						"aria-label": "Delete flow",
						disabled: busy,
						onClick: () => setConfirmDelete(true),
						className: "flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-40",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
					})
				]
			})]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-col gap-4",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Activation"
						}), activation && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[11px] font-medium text-[var(--ob-text-muted)]",
							children: activation.installed ? activation.enabled ? "Installed and active" : "Installed, paused" : "Not installed"
						})]
					}), !activation ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm text-[var(--ob-text-muted)]",
						children: "Sign in to install and run this flow."
					}) : !activation.installed ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-2 flex flex-col gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-sm text-[var(--ob-text-muted)]",
							children: "Install this flow to let it react to changes in your workspace."
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: activationBusy,
							onClick: () => void changeActivation({ installed: true }),
							className: "self-start rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50",
							children: "Install flow"
						})]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-3 flex flex-col gap-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center gap-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										disabled: activationBusy,
										onClick: () => void changeActivation({ enabled: !activation.enabled }),
										className: `inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${activation.enabled ? "border-[var(--ob-success)]/50 text-[var(--ob-success)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"}`,
										children: activation.enabled ? "Active" : "Paused"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										disabled: activationBusy || !activation.enabled,
										onClick: () => void runNow(),
										className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50",
										children: "Run now"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										disabled: activationBusy,
										onClick: () => void changeActivation({ installed: false }),
										className: "text-xs text-[var(--ob-text-subtle)] underline-offset-2 hover:text-[var(--ob-danger)] hover:underline disabled:opacity-50",
										children: "Uninstall"
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-[11px] font-medium uppercase tracking-wide text-[var(--ob-text-subtle)]",
								children: "Where it can run"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "mt-1.5 flex flex-wrap gap-1.5",
								children: [
									"web",
									"mcp",
									"api"
								].map((surface) => {
									const active = activation.surfaces.includes(surface);
									return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										disabled: activationBusy || active && activation.surfaces.length === 1,
										onClick: () => void changeActivation({ surfaces: active ? activation.surfaces.filter((value) => value !== surface) : [...activation.surfaces, surface] }),
										className: `rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${active ? "border-[var(--ob-primary)]/50 text-[var(--ob-primary)]" : "border-[var(--ob-border)] text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)]"}`,
										children: surface === "web" ? "App" : surface === "mcp" ? "MCP" : "API"
									}, surface);
								})
							})] }),
							runNote && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-[var(--ob-text-muted)]",
								children: runNote
							})
						]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-sm font-semibold text-[var(--ob-text-strong)]",
						children: "About"
					}), editing ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: (event) => {
							event.preventDefault();
							save({
								name: nameDraft,
								description: descriptionDraft
							});
						},
						className: "mt-2 flex flex-col gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								value: nameDraft,
								onChange: (event) => setNameDraft(event.target.value),
								placeholder: "Flow name",
								maxLength: 200,
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text-strong)] outline-none focus:border-[var(--ob-primary)]"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
								value: descriptionDraft,
								onChange: (event) => setDescriptionDraft(event.target.value),
								rows: 3,
								placeholder: "What does this flow take care of?",
								className: "resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "submit",
									disabled: busy,
									className: "rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50",
									children: busy ? "Saving…" : "Save"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => setEditing(false),
									className: "text-xs text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]",
									children: "Cancel"
								})]
							})
						]
					}) : current.description ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--ob-text-muted)]",
						children: current.description
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm text-[var(--ob-text-muted)]",
						children: "No description yet. Use Edit to add one."
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(StepList, {
					title: "Triggers",
					steps: current.triggers,
					empty: "No triggers yet.",
					busy,
					onChange: (next) => void save({ triggers: next })
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(StepList, {
					title: "Steps",
					steps: current.steps,
					empty: "This flow has no steps yet.",
					busy,
					onChange: (next) => void save({ steps: next })
				}),
				!localMode && runs.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-sm font-semibold text-[var(--ob-text-strong)]",
						children: "Recent runs"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "mt-2 flex flex-col divide-y divide-[var(--ob-border)]",
						children: runs.map((run) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
							className: "flex flex-col gap-0.5 py-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center gap-x-2 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: `font-medium ${run.status === "error" ? "text-[var(--ob-danger)]" : run.status === "skipped" ? "text-[var(--ob-text-subtle)]" : "text-[var(--ob-success)]"}`,
										children: run.status
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "text-[var(--ob-text-muted)]",
										children: [
											run.trigger,
											" · ",
											run.surface
										]
									}),
									run.durationMs != null && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "text-[var(--ob-text-subtle)]",
										children: [run.durationMs, "ms"]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "ml-auto text-[11px] text-[var(--ob-text-subtle)]",
										children: formatRelativeTime(run.createdAt)
									})
								]
							}), run.error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "break-words text-[11px] text-[var(--ob-danger)]",
								children: run.error
							})]
						}, run.id))
					})]
				})
			]
		})
	] });
}
export { FlowDetailPage as component };
