import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Bt as useLoginDrawer, Gt as X, Lt as readCache, Qt as createLucideIcon, Rt as writeCache, y as Route } from "./router-CiT7hlJn.js";
import { t as FileSpreadsheet } from "./file-spreadsheet-CzbSayPI.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as WifiOff } from "./wifi-off-DmPP4O6i.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { Bn as setFormPublished, Hn as updateForm, Nn as createForm, Pn as deleteForm, zn as setFormClosed } from "./api-v1-zb3c3I23.js";
import { c as saveLocalForm, i as deleteLocalForm, n as buildPendingFormDelete, o as listLocalForms, t as buildLocalForm } from "./form-store-Cwdiv9KQ.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { a as isCiphertext, r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/reply.mjs
var __iconData = {
	name: "reply",
	size: 24,
	node: [["path", {
		d: "M20 18v-2a4 4 0 0 0-4-4H4",
		key: "5vmcpk"
	}], ["path", {
		d: "m9 17-5-5 5-5",
		key: "nvlc11"
	}]]
};
__iconData.node;
var Reply = createLucideIcon(__iconData);
// src/components/forms/FormComposer.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function FormComposer({ open, onClose, workspaceId, signedIn, onLocalSaved }) {
	const router = useRouter();
	const [title, setTitle] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [questions, setQuestions] = (0, import_react.useState)("");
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
	const fields = questions.split("\n").map((line) => line.trim()).filter(Boolean);
	const submit = async (event) => {
		event.preventDefault();
		if (busy) return;
		setError(null);
		setBusy(true);
		try {
			if (!signedIn) {
				const saved = buildLocalForm({
					title,
					description,
					fields,
					workspaceId
				});
				await saveLocalForm(saved);
				onLocalSaved?.(saved);
			} else try {
				await createForm({ data: {
					title,
					description,
					fields,
					workspaceId
				} });
				await router.invalidate();
			} catch {
				const saved = buildLocalForm({
					title,
					description,
					fields,
					workspaceId
				});
				await saveLocalForm(saved);
				onLocalSaved?.(saved);
			}
			setTitle("");
			setDescription("");
			setQuestions("");
			onClose();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the form");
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
						children: "New form"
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
					placeholder: "Form title",
					autoFocus: true,
					maxLength: 200,
					className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: description,
					onChange: (event) => setDescription(event.target.value),
					placeholder: "A short description people see before they start",
					rows: 2,
					className: "mt-3 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: questions,
					onChange: (event) => setQuestions(event.target.value),
					placeholder: "One question per line\nYour name\nWhat are you building?\nHow can we help?",
					rows: 6,
					className: "mt-3 min-h-[140px] resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-1.5 text-[11px] text-[var(--ob-text-subtle)]",
					children: [
						fields.length,
						" ",
						fields.length === 1 ? "question" : "questions",
						" · the form starts as a draft you can publish later."
					]
				}),
				!signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]",
					children: "This form saves on this device first. Sign in whenever you want it to sync everywhere."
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
						disabled: busy || !title.trim() || fields.length === 0,
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Saving…" : "Create form"
					})]
				})
			]
		})]
	});
}
// src/routes/_app.forms.index.tsx?tsr-split=component
function FormsPage() {
	const { signedIn, forms, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const { open: openLogin } = useLoginDrawer();
	const router = useRouter();
	const [localForms, setLocalForms] = (0, import_react.useState)([]);
	const [cachedForms, setCachedForms] = (0, import_react.useState)([]);
	const [composerOpen, setComposerOpen] = (0, import_react.useState)(false);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		listLocalForms().then((rows) => {
			if (!cancelled) setLocalForms(rows);
		});
		return () => {
			cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn) writeCache("forms", forms);
	}, [signedIn, forms]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		let cancelled = false;
		readCache("forms").then((rows) => {
			if (!cancelled) setCachedForms(rows);
		});
		return () => {
			cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		if (!signedIn || localForms.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const form of localForms) {
					if (form.pendingDelete) {
						if (form.pendingAction !== "create") await deleteForm({ data: { id: form.id } });
					} else if (form.pendingAction === "update" && form.detailFields) {
						await updateForm({ data: {
							id: form.id,
							title: form.title,
							description: form.description,
							fields: form.detailFields.map((field) => ({
								id: field.id || void 0,
								label: field.label,
								type: field.type,
								required: field.required,
								options: field.options
							}))
						} });
						await setFormPublished({ data: {
							id: form.id,
							published: form.isPublished
						} });
						await setFormClosed({ data: {
							id: form.id,
							closed: form.isClosed
						} });
					} else {
						await createForm({ data: {
							id: form.id,
							title: form.title,
							description: form.description,
							fields: form.fields,
							workspaceId: form.workspaceId ?? active?.id ?? null
						} });
						await setFormPublished({ data: {
							id: form.id,
							published: form.isPublished
						} });
						await setFormClosed({ data: {
							id: form.id,
							closed: form.isClosed
						} });
					}
					await deleteLocalForm(form.id);
					pushed.push(form.id);
				}
				setLocalForms((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalForms((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		signedIn,
		localForms,
		active,
		router,
		onlineTick
	]);
	const allForms = (0, import_react.useMemo)(() => {
		const localById = new Map(localForms.map((row) => [row.id, row]));
		const deletedIds = new Set(localForms.filter((row) => row.pendingDelete).map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const form of forms) {
			if (deletedIds.has(form.id)) continue;
			seen.add(form.id);
			merged.push(localById.get(form.id) ?? form);
		}
		for (const form of cachedForms) {
			if (seen.has(form.id) || deletedIds.has(form.id)) continue;
			seen.add(form.id);
			merged.push(localById.get(form.id) ?? {
				...form,
				cachedOnly: true
			});
		}
		for (const form of localForms) {
			if (seen.has(form.id) || form.pendingDelete) continue;
			seen.add(form.id);
			merged.push(form);
		}
		return merged;
	}, [
		forms,
		cachedForms,
		localForms
	]);
	const scoped = (0, import_react.useMemo)(() => offline || !signedIn ? allForms : allForms.filter((form) => active ? form.workspaceId === active.id : !form.workspaceId), [
		allForms,
		active,
		offline,
		signedIn
	]);
	const remove = async (form) => {
		if (form.localOnly && form.pendingAction !== "update") {
			await deleteLocalForm(form.id);
			setLocalForms((rows) => rows.filter((row) => row.id !== form.id));
			return;
		}
		try {
			await deleteForm({ data: { id: form.id } });
			await router.invalidate();
		} catch {
			const pending = buildPendingFormDelete(form);
			await saveLocalForm(pending);
			setLocalForms((rows) => rows.some((row) => row.id === form.id) ? rows.map((row) => row.id === form.id ? pending : row) : [pending, ...rows]);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Forms",
			description: "Ask the right questions and keep every response in one workspace.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
					size: 16,
					strokeWidth: 2.5
				}), "New form"]
			})
		}),
		offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing forms saved on this device." })]
		}) : !signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Forms save on this device first. Nothing is lost when the network drops." }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: openLogin,
					className: "font-semibold text-[var(--ob-primary)] hover:underline",
					children: "Sign in to sync"
				})
			]
		}),
		scoped.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { size: 22 }),
			title: "No forms yet",
			description: "Build your first form. It is kept on this device and syncs when you sign in.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Create your first form"
			})
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "grid gap-3 sm:grid-cols-2",
			children: scoped.map((form) => {
				const encrypted = isCiphertext(form.title);
				return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
					className: "group relative flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-border-mid)]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-start justify-between gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "min-w-0 flex-1 text-sm font-semibold text-[var(--ob-text-strong)]",
								children: form.localOnly && form.pendingAction !== "update" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: encrypted ? "Encrypted form" : form.title || "Untitled form" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
									to: "/forms/$id",
									params: { id: form.id },
									className: "hover:underline",
									children: encrypted ? "Encrypted form" : form.title || "Untitled form"
								})
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								"aria-label": "Move form to trash",
								onClick: () => void remove(form),
								className: "rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100",
								children: "Delete"
							})]
						}),
						form.description && !encrypted && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "line-clamp-2 text-sm text-[var(--ob-text-muted)]",
							children: form.description
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-auto flex flex-wrap items-center gap-1.5 pt-1",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: `rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${form.isClosed ? "border-[var(--ob-border)] text-[var(--ob-text-subtle)]" : form.isPublished ? "border-[var(--ob-success)] text-[var(--ob-success)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)]"}`,
									children: form.isClosed ? "Closed" : form.isPublished ? "Live" : "Draft"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: [
										form.fieldCount,
										" ",
										form.fieldCount === 1 ? "field" : "fields"
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Reply, { size: 10 }), form.responseCount]
								}),
								form.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: form.pendingAction === "update" ? "Waiting to sync" : "On this device"
								}),
								form.cachedOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: "Saved copy"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "ml-auto text-[11px] text-[var(--ob-text-subtle)]",
									children: formatRelativeTime(form.updatedAt)
								})
							]
						})
					]
				}, form.id);
			})
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FormComposer, {
			open: composerOpen,
			onClose: () => setComposerOpen(false),
			workspaceId: active?.id ?? null,
			signedIn,
			onLocalSaved: (form) => setLocalForms((rows) => [form, ...rows])
		})
	] });
}
export { FormsPage as component };
