import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Lt as readCache, en as useNavigate, f as Route, h as updateIdea, m as deleteIdea, p as createIdea } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Pin } from "./pin-LenkqCnS.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { t as NoteComments } from "./NoteComments-GD6wwtf4.js";
import { t as CopyPublicLinkButton } from "./CopyPublicLinkButton-B1q1lq8p.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as ObjectFlowMenu } from "./ObjectFlowMenu-D19RFBDM.js";
import { r as formatRelativeTime, t as formatDateLabel } from "./format-CU7iKhQo.js";
import { a as getLocalIdea, c as saveLocalIdea, i as deleteLocalIdea, n as buildPendingIdeaDelete, r as buildPendingIdeaUpdate } from "./idea-store-C9XxU26S.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/routes/_app.idea.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function IdeaDetailPage() {
	const { signedIn, idea, comments, offline } = Route.useLoaderData();
	const { id } = Route.useParams();
	const router = useRouter();
	const navigate = useNavigate();
	const [title, setTitle] = (0, import_react.useState)(idea?.title ?? "");
	const [content, setContent] = (0, import_react.useState)(idea?.content ?? "");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [savedAt, setSavedAt] = (0, import_react.useState)(null);
	const [confirmDelete, setConfirmDelete] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [tagDraft, setTagDraft] = (0, import_react.useState)("");
	const [cachedIdea, setCachedIdea] = (0, import_react.useState)(null);
	const [pendingIdea, setPendingIdea] = (0, import_react.useState)(null);
	const [offlineTitle, setOfflineTitle] = (0, import_react.useState)("");
	const [offlineContent, setOfflineContent] = (0, import_react.useState)("");
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const localMode = offline || !signedIn;
	(0, import_react.useEffect)(() => {
		setTitle(idea?.title ?? "");
		setContent(idea?.content ?? "");
	}, [
		idea?.id,
		idea?.title,
		idea?.content
	]);
	(0, import_react.useEffect)(() => {
		if (!localMode) return;
		const state = { cancelled: false };
		(async () => {
			const local = await getLocalIdea(id);
			if (state.cancelled) return;
			if (local) {
				setCachedIdea(local);
				return;
			}
			const rows = await readCache("ideas");
			setCachedIdea(rows.find((row) => row.id === id) ?? null);
		})();
		return () => {
			state.cancelled = true;
		};
	}, [localMode, id]);
	(0, import_react.useEffect)(() => {
		if (localMode) return;
		const state = { cancelled: false };
		getLocalIdea(id).then((local) => {
			if (state.cancelled || !local) return;
			setPendingIdea(local);
			setTitle(local.title);
			setContent(local.content);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, id]);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn || syncing.current) return;
		const state = { cancelled: false };
		(async () => {
			const local = await getLocalIdea(id);
			if (!local || state.cancelled) return;
			syncing.current = true;
			try {
				if (local.pendingDelete) {
					if (local.pendingAction !== "create") await deleteIdea({ data: { id: local.id } });
				} else if (local.pendingAction === "create") await createIdea({ data: {
					id: local.id,
					title: local.title,
					content: local.content,
					tags: local.tags,
					isPinned: local.isPinned,
					isPublic: local.isPublic,
					workspaceId: local.workspaceId
				} });
				else await updateIdea({ data: {
					id: local.id,
					title: local.title,
					content: local.content,
					tags: local.tags,
					isPinned: local.isPinned,
					isPublic: local.isPublic
				} });
				await deleteLocalIdea(id);
				setPendingIdea(null);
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
		if (!localMode || !cachedIdea) return;
		setOfflineTitle(cachedIdea.title);
		setOfflineContent(cachedIdea.content);
	}, [localMode, cachedIdea]);
	const saveOffline = async () => {
		if (!cachedIdea || busy) return;
		if (offlineTitle === cachedIdea.title && offlineContent === cachedIdea.content) return;
		setBusy(true);
		try {
			const local = buildPendingIdeaUpdate(cachedIdea, {
				title: offlineTitle,
				content: offlineContent
			});
			await saveLocalIdea(local);
			setCachedIdea(local);
			setSavedAt((/* @__PURE__ */ new Date()).toISOString());
		} finally {
			setBusy(false);
		}
	};
	if (localMode) {
		if (!cachedIdea) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mx-auto max-w-xl rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-[var(--ob-text-muted)]",
				children: offline ? "You are offline and this idea is not saved on this device." : "This idea is not saved on this device yet. Sign in to open it."
			}), offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/ideas",
				className: "mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Back to ideas"
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]" })]
		});
		const hidden = cachedIdea.isEncrypted || cachedIdea.isLocked;
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
			className: "mx-auto max-w-2xl",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
				to: "/ideas",
				className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to ideas"]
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
							offline && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
								size: 13,
								className: "text-[var(--ob-text-subtle)]"
							}),
							cachedIdea.isPinned && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pin, {
								size: 13,
								className: "text-[var(--ob-primary)]"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "ml-auto text-[11px] text-[var(--ob-text-subtle)]",
								children: formatRelativeTime(cachedIdea.updatedAt)
							})
						]
					}),
					hidden ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-xl font-semibold text-[var(--ob-text-strong)]",
						children: "Encrypted idea"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 whitespace-pre-wrap text-sm leading-7 text-[var(--ob-text)]",
						children: "Unlock in a Kylrix app to read this idea."
					})] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: offlineTitle,
							onChange: (event) => setOfflineTitle(event.target.value),
							placeholder: "Untitled idea",
							maxLength: 206,
							className: "w-full bg-transparent text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
							value: offlineContent,
							onChange: (event) => setOfflineContent(event.target.value),
							placeholder: "Write here…",
							rows: 12,
							className: "mt-3 w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-4 flex items-center justify-end gap-2 border-t border-[var(--ob-border)] pt-4",
							children: [savedAt && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-[var(--ob-success)]",
								children: "Saved on this device"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => void saveOffline(),
								disabled: busy || offlineTitle === cachedIdea.title && offlineContent === cachedIdea.content,
								className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
								children: busy ? "Saving…" : "Save"
							})]
						})
					] }),
					cachedIdea.tags.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-4 flex flex-wrap gap-1.5",
						children: cachedIdea.tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: tag
						}, tag))
					})
				]
			})]
		});
	}
	if (!idea) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-xl rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "text-sm text-[var(--ob-text-muted)]",
			children: "This idea could not be found."
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
			to: "/ideas",
			className: "mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
			children: "Back to ideas"
		})]
	});
	const current = pendingIdea ?? idea;
	const locked = current.isEncrypted || current.isLocked;
	const dirty = !locked && (title !== current.title || content !== current.content);
	const save = async () => {
		if (busy || !dirty) return;
		setBusy(true);
		setError(null);
		try {
			await updateIdea({ data: {
				id,
				title,
				content
			} });
			await deleteLocalIdea(id);
			setPendingIdea(null);
			await router.invalidate();
			setSavedAt((/* @__PURE__ */ new Date()).toISOString());
		} catch {
			const local = buildPendingIdeaUpdate(current, {
				title,
				content
			});
			await saveLocalIdea(local);
			setPendingIdea(local);
			setSavedAt((/* @__PURE__ */ new Date()).toISOString());
		} finally {
			setBusy(false);
		}
	};
	const togglePin = async () => {
		if (busy) return;
		setBusy(true);
		try {
			await updateIdea({ data: {
				id,
				isPinned: !current.isPinned
			} });
			await deleteLocalIdea(id);
			setPendingIdea(null);
			await router.invalidate();
		} catch {
			const local = buildPendingIdeaUpdate(current, { isPinned: !current.isPinned });
			await saveLocalIdea(local);
			setPendingIdea(local);
		} finally {
			setBusy(false);
		}
	};
	const setTags = async (next) => {
		if (busy) return;
		setBusy(true);
		try {
			await updateIdea({ data: {
				id,
				tags: next
			} });
			await deleteLocalIdea(id);
			setPendingIdea(null);
			await router.invalidate();
		} catch {
			const local = buildPendingIdeaUpdate(current, { tags: next });
			await saveLocalIdea(local);
			setPendingIdea(local);
		} finally {
			setBusy(false);
		}
	};
	const addTag = () => {
		const tag = tagDraft.trim().toLowerCase();
		if (!tag) return;
		if (current.tags.includes(tag)) {
			setTagDraft("");
			return;
		}
		setTagDraft("");
		setTags([...current.tags, tag]);
	};
	const toggleShare = async () => {
		if (busy || locked) return;
		setBusy(true);
		try {
			await updateIdea({ data: {
				id,
				isPublic: !current.isPublic
			} });
			await deleteLocalIdea(id);
			setPendingIdea(null);
			await router.invalidate();
		} catch {
			const local = buildPendingIdeaUpdate(current, { isPublic: !current.isPublic });
			await saveLocalIdea(local);
			setPendingIdea(local);
		} finally {
			setBusy(false);
		}
	};
	const remove = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			await deleteIdea({ data: { id } });
			await deleteLocalIdea(id);
			await router.invalidate();
			await navigate({ to: "/ideas" });
		} catch {
			const pending = buildPendingIdeaDelete(pendingIdea ?? current);
			await saveLocalIdea(pending);
			await navigate({ to: "/ideas" });
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-3xl",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/ideas",
					className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 15 }), "Ideas"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-1.5",
					children: [
						current.isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/note/$id",
							params: { id },
							className: "inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 12 }), "Public page"]
						}),
						current.isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CopyPublicLinkButton, { path: `/note/${id}` }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectFlowMenu, {
							kind: "note",
							id,
							workspaceId: current.workspaceId
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: toggleShare,
							disabled: busy || locked,
							"aria-pressed": current.isPublic,
							"aria-label": current.isPublic ? "Stop sharing publicly" : "Share publicly",
							title: current.isPublic ? "Public link is on" : "Share publicly",
							className: `flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${current.isPublic ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 14 })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: togglePin,
							disabled: busy,
							"aria-pressed": current.isPinned,
							"aria-label": current.isPinned ? "Unpin idea" : "Pin idea",
							className: `flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${current.isPinned ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pin, { size: 14 })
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
							"aria-label": confirmDelete ? "Confirm move to trash" : "Move idea to trash",
							title: confirmDelete ? "Click again to move to trash" : "Move idea to trash",
							className: `flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${confirmDelete ? "px-2 text-xs font-semibold text-[var(--ob-danger)]" : "w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]"}`,
							children: confirmDelete ? "Trash?" : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
						})
					]
				})]
			}),
			pendingIdea && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-xs text-[var(--ob-text-muted)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
					size: 13,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Saved on this device. It syncs automatically when you reconnect." })]
			}),
			current.isPublic && !locked && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] px-4 py-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, {
						size: 13,
						className: "text-[var(--ob-primary)]"
					}), "Anyone with this link can read the note."]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/note/$id",
					params: { id: idea.id },
					target: "_blank",
					className: "text-xs font-semibold text-[var(--ob-primary)] hover:underline",
					children: "Open public link"
				})]
			}),
			locked ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "Encrypted idea"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "This idea is encrypted on the client. Open it in a Kylrix app with your vault unlocked to read or edit it."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: title,
						onChange: (event) => setTitle(event.target.value),
						placeholder: "Untitled idea",
						maxLength: 206,
						className: "w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						value: content,
						onChange: (event) => setContent(event.target.value),
						placeholder: "Write here…",
						rows: 16,
						className: "mt-4 min-h-[320px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center gap-1.5",
							children: [
								current.tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
									children: [tag, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => void setTags(current.tags.filter((item) => item !== tag)),
										"aria-label": `Remove tag ${tag}`,
										className: "text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-danger)]",
										children: "×"
									})]
								}, tag)),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									value: tagDraft,
									onChange: (event) => setTagDraft(event.target.value),
									onKeyDown: (event) => {
										if (event.key === "Enter" || event.key === ",") {
											event.preventDefault();
											addTag();
										}
									},
									onBlur: addTag,
									placeholder: "Add tag",
									maxLength: 40,
									className: "w-20 rounded-full border border-dashed border-[var(--ob-border)] bg-transparent px-2 py-0.5 text-[10px] text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-[11px] text-[var(--ob-text-subtle)]",
									children: [
										"Updated ",
										formatRelativeTime(current.updatedAt),
										current.createdAt && ` · Created ${formatDateLabel(current.createdAt)}`
									]
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [savedAt && !dirty && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-[var(--ob-success)]",
								children: pendingIdea ? "Saved on this device" : "Saved"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: save,
								disabled: busy || !dirty,
								className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
								children: busy ? "Saving…" : "Save"
							})]
						})]
					})
				]
			}),
			idea.isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NoteComments, {
				noteId: idea.id,
				signedIn: true,
				comments
			})
		]
	});
}
export { IdeaDetailPage as component };
