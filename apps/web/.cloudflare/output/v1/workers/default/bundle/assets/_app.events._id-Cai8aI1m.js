import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { $t as Link, G as setEventPublic, K as setEventReminderEnabled, Lt as readCache, U as createEvent, W as deleteEvent, en as useNavigate, q as updateEvent, x as Route } from "./router-CiT7hlJn.js";
import { t as ArrowLeft } from "./arrow-left-BPpWIOvP.js";
import { t as Bell } from "./bell-CGq25zCX.js";
import { t as BellOff } from "./bell-off-BV4IemjN.js";
import { t as CalendarDays } from "./calendar-days-D96WWLGE.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as CopyPublicLinkButton } from "./CopyPublicLinkButton-B1q1lq8p.js";
import { t as ObjectFlowMenu } from "./ObjectFlowMenu-D19RFBDM.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { i as formatTimeLabel, t as formatDateLabel } from "./format-CU7iKhQo.js";
import { a as getLocalEvent, c as saveLocalEvent, i as deleteLocalEvent, n as buildPendingEventDelete, r as buildPendingEventUpdate } from "./event-store-C7-DFRe1.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/routes/_app.events.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function toLocalInput(value) {
	if (!value) return "";
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "";
	const pad = (part) => String(part).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function EventDetailPage() {
	const { signedIn, event, offline } = Route.useLoaderData();
	const { id } = Route.useParams();
	const router = useRouter();
	const navigate = useNavigate();
	const [title, setTitle] = (0, import_react.useState)(event?.title ?? "");
	const [description, setDescription] = (0, import_react.useState)(event?.description ?? "");
	const [startTime, setStartTime] = (0, import_react.useState)(toLocalInput(event?.startTime ?? null));
	const [endTime, setEndTime] = (0, import_react.useState)(toLocalInput(event?.endTime ?? null));
	const [location, setLocation] = (0, import_react.useState)(event?.location ?? "");
	const [meetingUrl, setMeetingUrl] = (0, import_react.useState)(event?.meetingUrl ?? "");
	const [isAllDay, setIsAllDay] = (0, import_react.useState)(event?.isAllDay ?? false);
	const [isPublic, setIsPublic] = (0, import_react.useState)(event?.isPublic ?? false);
	const [reminderEnabled, setReminderEnabled] = (0, import_react.useState)(event?.reminderEnabled ?? true);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [saved, setSaved] = (0, import_react.useState)(false);
	const [confirmDelete, setConfirmDelete] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [cachedEvent, setCachedEvent] = (0, import_react.useState)(null);
	const [pendingEvent, setPendingEvent] = (0, import_react.useState)(null);
	const [offlineTitle, setOfflineTitle] = (0, import_react.useState)("");
	const [offlineDescription, setOfflineDescription] = (0, import_react.useState)("");
	const [offlineStart, setOfflineStart] = (0, import_react.useState)("");
	const [offlineEnd, setOfflineEnd] = (0, import_react.useState)("");
	const [offlineLocation, setOfflineLocation] = (0, import_react.useState)("");
	const [offlineMeetingUrl, setOfflineMeetingUrl] = (0, import_react.useState)("");
	const [offlineAllDay, setOfflineAllDay] = (0, import_react.useState)(false);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const localMode = offline || !signedIn;
	(0, import_react.useEffect)(() => {
		if (!localMode) return;
		const state = { cancelled: false };
		(async () => {
			const local = await getLocalEvent(id);
			if (state.cancelled) return;
			if (local) {
				setCachedEvent(local);
				return;
			}
			const rows = await readCache("events");
			setCachedEvent(rows.find((row) => row.id === id) ?? null);
		})();
		return () => {
			state.cancelled = true;
		};
	}, [localMode, id]);
	(0, import_react.useEffect)(() => {
		if (localMode) return;
		const state = { cancelled: false };
		getLocalEvent(id).then((local) => {
			if (state.cancelled || !local) return;
			setPendingEvent(local);
			setTitle(local.title);
			setDescription(local.description);
			setStartTime(toLocalInput(local.startTime));
			setEndTime(toLocalInput(local.endTime));
			setLocation(local.location ?? "");
			setMeetingUrl(local.meetingUrl ?? "");
			setIsAllDay(local.isAllDay);
			setIsPublic(local.isPublic);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline, id]);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn || syncing.current) return;
		const state = { cancelled: false };
		(async () => {
			const local = await getLocalEvent(id);
			if (!local) return;
			syncing.current = true;
			try {
				if (local.pendingDelete) {
					if (local.pendingAction !== "create") await deleteEvent({ data: { id: local.id } });
				} else if (local.pendingAction === "create") {
					await createEvent({ data: {
						id: local.id,
						title: local.title,
						description: local.description,
						startTime: local.startTime,
						endTime: local.endTime,
						location: local.location ?? "",
						meetingUrl: local.meetingUrl ?? "",
						isAllDay: local.isAllDay,
						workspaceId: local.workspaceId
					} });
					if (local.shareChanged) await setEventPublic({ data: {
						id: local.id,
						isPublic: local.isPublic
					} });
				} else {
					await updateEvent({ data: {
						id: local.id,
						title: local.title,
						description: local.description,
						startTime: local.startTime,
						endTime: local.endTime,
						location: local.location,
						meetingUrl: local.meetingUrl,
						isAllDay: local.isAllDay
					} });
					if (local.shareChanged) await setEventPublic({ data: {
						id: local.id,
						isPublic: local.isPublic
					} });
				}
				await deleteLocalEvent(id);
				setPendingEvent(null);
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
		if (!localMode || !cachedEvent) return;
		setOfflineTitle(cachedEvent.title);
		setOfflineDescription(cachedEvent.description);
		setOfflineStart(toLocalInput(cachedEvent.startTime));
		setOfflineEnd(toLocalInput(cachedEvent.endTime));
		setOfflineLocation(cachedEvent.location ?? "");
		setOfflineMeetingUrl(cachedEvent.meetingUrl ?? "");
		setOfflineAllDay(cachedEvent.isAllDay);
	}, [localMode, cachedEvent]);
	const saveOffline = async () => {
		if (!cachedEvent || busy || !offlineTitle.trim() || !offlineStart) return;
		setBusy(true);
		try {
			const base = cachedEvent;
			const local = buildPendingEventUpdate(base, {
				title: offlineTitle,
				description: offlineDescription,
				startTime: new Date(offlineStart).toISOString(),
				endTime: offlineEnd ? new Date(offlineEnd).toISOString() : new Date(offlineStart).toISOString(),
				location: offlineLocation.trim() ? offlineLocation : null,
				meetingUrl: offlineMeetingUrl.trim() ? offlineMeetingUrl : null,
				isAllDay: offlineAllDay
			}, Boolean(base.shareChanged));
			await saveLocalEvent(local);
			setCachedEvent(local);
			setSaved(true);
		} finally {
			setBusy(false);
		}
	};
	(0, import_react.useEffect)(() => {
		setTitle(event?.title ?? "");
		setDescription(event?.description ?? "");
		setStartTime(toLocalInput(event?.startTime ?? null));
		setEndTime(toLocalInput(event?.endTime ?? null));
		setLocation(event?.location ?? "");
		setMeetingUrl(event?.meetingUrl ?? "");
		setIsAllDay(event?.isAllDay ?? false);
		setIsPublic(event?.isPublic ?? false);
	}, [
		event?.id,
		event?.title,
		event?.description,
		event?.startTime,
		event?.endTime,
		event?.location,
		event?.meetingUrl,
		event?.isAllDay,
		event?.isPublic
	]);
	if (localMode) {
		if (!cachedEvent) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CalendarDays, { size: 22 }),
			title: offline ? "You are offline" : "Not saved on this device",
			description: offline ? "This event is not saved on this device. Open it again when you reconnect." : "Sign in to open this event, or create it again and it will save here first.",
			action: offline ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		});
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
			to: "/events",
			className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to events"]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-3 flex flex-wrap items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
						children: "Saved copy"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "text-[11px] text-[var(--ob-text-subtle)]",
						children: [
							formatDateLabel(cachedEvent.startTime),
							" ·",
							" ",
							formatTimeLabel(cachedEvent.startTime, cachedEvent.isAllDay)
						]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					value: offlineTitle,
					onChange: (input) => setOfflineTitle(input.target.value),
					placeholder: "Event title",
					maxLength: 206,
					className: "w-full bg-transparent text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 grid gap-3 sm:grid-cols-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "datetime-local",
						value: offlineStart,
						onChange: (input) => setOfflineStart(input.target.value),
						className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "datetime-local",
						value: offlineEnd,
						onChange: (input) => setOfflineEnd(input.target.value),
						className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "mt-3 flex items-center gap-2 text-xs text-[var(--ob-text-muted)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "checkbox",
						checked: offlineAllDay,
						onChange: (input) => setOfflineAllDay(input.target.checked)
					}), "All day"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 flex flex-col gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: offlineLocation,
						onChange: (input) => setOfflineLocation(input.target.value),
						placeholder: "Location",
						className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: offlineMeetingUrl,
						onChange: (input) => setOfflineMeetingUrl(input.target.value),
						placeholder: "Meeting link",
						className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: offlineDescription,
					onChange: (input) => setOfflineDescription(input.target.value),
					placeholder: "What is this about?",
					rows: 5,
					className: "mt-3 w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-4 flex items-center justify-end gap-2 border-t border-[var(--ob-border)] pt-4",
					children: [saved && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-xs text-[var(--ob-success)]",
						children: "Saved on this device"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => void saveOffline(),
						disabled: busy || !offlineTitle.trim() || !offlineStart,
						className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: busy ? "Saving…" : "Save"
					})]
				})
			]
		})] });
	}
	if (!event) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
		title: "Event not found",
		description: "It may have been deleted."
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
		to: "/events",
		className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 14 }), "Back to events"]
	})] });
	const save = async () => {
		if (busy || !title.trim() || !startTime) return;
		setBusy(true);
		setError(null);
		const base = pendingEvent ?? event;
		try {
			await updateEvent({ data: {
				id,
				title,
				description,
				startTime: new Date(startTime).toISOString(),
				endTime: endTime ? new Date(endTime).toISOString() : new Date(startTime).toISOString(),
				location: location.trim() ? location : null,
				meetingUrl: meetingUrl.trim() ? meetingUrl : null,
				isAllDay
			} });
			await deleteLocalEvent(id);
			setPendingEvent(null);
			await router.invalidate();
			setSaved(true);
		} catch {
			const local = buildPendingEventUpdate(base, {
				title,
				description,
				startTime: new Date(startTime).toISOString(),
				endTime: endTime ? new Date(endTime).toISOString() : new Date(startTime).toISOString(),
				location: location.trim() ? location : null,
				meetingUrl: meetingUrl.trim() ? meetingUrl : null,
				isAllDay
			}, Boolean(pendingEvent?.shareChanged));
			await saveLocalEvent(local);
			setPendingEvent(local);
			setSaved(true);
		} finally {
			setBusy(false);
		}
	};
	const toggleReminder = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const result = await setEventReminderEnabled({ data: {
				id,
				enabled: !reminderEnabled
			} });
			setReminderEnabled(result.reminderEnabled);
			await router.invalidate();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not change this reminder");
		} finally {
			setBusy(false);
		}
	};
	const toggleShare = async () => {
		setBusy(true);
		setError(null);
		const base = pendingEvent ?? event;
		try {
			const result = await setEventPublic({ data: {
				id,
				isPublic: !isPublic
			} });
			setIsPublic(result.isPublic);
			await deleteLocalEvent(id);
			setPendingEvent(null);
			await router.invalidate();
		} catch {
			const local = buildPendingEventUpdate(base, { isPublic: !isPublic }, true);
			await saveLocalEvent(local);
			setPendingEvent(local);
			setIsPublic(!isPublic);
		} finally {
			setBusy(false);
		}
	};
	const remove = async () => {
		setBusy(true);
		try {
			await deleteEvent({ data: { id } });
			await deleteLocalEvent(id);
			await router.invalidate();
			await navigate({ to: "/events" });
		} catch {
			const local = buildPendingEventDelete(pendingEvent ?? event);
			await saveLocalEvent(local);
			setPendingEvent(local);
			await navigate({ to: "/events" });
		} finally {
			setBusy(false);
		}
	};
	const inputClass = "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-3xl",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
					to: "/events",
					className: "inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { size: 15 }), "Events"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-1.5",
					children: [
						isPublic && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/e/$id",
							params: { id },
							className: "inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 12 }), "Public page"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CopyPublicLinkButton, { path: `/e/${id}` })] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectFlowMenu, {
							kind: "event",
							id,
							workspaceId: event.workspaceId
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void toggleReminder(),
							disabled: busy,
							"aria-pressed": reminderEnabled,
							"aria-label": reminderEnabled ? "Turn off the start reminder" : "Remind me before it starts",
							className: `flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${reminderEnabled ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
							children: reminderEnabled ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bell, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BellOff, { size: 14 })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void toggleShare(),
							disabled: busy,
							"aria-pressed": isPublic,
							"aria-label": isPublic ? "Stop sharing publicly" : "Share publicly",
							className: `flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${isPublic ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
							children: isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 14 })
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
							"aria-label": confirmDelete ? "Confirm delete event" : "Delete event",
							title: confirmDelete ? "Click again to delete" : "Delete event",
							className: `flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${confirmDelete ? "px-2 text-xs font-semibold text-[var(--ob-danger)]" : "w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]"}`,
							children: confirmDelete ? "Delete?" : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 14 })
						})
					]
				})]
			}),
			pendingEvent && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-xs text-[var(--ob-text-muted)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
					size: 13,
					className: "shrink-0 text-[var(--ob-text-subtle)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Saved on this device. It syncs automatically when you reconnect." })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: title,
						onChange: (input) => {
							setTitle(input.target.value);
							setSaved(false);
						},
						placeholder: "Event title",
						maxLength: 206,
						className: "w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						value: description,
						onChange: (input) => {
							setDescription(input.target.value);
							setSaved(false);
						},
						placeholder: "Agenda, notes, or context",
						rows: 5,
						className: "mt-4 min-h-[120px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-end gap-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
								children: ["Starts", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "datetime-local",
									value: startTime,
									onChange: (input) => {
										setStartTime(input.target.value);
										setSaved(false);
									},
									className: inputClass
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
								children: ["Ends (optional)", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "datetime-local",
									value: endTime,
									onChange: (input) => {
										setEndTime(input.target.value);
										setSaved(false);
									},
									className: inputClass
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex items-center gap-2 pb-2.5 text-sm text-[var(--ob-text)]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: isAllDay,
									onChange: (input) => {
										setIsAllDay(input.target.checked);
										setSaved(false);
									},
									className: "accent-[var(--ob-primary)]"
								}), "All day"]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "mt-3 flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
						children: ["Location", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: location,
							onChange: (input) => {
								setLocation(input.target.value);
								setSaved(false);
							},
							placeholder: "Where is it?",
							maxLength: 300,
							className: inputClass
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "mt-3 flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]",
						children: ["Join link", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: meetingUrl,
							onChange: (input) => {
								setMeetingUrl(input.target.value);
								setSaved(false);
							},
							placeholder: "Video call or meeting link",
							type: "url",
							maxLength: 500,
							className: inputClass
						})]
					}),
					error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
						children: error
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: [
								formatDateLabel(event.startTime),
								" · ",
								formatTimeLabel(event.startTime, event.isAllDay)
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [saved && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-[var(--ob-success)]",
								children: pendingEvent ? "Saved on this device" : "Saved"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => void save(),
								disabled: busy || !title.trim() || !startTime,
								className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
								children: busy ? "Saving…" : "Save"
							})]
						})]
					})
				]
			})
		]
	});
}
export { EventDetailPage as component };
