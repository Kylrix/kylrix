import { Vt as AuthForm, Wt as LogoMark } from "./router-CiT7hlJn.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/login.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function LoginPage() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-12 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "w-full max-w-sm",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-6 flex items-center gap-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogoMark, { size: 34 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-lg font-black tracking-tight text-[var(--ob-text-strong)]",
						children: "KYLRIX"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-[var(--ob-text-muted)]",
						children: "Sign in or create an account."
					})] })]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AuthForm, { onSuccess: () => window.location.assign("/app") })
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-4 text-center text-xs text-[var(--ob-text-subtle)]",
					children: "Your local work stays on this device. Signing in only syncs it."
				})
			]
		})
	});
}
export { LoginPage as component };
