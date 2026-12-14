import { $t as Link, Kt as UserRound, O as Route, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as CalendarDays } from "./calendar-days-D96WWLGE.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as LinkHorizontal } from "./link-horizontal-C33fnMYY.js";
import { t as formatDateLabel } from "./format-CU7iKhQo.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/u.$username.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function safeUrl(raw) {
	if (!raw) return null;
	try {
		const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
		return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
	} catch {
		return null;
	}
}
function initials(name) {
	return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "K";
}
function PublicProfilePage() {
	const { signedIn, profile } = Route.useLoaderData();
	const website = safeUrl(profile?.website ?? null);
	const socials = Object.entries(profile?.socialLinks ?? {}).map(([label, href]) => ({
		label,
		href: safeUrl(href)
	})).filter((entry) => Boolean(entry.href));
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), signedIn ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/settings",
					className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Settings"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: !profile ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserRound, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "No one here by that name"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "This profile link may be mistyped, or the handle was released."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
				className: "overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "h-24 bg-[var(--ob-canvas)]" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-5 pb-5 sm:px-7 sm:pb-7",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "-mt-9 flex items-end justify-between gap-3",
							children: [profile.avatarUrl ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
								src: profile.avatarUrl,
								alt: "",
								className: "h-18 w-18 rounded-2xl border-4 border-[var(--ob-surface)] object-cover"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "flex h-18 w-18 items-center justify-center rounded-2xl border-4 border-[var(--ob-surface)] bg-[var(--ob-primary)] text-xl font-bold text-[var(--ob-on-primary)]",
								children: initials(profile.displayName)
							}), profile.isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/settings",
								className: "rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
								children: "Edit profile"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
							className: "mt-3 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
							children: profile.displayName
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-sm text-[var(--ob-text-muted)]",
							children: ["@", profile.username]
						}),
						profile.bio && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ob-text)]",
							children: profile.bio
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--ob-text-subtle)]",
							children: [profile.joinedAt && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "inline-flex items-center gap-1.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CalendarDays, { size: 12 }),
									"Joined ",
									formatDateLabel(profile.joinedAt)
								]
							}), website && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
								href: website,
								target: "_blank",
								rel: "noreferrer noopener",
								className: "inline-flex items-center gap-1.5 text-[var(--ob-primary)] hover:underline",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 12 }), new URL(website).hostname.replace(/^www\./, "")]
							})]
						}),
						socials.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-4 flex flex-wrap gap-2 border-t border-[var(--ob-border)] pt-4",
							children: socials.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
								href: entry.href,
								target: "_blank",
								rel: "noreferrer noopener",
								className: "inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LinkHorizontal, { size: 11 }), entry.label]
							}, entry.label))
						})
					]
				})]
			})
		})]
	});
}
export { PublicProfilePage as component };
