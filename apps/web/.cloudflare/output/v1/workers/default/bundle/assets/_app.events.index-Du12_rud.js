import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, Bt as useLoginDrawer, G as setEventPublic, Gt as X, Lt as readCache, Qt as createLucideIcon, Rt as writeCache, S as Route, U as createEvent, W as deleteEvent, q as updateEvent } from "./router-CiT7hlJn.js";
import { t as CalendarDays } from "./calendar-days-D96WWLGE.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { t as WifiOff } from "./wifi-off-DmPP4O6i.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { c as saveLocalEvent, i as deleteLocalEvent, n as buildPendingEventDelete, o as listLocalEvents, t as buildLocalEvent } from "./event-store-C7-DFRe1.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { i as formatTimeLabel, n as formatDayLabel } from "./format-CU7iKhQo.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/map-pin.mjs
var __iconData = {
	name: "map-pin",
	size: 24,
	node: [["path", {
		d: "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0",
		key: "1r0f0z"
	}], ["circle", {
		cx: "12",
		cy: "10",
		r: "3",
		key: "ilqhr7"
	}]]
};
__iconData.node;
var MapPin = createLucideIcon(__iconData);
// src/components/events/EventComposer.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function defaultStart() {
	const date = /* @__PURE__ */ new Date();
	date.setMinutes(0, 0, 0);
	date.setHours(date.getHours() + 1);
	return (/* @__PURE__ */ new Date(date.getTime() - date.getTimezoneOffset() * 6e4)).toISOString().slice(0, 16);
}
function defaultEnd() {
	const date = /* @__PURE__ */ new Date();
	date.setMinutes(0, 0, 0);
	date.setHours(date.getHours() + 2);
	return (/* @__PURE__ */ new Date(date.getTime() - date.getTimezoneOffset() * 6e4)).toISOString().slice(0, 16);
}
function EventComposer({ open, onClose, workspaceId, signedIn, onLocalSaved }) {
	const router = useRouter();
	const [title, setTitle] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [location, setLocation] = (0, import_react.useState)("");
	const [meetingUrl, setMeetingUrl] = (0, import_react.useState)("");
	const [startTime, setStartTime] = (0, import_react.useState)(defaultStart);
	const [endTime, setEndTime] = (0, import_react.useState)(defaultEnd);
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
			const start = new Date(startTime).toISOString();
			const end = new Date(endTime || startTime).toISOString();
			if (!signedIn) {
				const saved = buildLocalEvent({
					title,
					description,
					location,
					meetingUrl,
					startTime: start,
					endTime: end,
					workspaceId
				});
				await saveLocalEvent(saved);
				onLocalSaved?.(saved);
			} else try {
				await createEvent({ data: {
					title,
					description,
					location,
					meetingUrl,
					startTime: start,
					endTime: end,
					workspaceId
				} });
				await router.invalidate();
			} catch {
				const saved = buildLocalEvent({
					title,
					description,
					location,
					meetingUrl,
					startTime: start,
					endTime: end,
					workspaceId
				});
				await saveLocalEvent(saved);
				onLocalSaved?.(saved);
			}
			setTitle("");
			setDescription("");
			setLocation("");
			setMeetingUrl("");
			onClose();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the event");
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
						children: "New event"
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
					placeholder: "Event title",
					autoFocus: true,
					maxLength: 206,
					className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 grid gap-3 sm:grid-cols-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex flex-col gap-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]",
							children: "Starts"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "datetime-local",
							value: startTime,
							onChange: (event) => setStartTime(event.target.value),
							required: true,
							className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex flex-col gap-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]",
							children: "Ends"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "datetime-local",
							value: endTime,
							onChange: (event) => setEndTime(event.target.value),
							className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
						})]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: location,
					onChange: (event) => setLocation(event.target.value),
					placeholder: "Location or link (optional)",
					className: "mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: meetingUrl,
					onChange: (event) => setMeetingUrl(event.target.value),
					placeholder: "Join link (optional)",
					type: "url",
					maxLength: 500,
					className: "mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: description,
					onChange: (event) => setDescription(event.target.value),
					placeholder: "Agenda or notes (optional)",
					rows: 3,
					className: "mt-3 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
				}),
				!signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]",
					children: "This event saves on this device first. Sign in whenever you want it to sync everywhere."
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
						children: busy ? "Saving…" : "Save event"
					})]
				})
			]
		})]
	});
}
// src/routes/_app.events.index.tsx?tsr-split=component
function EventsPage() {
	const { signedIn, events, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const { open: openLogin } = useLoginDrawer();
	const router = useRouter();
	const [localEvents, setLocalEvents] = (0, import_react.useState)([]);
	const [cachedEvents, setCachedEvents] = (0, import_react.useState)([]);
	const [composerOpen, setComposerOpen] = (0, import_react.useState)(false);
	const [deletingId, setDeletingId] = (0, import_react.useState)(null);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		listLocalEvents().then((rows) => {
			if (!cancelled) setLocalEvents(rows);
		});
		return () => {
			cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (signedIn) writeCache("events", events);
	}, [signedIn, events]);
	(0, import_react.useEffect)(() => {
		if (signedIn && !offline) return;
		let cancelled = false;
		readCache("events").then((rows) => {
			if (!cancelled) setCachedEvents(rows);
		});
		return () => {
			cancelled = true;
		};
	}, [offline, signedIn]);
	(0, import_react.useEffect)(() => {
		if (!signedIn || localEvents.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const event of localEvents) {
					if (event.pendingDelete) {
						if (event.pendingAction !== "create") await deleteEvent({ data: { id: event.id } });
					} else if (event.pendingAction === "update") {
						await updateEvent({ data: {
							id: event.id,
							title: event.title,
							description: event.description,
							startTime: event.startTime,
							endTime: event.endTime,
							location: event.location,
							meetingUrl: event.meetingUrl,
							isAllDay: event.isAllDay
						} });
						if (event.shareChanged) await setEventPublic({ data: {
							id: event.id,
							isPublic: event.isPublic
						} });
					} else {
						await createEvent({ data: {
							id: event.id,
							title: event.title,
							description: event.description,
							location: event.location ?? "",
							meetingUrl: event.meetingUrl ?? "",
							startTime: event.startTime,
							endTime: event.endTime,
							isAllDay: event.isAllDay,
							workspaceId: event.workspaceId ?? active?.id ?? null
						} });
						if (event.shareChanged) await setEventPublic({ data: {
							id: event.id,
							isPublic: event.isPublic
						} });
					}
					await deleteLocalEvent(event.id);
					pushed.push(event.id);
				}
				setLocalEvents((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalEvents((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		signedIn,
		localEvents,
		active,
		router,
		onlineTick
	]);
	const allEvents = (0, import_react.useMemo)(() => {
		const localById = new Map(localEvents.map((row) => [row.id, row]));
		const deletedIds = new Set(localEvents.filter((row) => row.pendingDelete).map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const event of events) {
			if (deletedIds.has(event.id)) continue;
			seen.add(event.id);
			merged.push(localById.get(event.id) ?? event);
		}
		for (const event of cachedEvents) {
			if (seen.has(event.id) || deletedIds.has(event.id)) continue;
			seen.add(event.id);
			merged.push(localById.get(event.id) ?? {
				...event,
				cachedOnly: true
			});
		}
		for (const event of localEvents) {
			if (seen.has(event.id) || event.pendingDelete) continue;
			seen.add(event.id);
			merged.push(event);
		}
		return merged;
	}, [
		events,
		cachedEvents,
		localEvents
	]);
	const scoped = (0, import_react.useMemo)(() => offline || !signedIn ? allEvents : allEvents.filter((event) => active ? event.workspaceId === active.id : !event.workspaceId), [
		allEvents,
		active,
		offline,
		signedIn
	]);
	const groups = (0, import_react.useMemo)(() => {
		const map = /* @__PURE__ */ new Map();
		for (const event of scoped) {
			const key = formatDayLabel(event.startTime);
			const list = map.get(key) ?? [];
			list.push(event);
			map.set(key, list);
		}
		return Array.from(map.entries());
	}, [scoped]);
	const remove = async (event) => {
		setDeletingId(event.id);
		try {
			if (event.localOnly && event.pendingAction !== "update") {
				await deleteLocalEvent(event.id);
				setLocalEvents((rows) => rows.filter((row) => row.id !== event.id));
			} else try {
				await deleteEvent({ data: { id: event.id } });
				await router.invalidate();
			} catch {
				const pending = buildPendingEventDelete(event);
				await saveLocalEvent(pending);
				setLocalEvents((rows) => rows.some((row) => row.id === event.id) ? rows.map((row) => row.id === event.id ? pending : row) : [pending, ...rows]);
			}
		} finally {
			setDeletingId(null);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Events",
			description: active ? `Dates and sessions on the ${active.name} timeline.` : "Keep dates, sessions, and reminders on the same timeline as the work.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
					size: 16,
					strokeWidth: 2.5
				}), "New event"]
			})
		}),
		offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing events saved on this device." })]
		}) : !signedIn && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WifiOff, {
					size: 15,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Events save on this device first. Nothing is lost when the network drops." }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: openLogin,
					className: "font-semibold text-[var(--ob-primary)] hover:underline",
					children: "Sign in to sync"
				})
			]
		}),
		scoped.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CalendarDays, { size: 22 }),
			title: "No events yet",
			description: "Schedule your first event. It is kept on this device and syncs when you sign in.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setComposerOpen(true),
				className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Schedule your first event"
			})
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "flex flex-col gap-6",
			children: groups.map(([day, items]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "mb-2 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: day
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "flex flex-col gap-2",
				children: items.map((event) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "group flex items-start gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "w-16 shrink-0 pt-0.5 text-xs font-semibold text-[var(--ob-primary)]",
							children: formatTimeLabel(event.startTime, event.isAllDay)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0 flex-1",
							children: [
								event.localOnly ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "block truncate text-sm font-semibold text-[var(--ob-text-strong)]",
									children: event.title
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
									to: "/events/$id",
									params: { id: event.id },
									className: "block truncate text-sm font-semibold text-[var(--ob-text-strong)] hover:underline",
									children: event.title
								}),
								event.location && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "mt-0.5 flex items-center gap-1 truncate text-xs text-[var(--ob-text-muted)]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MapPin, {
										size: 11,
										className: "shrink-0"
									}), event.location]
								}),
								event.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-0.5 line-clamp-2 text-xs text-[var(--ob-text-muted)]",
									children: event.description
								})
							]
						}),
						event.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: event.pendingAction === "update" ? "Waiting to sync" : "On this device"
						}),
						event.cachedOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
							children: "Saved copy"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							"aria-label": "Delete event",
							disabled: deletingId === event.id,
							onClick: () => remove(event),
							className: "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
						})
					]
				}, event.id))
			})] }, day))
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(EventComposer, {
			open: composerOpen,
			onClose: () => setComposerOpen(false),
			workspaceId: active?.id ?? null,
			signedIn,
			onLocalSaved: (event) => setLocalEvents((rows) => [{
				...event,
				localOnly: true
			}, ...rows])
		})
	] });
}
export { EventsPage as component };
