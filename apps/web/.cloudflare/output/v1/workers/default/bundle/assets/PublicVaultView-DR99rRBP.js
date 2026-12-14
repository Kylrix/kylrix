import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as Copy } from "./copy-DrKIFMJs.js";
import { n as EyeOff, t as Eye } from "./eye-Dwxzex7K.js";
import { t as ExternalLink } from "./external-link-JSo4rrI9.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as Shield } from "./shield-hP6RxnQ-.js";
import { t as ObjectComments } from "./ObjectComments-BZ8WekZW.js";
import { Ut as Logo } from "./router-CiT7hlJn.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { Jt as decodeDekFragment, Qt as looksEncrypted, Yt as decryptWithDek } from "./api-v1-zb3c3I23.js";
// src/components/vault/PublicVaultView.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function customFieldPairs(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return Object.entries(parsed).filter(([, value]) => typeof value === "string" || typeof value === "number").map(([label, value]) => ({
			label,
			value: String(value)
		}));
	} catch {
		return [{
			label: "Custom fields",
			value: raw
		}];
	}
	return [];
}
async function decryptSecret(secret, key) {
	const fallbackName = looksEncrypted(secret.name) ? "Shared item" : secret.name || "Shared item";
	if (!key) return {
		name: fallbackName,
		username: null,
		password: null,
		url: null,
		notes: null,
		customFields: [],
		cardNumber: null,
		cardholderName: null,
		cardExpiry: null,
		cardCVV: null,
		cardPIN: null
	};
	const dek = decodeDekFragment(key);
	const open = async (value) => {
		if (!value) return null;
		return await decryptWithDek(value, dek);
	};
	const name = looksEncrypted(secret.name) ? await open(secret.name) ?? fallbackName : secret.name || "Shared item";
	const customRaw = await open(secret.customFields);
	return {
		name,
		username: await open(secret.username),
		password: await open(secret.password),
		url: await open(secret.url),
		notes: await open(secret.notes),
		customFields: customFieldPairs(customRaw),
		cardNumber: await open(secret.cardNumber),
		cardholderName: await open(secret.cardholderName),
		cardExpiry: await open(secret.cardExpiry),
		cardCVV: await open(secret.cardCVV),
		cardPIN: await open(secret.cardPIN)
	};
}
function FieldRow({ label, value, secret, link }) {
	const [shown, setShown] = (0, import_react.useState)(!secret);
	const [copied, setCopied] = (0, import_react.useState)(false);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "min-w-0 flex-1",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
					children: label
				}), link ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
					href: value,
					target: "_blank",
					rel: "noreferrer noopener",
					className: "mt-0.5 inline-flex items-center gap-1 break-all text-sm text-[var(--ob-primary)] hover:underline",
					children: [value, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ExternalLink, {
						size: 11,
						className: "shrink-0"
					})]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-0.5 break-words font-mono text-sm text-[var(--ob-text)]",
					children: shown ? value : "••••••••••••"
				})]
			}),
			secret && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				"aria-label": shown ? `Hide ${label}` : `Show ${label}`,
				onClick: () => setShown((prev) => !prev),
				className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: shown ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EyeOff, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { size: 13 })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				"aria-label": `Copy ${label}`,
				onClick: () => void copy(),
				className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, { size: 13 })
			})
		]
	});
}
function PublicVaultView({ secret, legacyKey, signedIn, comments }) {
	const [key, setKey] = (0, import_react.useState)(legacyKey ?? null);
	const [decrypted, setDecrypted] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		const hash = window.location.hash.replace(/^#/, "");
		if (hash) setKey(hash);
	}, []);
	(0, import_react.useEffect)(() => {
		if (!secret) return;
		let cancelled = false;
		decryptSecret(secret, key).then((next) => {
			if (!cancelled) setDecrypted(next);
		});
		return () => {
			cancelled = true;
		};
	}, [secret, key]);
	const fields = (0, import_react.useMemo)(() => {
		if (!decrypted) return [];
		const rows = [];
		if (decrypted.username) rows.push({
			label: "Username",
			value: decrypted.username
		});
		if (decrypted.password) rows.push({
			label: "Password",
			value: decrypted.password,
			secret: true
		});
		if (decrypted.url) rows.push({
			label: "Link",
			value: decrypted.url,
			link: true
		});
		if (decrypted.cardNumber) rows.push({
			label: "Card number",
			value: decrypted.cardNumber,
			secret: true
		});
		if (decrypted.cardholderName) rows.push({
			label: "Cardholder",
			value: decrypted.cardholderName
		});
		if (decrypted.cardExpiry) rows.push({
			label: "Expiry",
			value: decrypted.cardExpiry
		});
		if (decrypted.cardCVV) rows.push({
			label: "CVV",
			value: decrypted.cardCVV,
			secret: true
		});
		if (decrypted.cardPIN) rows.push({
			label: "PIN",
			value: decrypted.cardPIN,
			secret: true
		});
		for (const pair of decrypted.customFields) rows.push({
			label: pair.label,
			value: pair.value
		});
		return rows;
	}, [decrypted]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
			className: "mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 md:py-12",
			children: !secret ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, {
						size: 22,
						className: "mx-auto text-[var(--ob-text-subtle)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-3 text-lg font-semibold text-[var(--ob-text-strong)]",
						children: "This item is not public"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]",
						children: "The link may be expired, or the owner turned sharing off."
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
					className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-start gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-primary)]",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { size: 18 })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 10 }),
										"Shared ",
										secret.itemType
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-0.5 break-words text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
									children: decrypted?.name ?? "Shared item"
								})]
							})]
						}),
						!key && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs leading-5 text-[var(--ob-text-muted)]",
							children: "This link is missing its unlock key, so the saved fields stay sealed. Ask the owner for a fresh share link."
						}),
						key && !decrypted && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-4 text-sm text-[var(--ob-text-muted)]",
							children: "Unlocking…"
						}),
						decrypted && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-4 flex flex-col gap-2",
							children: [fields.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-sm text-[var(--ob-text-muted)]",
								children: "No saved fields were found for this item."
							}) : fields.map((field) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
								label: field.label,
								value: field.value,
								secret: field.secret,
								link: field.link
							}, `${field.label}-${field.value}`)), decrypted.notes && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]",
									children: "Notes"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ob-text)]",
									children: decrypted.notes
								})]
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-6 text-xs leading-5 text-[var(--ob-text-subtle)]",
					children: "Read-only view. Anyone with this link can open it — the owner can stop sharing at any time."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ObjectComments, {
					targetType: "vault",
					targetId: secret.id,
					signedIn,
					comments
				})
			] })
		})]
	});
}
export { PublicVaultView as t };
