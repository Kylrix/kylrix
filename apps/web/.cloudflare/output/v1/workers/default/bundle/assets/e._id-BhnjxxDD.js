import { t as CalendarDays } from "./calendar-days-D96WWLGE.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { H as Route, Qt as createLucideIcon, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { i as formatTimeLabel, t as formatDateLabel } from "./format-CU7iKhQo.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/video.mjs
var __iconData = {
	name: "video",
	size: 24,
	node: [["path", {
		d: "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5",
		key: "ftymec"
	}], ["rect", {
		x: "2",
		y: "6",
		width: "14",
		height: "12",
		rx: "2",
		key: "158x01"
	}]]
};
__iconData.node;
var Video = createLucideIcon(__iconData);
// src/routes/e.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function PublicEventPage() {
	const { signedIn, event, comments } = Route.useLoaderData();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: [!event ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CalendarDays, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This event is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "The link may be expired, or the owner turned sharing off."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: event.title
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-1.5 flex flex-wrap items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ob-text-subtle)]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 11 }), "Public event"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-[11px] text-[var(--ob-text-subtle)]",
							children: [
								"· ",
								formatDateLabel(event.startTime),
								event.isAllDay ? "" : ` at ${formatTimeLabel(event.startTime)}`,
								event.location ? ` · ${event.location}` : ""
							]
						})]
					}),
					event.meetingUrl && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
						href: event.meetingUrl,
						target: "_blank",
						rel: "noreferrer noopener",
						className: "mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Video, { size: 14 }), "Join the meeting"]
					}),
					event.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-6 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--ob-text)]",
						children: event.description
					})
				]
			}), event && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
				targetType: "event",
				targetId: event.id,
				signedIn,
				comments
			})]
		})]
	});
}
export { PublicEventPage as component };
