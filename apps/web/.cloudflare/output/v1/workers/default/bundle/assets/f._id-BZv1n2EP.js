import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { t as CircleCheck } from "./circle-check-BSJ-k3zU.js";
import { t as FileSpreadsheet } from "./file-spreadsheet-CzbSayPI.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { Vn as submitFormResponse } from "./api-v1-zb3c3I23.js";
import { Ut as Logo, V as Route } from "./router-CiT7hlJn.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
// src/routes/f.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function PublicFormPage() {
	const { signedIn, form, comments } = Route.useLoaderData();
	const [answers, setAnswers] = (0, import_react.useState)({});
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [done, setDone] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const setAnswer = (fieldId, value) => {
		setAnswers((prev) => ({
			...prev,
			[fieldId]: value
		}));
	};
	const submit = async (event) => {
		event.preventDefault();
		if (!form || busy) return;
		setBusy(true);
		setError(null);
		try {
			await submitFormResponse({ data: {
				formId: form.id,
				answers
			} });
			setDone(true);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not submit the form");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 md:py-12",
			children: [!form ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This form is not open"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "It may be a draft, closed, or the link is wrong."
					})
				]
			}) : done ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, {
						size: 26,
						className: "mx-auto text-[var(--ob-success)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "Response received"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "Thanks! Your answers were saved."
					})
				]
			}) : form.isClosed ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This form is closed"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "The owner is no longer accepting responses."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: submit,
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: form.title
					}),
					form.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm leading-6 text-[var(--ob-text-muted)]",
						children: form.description
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-6 flex flex-col gap-5",
						children: form.fields.map((field) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldInput, {
							field,
							value: answers[field.id] ?? "",
							onChange: (value) => setAnswer(field.id, value)
						}, field.id))
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-4 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "submit",
						disabled: busy,
						className: "mt-6 w-full rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Sending…" : "Submit"
					})
				]
			}), form && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-6",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
					targetType: "form",
					targetId: form.id,
					signedIn,
					comments
				})
			})]
		})]
	});
}
function FieldInput({ field, value, onChange }) {
	const inputClass = "w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]";
	const choices = field.type === "radio" || field.type === "select" || field.type === "checkbox" ? field.options : [];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
		className: "flex flex-col gap-1.5",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
			className: "text-sm font-medium text-[var(--ob-text-strong)]",
			children: [field.label, field.required && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "ml-1 text-[var(--ob-danger)]",
				children: "*"
			})]
		}), choices.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "flex flex-col gap-1.5",
			children: choices.map((option) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
				className: "flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2 text-sm text-[var(--ob-text)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					type: "radio",
					name: field.id,
					value: option,
					checked: value === option,
					onChange: () => onChange(option),
					className: "accent-[var(--ob-primary)]"
				}), option]
			}, option))
		}) : field.type === "textarea" || field.type === "long_text" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
			value,
			onChange: (event) => onChange(event.target.value),
			rows: 4,
			className: `${inputClass} resize-y`
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
			type: field.type === "email" ? "email" : field.type === "number" ? "number" : "text",
			value,
			onChange: (event) => onChange(event.target.value),
			className: inputClass
		})]
	});
}
export { PublicFormPage as component };
