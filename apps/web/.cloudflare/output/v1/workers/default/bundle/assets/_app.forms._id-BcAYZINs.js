import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Gt as X, Lt as readCache, Rt as writeCache, v as Route } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as FileSpreadsheet } from "./file-spreadsheet-CzbSayPI.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Pencil } from "./pencil-VNXxs6UL.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { t as LockOpen } from "./lock-open-jJEqhAs6.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as CopyPublicLinkButton } from "./CopyPublicLinkButton-B1q1lq8p.js";
import { t as ObjectFlowMenu } from "./ObjectFlowMenu-D19RFBDM.js";
import { r as formatRelativeTime, t as formatDateLabel } from "./format-CU7iKhQo.js";
import { a as getLocalForm, c as saveLocalForm, i as deleteLocalForm, n as buildPendingFormDelete, r as buildPendingFormUpdate } from "./form-store-Cwdiv9KQ.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
import { Bn as setFormPublished, Hn as updateForm, Nn as createForm, Pn as deleteForm, zn as setFormClosed } from "./api-v1-zb3c3I23.js";
// src/routes/_app.forms.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var CHOICE_TYPES = /* @__PURE__ */ new Set([
	"select",
	"radio",
	"checkbox"
]);
var FIELD_TYPE_OPTIONS = [
	{
		value: "text",
		label: "Short text"
	},
	{
		value: "textarea",
		label: "Long text"
	},
	{
		value: "email",
		label: "Email"
	},
	{
		value: "number",
		label: "Number"
	},
	{
		value: "select",
		label: "Dropdown"
	},
	{
		value: "radio",
		label: "Single choice"
	},
	{
		value: "checkbox",
		label: "Checkboxes"
	}
];
var FIELD_CLASS = "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-sm text-[var(--ob-text)] outline-none transition-colors focus:border-[var(--ob-primary)]";
function FormDetailPage() {
	const { signedIn, form, responses, offline } = Route.useLoaderData();
	const { id } = Route.useParams();
	const router = useRouter();
	const [editing, setEditing] = (0, import_react.useState)(false);
	const [saving, setSaving] = (0, import_react.useState)(false);
	const [title, setTitle] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [draftFields, setDraftFields] = (0, import_react.useState)([]);
	const [error, setError] = (0, import_react.useState)(null);
	const [confirmDelete, setConfirmDelete] = (0, import_react.useState)(false);
	const [cachedDetail, setCachedDetail] = (0, import_react.useState)(null);
	const [pendingForm, setPendingForm] = (0, import_react.useState)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const localMode = offline || !signedIn;
	(0, import_react.useEffect)(() => {
		if (!offline && form) writeCache(`form:${id}`, [form]);
	}, [
		offline,
		form,
		id
	]);
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		getLocalForm(id).then((row) => {
			if (!state.cancelled) setPendingForm(row);
		});
		return () => {
			state.cancelled = true;
		};
	}, [id]);
	(0, import_react.useEffect)(() => {
		if (!localMode) return;
		const state = { cancelled: false };
		readCache(`form:${id}`).then((rows) => {
			if (!state.cancelled) setCachedDetail(rows.find((row) => row.id === id) ?? null);
		});
		return () => {
			state.cancelled = true;
		};
	}, [localMode, id]);
	(0, import_react.useEffect)(() => {
		if (localMode || !pendingForm || syncing.current) return;
		syncing.current = true;
		(async () => {
			try {
				if (pendingForm.pendingDelete) {
					if (pendingForm.pendingAction !== "create") await deleteForm({ data: { id } });
				} else {
					if (pendingForm.pendingAction === "create") await createForm({ data: {
						id,
						title: pendingForm.title,
						description: pendingForm.description,
						fields: pendingForm.fields.length > 0 ? pendingForm.fields : (pendingForm.detailFields ?? []).map((field) => field.label),
						workspaceId: pendingForm.workspaceId
					} });
					else if (pendingForm.detailFields) await updateForm({ data: {
						id,
						title: pendingForm.title,
						description: pendingForm.description,
						fields: pendingForm.detailFields.map((field) => ({
							id: field.id || void 0,
							label: field.label,
							type: field.type,
							required: field.required,
							options: field.options
						}))
					} });
					await setFormPublished({ data: {
						id,
						published: pendingForm.isPublished
					} });
					await setFormClosed({ data: {
						id,
						closed: pendingForm.isClosed
					} });
				}
				await deleteLocalForm(id);
				setPendingForm(null);
				await router.invalidate();
			} catch {} finally {
				syncing.current = false;
			}
		})();
	}, [
		localMode,
		pendingForm,
		id,
		router,
		onlineTick
	]);
	const current = pendingForm ? {
		...pendingForm,
		fields: pendingForm.detailFields ?? []
	} : localMode ? cachedDetail : form;
	const labelById = (0, import_react.useMemo)(() => {
		const map = /* @__PURE__ */ new Map();
		for (const field of current?.fields ?? []) map.set(field.id, field.label);
		return map;
	}, [current]);
	if (!current) {
		if (localMode) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Form",
			description: "Questions and responses."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { size: 22 }),
			title: offline ? "You are offline" : "Not saved on this device",
			description: offline ? "This form is not saved on this device. Open it again when you reconnect." : "Sign in to view this form, or create it again and it will save here first.",
			action: offline ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		})] });
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Form not found",
			description: "This form may have been moved to trash."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
			to: "/forms",
			className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to forms"]
		})] });
	}
	const remove = async () => {
		try {
			if (localMode) throw new Error("offline");
			await deleteForm({ data: { id: current.id } });
			await router.invalidate();
		} catch {
			const pending = buildPendingFormDelete(current);
			await saveLocalForm(pending);
			setPendingForm(pending);
		}
		await router.navigate({ to: "/forms" });
	};
	const queueShareChange = async (patch) => {
		const pending = buildPendingFormUpdate(current, patch);
		await saveLocalForm(pending);
		setPendingForm(pending);
	};
	const togglePublished = async () => {
		try {
			if (localMode) throw new Error("offline");
			await setFormPublished({ data: {
				id: current.id,
				published: !current.isPublished
			} });
			await router.invalidate();
		} catch {
			await queueShareChange({ isPublished: !current.isPublished });
		}
	};
	const toggleClosed = async () => {
		try {
			if (localMode) throw new Error("offline");
			await setFormClosed({ data: {
				id: current.id,
				closed: !current.isClosed
			} });
			await router.invalidate();
		} catch {
			await queueShareChange({ isClosed: !current.isClosed });
		}
	};
	const startEdit = () => {
		setTitle(current.title);
		setDescription(current.description);
		setDraftFields(current.fields.map((field) => ({
			key: field.id || crypto.randomUUID(),
			id: field.id,
			label: field.label,
			type: field.type,
			required: field.required,
			options: field.options.join("\n")
		})));
		setError(null);
		setEditing(true);
	};
	const updateDraft = (index, patch) => {
		setDraftFields((prev) => prev.map((field, i) => i === index ? {
			...field,
			...patch
		} : field));
	};
	const splitOptions = (raw) => raw.split(/[\n,]/).map((option) => option.trim()).filter(Boolean);
	const save = async () => {
		if (saving) return;
		const clean = draftFields.filter((field) => field.label.trim());
		if (!title.trim()) {
			setError("Give the form a title");
			return;
		}
		if (clean.length === 0) {
			setError("Add at least one question");
			return;
		}
		const badChoice = clean.find((field) => CHOICE_TYPES.has(field.type) && splitOptions(field.options).length < 2);
		if (badChoice) {
			setError(`Add at least two options for "${badChoice.label.trim() || "a choice question"}"`);
			return;
		}
		const fields = clean.map((field) => ({
			id: field.id || void 0,
			label: field.label.trim(),
			type: field.type,
			required: field.required,
			options: CHOICE_TYPES.has(field.type) ? splitOptions(field.options) : []
		}));
		setSaving(true);
		setError(null);
		try {
			if (localMode) throw new Error("offline");
			await updateForm({ data: {
				id: current.id,
				title: title.trim(),
				description,
				fields
			} });
			setEditing(false);
			await router.invalidate();
		} catch {
			const pending = buildPendingFormUpdate(current, {
				title: title.trim(),
				description,
				detailFields: fields.map((field) => ({
					id: field.id ?? "",
					label: field.label,
					type: field.type,
					required: field.required,
					options: field.options
				}))
			});
			await saveLocalForm(pending);
			setPendingForm(pending);
			setEditing(false);
		} finally {
			setSaving(false);
		}
	};
	if (editing) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
			type: "button",
			onClick: () => setEditing(false),
			className: "mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 13 }), "Cancel editing"]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
			className: "text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
			children: "Edit form"
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mt-5 flex flex-col gap-4",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex flex-col gap-1 text-xs font-medium text-[var(--ob-text-muted)]",
						children: ["Title", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: title,
							onChange: (event) => setTitle(event.target.value),
							className: FIELD_CLASS,
							placeholder: "Form title"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex flex-col gap-1 text-xs font-medium text-[var(--ob-text-muted)]",
						children: ["Description", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
							value: description,
							onChange: (event) => setDescription(event.target.value),
							rows: 3,
							className: `${FIELD_CLASS} resize-y leading-6`,
							placeholder: "Optional context for respondents"
						})]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-[var(--ob-text-strong)]",
							children: "Questions"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setDraftFields((prev) => [...prev, {
								key: crypto.randomUUID(),
								id: "",
								label: "",
								type: "text",
								required: false,
								options: ""
							}]),
							className: "inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { size: 13 }), "Add question"]
						})]
					}), draftFields.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 text-sm text-[var(--ob-text-muted)]",
						children: "No questions yet."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
						className: "mt-3 flex flex-col gap-3",
						children: draftFields.map((field, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
							className: "flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-subtle)]",
											children: index + 1
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											value: field.label,
											onChange: (event) => updateDraft(index, { label: event.target.value }),
											className: `${FIELD_CLASS} min-w-0 flex-1`,
											placeholder: "Question"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											"aria-label": "Remove question",
											onClick: () => setDraftFields((prev) => prev.filter((_, i) => i !== index)),
											className: "rounded-lg p-1.5 text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { size: 14 })
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-wrap items-center gap-3 pl-8",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
										value: field.type,
										onChange: (event) => updateDraft(index, { type: event.target.value }),
										className: FIELD_CLASS,
										children: FIELD_TYPE_OPTIONS.map((option) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: option.value,
											children: option.label
										}, option.value))
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
										className: "flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											type: "checkbox",
											checked: field.required,
											onChange: (event) => updateDraft(index, { required: event.target.checked })
										}), "Required"]
									})]
								}),
								CHOICE_TYPES.has(field.type) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex flex-col gap-1 pl-8 text-xs font-medium text-[var(--ob-text-muted)]",
									children: ["Options (one per line)", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
										value: field.options,
										onChange: (event) => updateDraft(index, { options: event.target.value }),
										rows: 3,
										className: `${FIELD_CLASS} resize-y leading-6`,
										placeholder: "First option\nSecond option"
									})]
								})
							]
						}, field.key))
					})]
				}),
				error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-[var(--ob-danger)]",
					children: error
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						disabled: saving,
						onClick: () => void save(),
						className: "inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] disabled:opacity-50",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { size: 14 }), saving ? "Saving…" : "Save form"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						disabled: saving,
						onClick: () => setEditing(false),
						className: "rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50",
						children: "Cancel"
					})]
				})
			]
		})
	] });
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
			to: "/forms",
			className: "mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 13 }), "All forms"]
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Changes are saved on this device and sync when you reconnect." })]
		}),
		pendingForm && !offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: pendingForm.pendingDelete ? signedIn ? "This form will be moved to trash when you reconnect." : "This form will be moved to trash once you sign in." : signedIn ? "Saved on this device. It syncs when you reconnect." : "Saved on this device. Sign in to sync it." })]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-wrap items-start justify-between gap-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "min-w-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
					children: current.title || "Untitled form"
				}), current.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-1 max-w-2xl text-sm text-[var(--ob-text-muted)]",
					children: current.description
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-1.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectFlowMenu, {
						kind: "form",
						id,
						workspaceId: current.workspaceId
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: startEdit,
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, { size: 13 }), "Edit"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void togglePublished(),
						className: `inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${current.isPublished ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)]"}`,
						children: [current.isPublished ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 13 }), current.isPublished ? "Unpublish" : "Publish"]
					}),
					current.isPublished && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/f/$id",
						params: { id },
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 13 }), "Public page"]
					}),
					current.isPublished && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CopyPublicLinkButton, {
						path: `/f/${id}`,
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void toggleClosed(),
						className: "inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: [current.isClosed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LockOpen, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 13 }), current.isClosed ? "Reopen" : "Close"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => {
							if (!confirmDelete) {
								setConfirmDelete(true);
								return;
							}
							setConfirmDelete(false);
							remove();
						},
						className: `inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${confirmDelete ? "border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] text-[var(--ob-danger)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)]"}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 13 }), confirmDelete ? "Confirm trash" : "Move to trash"]
					})
				]
			})]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mt-4 flex flex-wrap items-center gap-1.5",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: `rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase ${current.isClosed ? "border-[var(--ob-border)] text-[var(--ob-text-subtle)]" : current.isPublished ? "border-[var(--ob-success)] text-[var(--ob-success)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)]"}`,
					children: current.isClosed ? "Closed" : current.isPublished ? "Live" : "Draft"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "rounded-full border border-[var(--ob-border)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
					children: [
						current.fieldCount,
						" ",
						current.fieldCount === 1 ? "field" : "fields"
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "rounded-full border border-[var(--ob-border)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
					children: [
						current.responseCount,
						" ",
						current.responseCount === 1 ? "response" : "responses"
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "text-[11px] text-[var(--ob-text-subtle)]",
					children: ["Updated ", formatRelativeTime(current.updatedAt)]
				})
			]
		}),
		current.isPublished && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] px-4 py-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, {
					size: 13,
					className: "text-[var(--ob-primary)]"
				}), "Anyone with this link can fill out the current."]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/f/$id",
				params: { id: current.id },
				target: "_blank",
				className: "text-xs font-semibold text-[var(--ob-primary)] hover:underline",
				children: "Open public form"
			})]
		}),
		current.fields.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
			className: "mt-8",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: "Questions"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
				className: "flex flex-col gap-2",
				children: current.fields.map((field, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-subtle)]",
							children: index + 1
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "text-sm font-medium text-[var(--ob-text-strong)]",
								children: [field.label, field.required && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "ml-1 text-[var(--ob-danger)]",
									children: "*"
								})]
							}), field.options.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "truncate text-xs text-[var(--ob-text-muted)]",
								children: field.options.join(" · ")
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
							children: field.type
						})
					]
				}, field.id || index))
			})]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
			className: "mt-8",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: "Responses"
			}), responses.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
				icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { size: 22 }),
				title: "No responses yet",
				description: "Responses will appear here as people fill out the form."
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "flex flex-col gap-3",
				children: responses.map((response, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mb-2 flex items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-xs font-semibold text-[var(--ob-text-strong)]",
							children: ["Response ", responses.length - index]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: formatDateLabel(response.createdAt)
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dl", {
						className: "flex flex-col gap-1.5",
						children: Object.entries(response.answers).map(([key, value]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col gap-0.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
								className: "text-[11px] text-[var(--ob-text-subtle)]",
								children: labelById.get(key) ?? key
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
								className: "whitespace-pre-wrap break-words text-sm text-[var(--ob-text)]",
								children: value || "—"
							})]
						}, key))
					})]
				}, response.id))
			})]
		})
	] });
}
export { FormDetailPage as component };
