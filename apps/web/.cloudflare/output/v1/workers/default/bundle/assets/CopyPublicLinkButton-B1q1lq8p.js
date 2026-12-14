import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as LinkHorizontal } from "./link-horizontal-C33fnMYY.js";
// src/components/share/CopyPublicLinkButton.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function CopyPublicLinkButton({ path, className }) {
	const [copied, setCopied] = (0, import_react.useState)(false);
	const timer = (0, import_react.useRef)(null);
	(0, import_react.useEffect)(() => () => {
		if (timer.current) window.clearTimeout(timer.current);
	}, []);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(`${window.location.origin}${path}`);
			setCopied(true);
			if (timer.current) window.clearTimeout(timer.current);
			timer.current = window.setTimeout(() => setCopied(false), 1600);
		} catch {}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
		type: "button",
		onClick: () => void copy(),
		"aria-label": "Copy public link",
		title: copied ? "Link copied" : "Copy public link",
		className: className ?? "inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
		children: [copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { size: 12 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LinkHorizontal, { size: 12 }), copied ? "Copied" : "Copy link"]
	});
}
export { CopyPublicLinkButton as t };
