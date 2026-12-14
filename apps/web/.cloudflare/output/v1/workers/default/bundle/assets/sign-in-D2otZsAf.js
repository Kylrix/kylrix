import { $t as Link, Et as Route, Vt as AuthForm, Wt as LogoMark } from "./router-CiT7hlJn.js";
import { r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
// src/routes/sign-in.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function SignInPage() {
	const session = Route.useLoaderData();
	const router = useRouter();
	if (session) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-sm rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-sm text-[var(--ob-text-muted)]",
				children: [
					"You are signed in as",
					" ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-medium text-[var(--ob-text-strong)]",
						children: session.email
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/app",
				className: "mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Continue"
			})]
		})
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-sm",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-6 flex items-center gap-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogoMark, { size: 36 }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-lg font-black tracking-tight text-[var(--ob-text-strong)]",
						children: "KYLRIX"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AuthForm, { onSuccess: () => router.navigate({ to: "/app" }) })
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-4 text-center text-xs text-[var(--ob-text-subtle)]",
					children: "Your data stays in your workspace. Secrets never leave your device."
				})
			]
		})
	});
}
export { SignInPage as component };
