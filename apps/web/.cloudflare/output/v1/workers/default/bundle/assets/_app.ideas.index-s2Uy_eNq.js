import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Bt as useLoginDrawer, Gt as X, Lt as readCache, Rt as writeCache, d as Route, h as updateIdea, m as deleteIdea, p as createIdea } from "./router-CiT7hlJn.js";
import { t as FileText } from "./file-text-DGFCb91X.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Pin } from "./pin-LenkqCnS.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { t as WifiOff } from "./wifi-off-DmPP4O6i.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { c as saveLocalIdea, i as deleteLocalIdea, n as buildPendingIdeaDelete, o as listLocalIdeas, t as buildLocalIdea } from "./idea-store-C9XxU26S.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { a as isCiphertext, r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/components/ideas/IdeaComposer.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function IdeaComposer({ open, onClose, workspaceId, signedIn, onLocalSaved }) {
	const router = useRouter();
	const [title, setTitle] = (0, import_react.useState)("");
	const [content, setContent] = (0, import_react.useState)("");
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
				const idea = buildLocalIdea({
					title,
					content,
					workspaceId
				});
				await saveLocalIdea(idea);
				onLocalSaved?.(idea);
			} else try {
				await createIdea({ data: {
					title,
					content,
					workspaceId
				} });
				await router.invalidate();
			} catch {
				const idea = buildLocalIdea({
					title,
					content,
					workspaceId
				});
				await saveLocalIdea(idea);
				onLocalSaved?.(idea);
			}
			setTitle("");
			setContent("");
			onClose();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the idea");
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
			className: "relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-5 shadow-2xl sm:rounded-2xl",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-4 flex items-center justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-base font-semibold text-[var(--ob-text-strong)]",
						children: "New idea"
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
					placeholder: "Title",
					autoFocus: true,
					maxLength: 206,
					className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: content,
					onChange: (event) => setContent(event.target.value),
					placeholder: "Write it down before it disappears…",
					rows: 7,
					className: "mt-3 min-h-[160px] resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				!signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]",
					children: "This idea saves on this device first. Sign in whenever you want it to sync everywhere."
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
						disabled: busy || !title.trim() && !content.trim(),
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Saving…" : "Save idea"
					})]
				})
			]
		})]
	});
}
// src/routes/_app.ideas.index.tsx?tsr-split=component
function IdeasPage() {
	const { signedIn, ideas, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const { open: openLogin } = useLoginDrawer();
	const router = useRouter();
	const [localIdeas, setLocalIdeas] = (0, import_react.useState)([]);
	const [cachedIdeas, setCachedIdeas] = (0, import_react.useState)([]);
	const [composerOpen, setComposerOpen] = (0, import_react.useState)(false);
	const [selectedTag, setSelectedTag] = (0, import_react.useState)(null);
	const [deletingId, setDeletingId] = (0, import_react.useState)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		listLocalIdeas().then((rows) => {
			if (!cancelled) setLocalIdeas(rows);
		});
		return () => {
			cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn) writeCache("ideas", ideas);
	}, [signedIn, ideas]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		let cancelled = false;
		readCache("ideas").then((rows) => {
			if (!cancelled) setCachedIdeas(rows);
		});
		return () => {
			cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		if (!signedIn || localIdeas.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const idea of localIdeas) {
					if (idea.pendingDelete) {
						if (idea.pendingAction !== "create") await deleteIdea({ data: { id: idea.id } });
					} else if (idea.pendingAction === "update") await updateIdea({ data: {
						id: idea.id,
						title: idea.title,
						content: idea.content,
						tags: idea.tags,
						isPinned: idea.isPinned,
						isPublic: idea.isPublic
					} });
					else await createIdea({ data: {
						id: idea.id,
						title: idea.title,
						content: idea.content,
						tags: idea.tags,
						isPinned: idea.isPinned,
						isPublic: idea.isPublic,
						workspaceId: idea.workspaceId ?? active?.id ?? null
					} });
					await deleteLocalIdea(idea.id);
					pushed.push(idea.id);
				}
				setLocalIdeas((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalIdeas((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		signedIn,
		localIdeas,
		active,
		router,
		onlineTick
	]);
	const allIdeas = (0, import_react.useMemo)(() => {
		const localById = new Map(localIdeas.map((row) => [row.id, row]));
		const deletedIds = new Set(localIdeas.filter((row) => row.pendingDelete).map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const idea of ideas) {
			if (deletedIds.has(idea.id)) continue;
			seen.add(idea.id);
			merged.push(localById.get(idea.id) ?? idea);
		}
		for (const idea of cachedIdeas) {
			if (seen.has(idea.id) || deletedIds.has(idea.id)) continue;
			seen.add(idea.id);
			merged.push(localById.get(idea.id) ?? {
				...idea,
				cachedOnly: true
			});
		}
		for (const idea of localIdeas) {
			if (seen.has(idea.id) || idea.pendingDelete) continue;
			seen.add(idea.id);
			merged.push(idea);
		}
		return merged;
	}, [
		ideas,
		cachedIdeas,
		localIdeas
	]);
	const scoped = (0, import_react.useMemo)(() => offline ? allIdeas : allIdeas.filter((idea) => active ? idea.workspaceId === active.id : !idea.workspaceId), [
		allIdeas,
		active,
		offline
	]);
	const tags = (0, import_react.useMemo)(() => {
		const seen = /* @__PURE__ */ new Set();
		for (const idea of scoped) for (const tag of idea.tags) {
			seen.add(tag);
			if (seen.size >= 16) break;
		}
		return Array.from(seen);
	}, [scoped]);
	const visible = (0, import_react.useMemo)(() => selectedTag ? scoped.filter((idea) => idea.tags.includes(selectedTag)) : scoped, [scoped, selectedTag]);
	const pinned = visible.filter((idea) => idea.isPinned);
	const rest = visible.filter((idea) => !idea.isPinned);
	const remove = async (idea) => {
		setDeletingId(idea.id);
		try {
			if (idea.localOnly && idea.pendingAction !== "update") {
				await deleteLocalIdea(idea.id);
				setLocalIdeas((rows) => rows.filter((row) => row.id !== idea.id));
			} else try {
				await deleteIdea({ data: { id: idea.id } });
				await router.invalidate();
			} catch {
				const pending = buildPendingIdeaDelete(idea);
				await saveLocalIdea(pending);
				setLocalIdeas((rows) => rows.some((row) => row.id === idea.id) ? rows.map((row) => row.id === idea.id ? pending : row) : [pending, ...rows]);
			}
		} finally {
			setDeletingId(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Ideas",
			description: active ? `Capture thoughts in ${active.name}, while they are still warm.` : "Capture thoughts, drafts, and decisions while they are still warm.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
					size: 16,
					strokeWidth: 2.5
				}), "New idea"]
			})
		}),
		offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing ideas saved on this device." })]
		}) : !signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Ideas save on this device first. Nothing is lost when the network drops." }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: openLogin,
					className: "font-semibold text-[var(--ob-primary)] hover:underline",
					children: "Sign in to sync"
				})
			]
		}),
		tags.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-2",
			children: [tags.map((tag) => {
				const isActive = selectedTag === tag;
				return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					"aria-pressed": isActive,
					onClick: () => setSelectedTag(isActive ? null : tag),
					className: `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${isActive ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
					children: tag
				}, tag);
			}), selectedTag && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setSelectedTag(null),
				className: "text-xs font-medium text-[var(--ob-primary)] hover:underline",
				children: "Clear"
			})]
		}),
		visible.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileText, { size: 22 }),
			title: selectedTag ? "Nothing under this tag" : "No ideas yet",
			description: selectedTag ? "Try another tag or clear the filter." : "Start typing now. Ideas are kept on this device and sync when you sign in.",
			action: !selectedTag ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Create your first idea"
			}) : void 0
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-col gap-6",
			children: [pinned.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: "Pinned"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid gap-3 sm:grid-cols-2",
				children: pinned.map((idea) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(IdeaCard, {
					idea,
					deleting: deletingId === idea.id,
					onDelete: () => remove(idea)
				}, idea.id))
			})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [pinned.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: "All ideas"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid gap-3 sm:grid-cols-2",
				children: rest.map((idea) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(IdeaCard, {
					idea,
					deleting: deletingId === idea.id,
					onDelete: () => remove(idea)
				}, idea.id))
			})] })]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(IdeaComposer, {
			open: composerOpen,
			onClose: () => setComposerOpen(false),
			workspaceId: active?.id ?? null,
			signedIn,
			onLocalSaved: (idea) => {
				if ("localOnly" in idea) setLocalIdeas((rows) => [idea, ...rows]);
			}
		})
	] });
}
function IdeaCard({ idea, deleting, onDelete }) {
	const encrypted = idea.isEncrypted || idea.isLocked || isCiphertext(idea.title) || isCiphertext(idea.content);
	const title = encrypted ? "Encrypted idea" : idea.title || "Untitled";
	const excerpt = encrypted ? "Unlock in a Kylrix app to read this idea." : idea.summary || idea.content.replace(/\s+/g, " ").trim().slice(0, 180);
	const updated = formatRelativeTime(idea.updatedAt);
	const readOnly = Boolean(idea.localOnly) && idea.pendingAction !== "update";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
		className: "group relative flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-border-mid)]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-start justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
					className: "min-w-0 flex-1 text-sm font-semibold text-[var(--ob-text-strong)]",
					children: readOnly ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "line-clamp-2",
						children: title
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/idea/$id",
						params: { id: idea.id },
						className: "line-clamp-2 hover:underline",
						children: title
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-1",
					children: [
						idea.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: idea.pendingAction === "update" ? "Waiting to sync" : "On this device"
						}),
						idea.cachedOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: "Saved copy"
						}),
						encrypted && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, {
							size: 13,
							className: "text-[var(--ob-text-subtle)]"
						}),
						idea.isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, {
							size: 13,
							className: "text-[var(--ob-text-subtle)]"
						}),
						idea.isPinned && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pin, {
							size: 13,
							className: "text-[var(--ob-primary)]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							"aria-label": "Move idea to trash",
							disabled: deleting,
							onClick: onDelete,
							className: "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
						})
					]
				})]
			}),
			excerpt && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "line-clamp-3 text-sm leading-6 text-[var(--ob-text-muted)]",
				children: excerpt
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-auto flex items-center justify-between gap-2 pt-1",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex min-w-0 flex-wrap items-center gap-1.5",
					children: idea.tags.slice(0, 4).map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
						children: tag
					}, tag))
				}), updated && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "shrink-0 text-[11px] text-[var(--ob-text-subtle)]",
					children: updated
				})]
			})
		]
	});
}
export { IdeasPage as component };
