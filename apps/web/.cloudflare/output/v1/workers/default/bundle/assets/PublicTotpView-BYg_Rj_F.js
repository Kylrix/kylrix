import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as Clock } from "./clock-MAFE5R8I.js";
import { t as Copy } from "./copy-DrKIFMJs.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as Shield } from "./shield-hP6RxnQ-.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { Ut as Logo } from "./router-CiT7hlJn.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { Jt as decodeDekFragment, Qt as looksEncrypted, Yt as decryptWithDek } from "./api-v1-zb3c3I23.js";
import { n as secondsRemaining, t as generateTotp } from "./totp-BeVkaAv0.js";
// src/components/vault/PublicTotpView.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function parseTempParams(segment) {
	if (!segment) return null;
	try {
		const json = atob(decodeDekFragment(segment));
		const parsed = JSON.parse(json);
		if (typeof parsed.seed !== "string" || !parsed.seed) return null;
		return {
			seed: parsed.seed,
			start: typeof parsed.start === "number" ? parsed.start : Date.now(),
			digits: typeof parsed.digits === "number" ? parsed.digits : 6,
			step: typeof parsed.step === "number" ? parsed.step : 30,
			algo: typeof parsed.algo === "string" ? parsed.algo : "SHA1"
		};
	} catch {
		return null;
	}
}
async function unlockSeed(secret, key) {
	if (!key) return {
		secret: null,
		issuer: null,
		accountName: null
	};
	const dek = decodeDekFragment(key);
	const open = async (value) => {
		if (!value) return null;
		if (!looksEncrypted(value)) return value;
		return decryptWithDek(value, dek);
	};
	return {
		secret: await open(secret.encryptedSecret),
		issuer: await open(secret.issuer),
		accountName: await open(secret.accountName)
	};
}
function PublicTotpView({ secret, keySegments, signedIn, comments }) {
	const tempParams = (0, import_react.useMemo)(() => keySegments?.[0] === "temp" ? parseTempParams(keySegments[1]) : null, [keySegments]);
	const isTemp = keySegments?.[0] === "temp";
	const legacyKey = !isTemp ? keySegments?.[0] : void 0;
	const [key, setKey] = (0, import_react.useState)(legacyKey ?? null);
	const [unlocked, setUnlocked] = (0, import_react.useState)(null);
	const [now, setNow] = (0, import_react.useState)(() => Date.now());
	const [copied, setCopied] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		const hash = window.location.hash.replace(/^#/, "");
		if (hash) setKey(hash);
	}, []);
	(0, import_react.useEffect)(() => {
		if (!secret || isTemp) return;
		let cancelled = false;
		unlockSeed(secret, key).then((next) => {
			if (!cancelled) setUnlocked(next);
		});
		return () => {
			cancelled = true;
		};
	}, [
		secret,
		key,
		isTemp
	]);
	(0, import_react.useEffect)(() => {
		const interval = window.setInterval(() => setNow(Date.now()), 1e3);
		return () => window.clearInterval(interval);
	}, []);
	const tempAlive = Boolean(tempParams && now - tempParams.start < 9e4);
	const tempSeconds = tempParams ? Math.max(0, Math.ceil((tempParams.start + 9e4 - now) / 1e3)) : 0;
	const seed = isTemp ? tempParams?.seed ?? null : unlocked?.secret ?? null;
	const digits = isTemp ? tempParams?.digits ?? 6 : secret?.digits ?? 6;
	const step = isTemp ? tempParams?.step ?? 30 : secret?.period ?? 30;
	const algorithm = isTemp ? tempParams?.algo ?? "SHA1" : secret?.algorithm ?? "SHA1";
	const code = seed ? generateTotp(seed, {
		digits,
		step,
		algorithm
	}) : null;
	const remaining = secondsRemaining(step, now);
	const title = (isTemp ? "Temporary code" : unlocked?.issuer) || secret?.account || unlocked?.accountName || "Authenticator";
	const subtitle = isTemp ? null : unlocked?.accountName ?? null;
	const copy = async () => {
		if (!code) return;
		try {
			await navigator.clipboard.writeText(code.replace(/\s/g, ""));
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-xl px-4 py-8 sm:px-6 md:py-12",
			children: (isTemp ? !tempParams || !tempAlive : !secret) ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: isTemp ? "This code link has expired" : "This authenticator is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: isTemp ? "Temporary links only work for 90 seconds. Ask the owner for a new one." : "The link may be expired, or the owner turned sharing off."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center sm:p-8",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 10 }), isTemp ? "Temporary code" : "Shared authenticator"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-1 break-words text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: title
					}),
					subtitle && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-0.5 break-words text-sm text-[var(--ob-text-muted)]",
						children: subtitle
					}),
					!isTemp && Boolean(secret) && !key ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-6 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs leading-5 text-[var(--ob-text-muted)]",
						children: "This link is missing its unlock key. Ask the owner for a fresh share link."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-6",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => void copy(),
								className: "inline-flex items-center gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-6 py-4 font-mono text-3xl font-semibold tracking-[0.18em] text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)]",
								children: [code ? code.replace(/(\d{3})(?=\d)/g, "$1 ") : "--- ---", copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
									size: 16,
									className: "text-[var(--ob-success)]"
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, { size: 16 })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--ob-text-subtle)]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { size: 12 }), isTemp ? `Link expires in ${tempSeconds}s` : `Refreshes in ${remaining}s`]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "mt-4 text-xs leading-5 text-[var(--ob-text-subtle)]",
								children: "Read-only view. Anyone with this link can see the code — the owner can stop sharing at any time."
							})
						]
					})
				]
			}), secret && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
				targetType: "totp",
				targetId: secret.id,
				signedIn,
				comments
			})] })
		})]
	});
}
export { PublicTotpView as t };
