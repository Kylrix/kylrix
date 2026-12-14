import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, J as addNoteComment } from "./router-CiT7hlJn.js";
import { t as MessageCircle } from "./message-circle-Dho9-ovQ.js";
import { t as Send } from "./send-nBeO0MgR.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
// src/components/comments/NoteComments.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function NoteComments({ noteId, signedIn, comments }) {
	const router = useRouter();
	const [draft, setDraft] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const submit = async (event) => {
		event.preventDefault();
		const content = draft.trim();
		if (!content || busy) return;
		setBusy(true);
		setError(null);
		try {
			await addNoteComment({ data: {
				noteId,
				content
			} });
			setDraft("");
			await router.invalidate();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not post the comment");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "mt-6 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
				className: "flex items-center gap-1.5 text-sm font-semibold text-[var(--ob-text-strong)]",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageCircle, { size: 14 }),
					"Discussion",
					comments.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "text-[var(--ob-text-subtle)]",
						children: [
							"(",
							comments.length,
							")"
						]
					})
				]
			}),
			comments.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-[var(--ob-text-muted)]",
				children: "No comments yet. Start the conversation."
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "mt-4 flex flex-col gap-3",
				children: comments.map((comment) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between gap-2",
						children: [comment.authorUsername ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
							to: "/u/$username",
							params: { username: comment.authorUsername },
							className: "text-xs font-semibold text-[var(--ob-text-strong)] underline-offset-2 hover:underline",
							children: comment.author
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs font-semibold text-[var(--ob-text-strong)]",
							children: comment.author
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[10px] text-[var(--ob-text-subtle)]",
							children: formatRelativeTime(comment.createdAt)
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-1 whitespace-pre-wrap break-words text-sm text-[var(--ob-text)]",
						children: comment.content
					})]
				}, comment.id))
			}),
			signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: submit,
				className: "mt-4 flex items-end gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: draft,
					onChange: (event) => setDraft(event.target.value),
					rows: 2,
					placeholder: "Add a comment",
					className: "min-h-[40px] flex-1 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "submit",
					disabled: busy || !draft.trim(),
					className: "inline-flex h-[40px] items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, { size: 14 }), "Post"]
				})]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-4 text-xs text-[var(--ob-text-muted)]",
				children: "Sign in to join the discussion."
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
				children: error
			})
		]
	});
}
export { NoteComments as t };
