import { Bt as useLoginDrawer } from "./router-CiT7hlJn.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/components/auth/SignInButton.tsx
var import_jsx_runtime = require_jsx_runtime();
function SignInButton({ className, label = "Sign in" }) {
	const { open } = useLoginDrawer();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
		type: "button",
		onClick: open,
		className: className ?? "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
		children: label
	});
}
export { SignInButton as t };
