import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { n as EyeOff, t as Eye } from "./eye-Dwxzex7K.js";
import { Jt as KeyRound, at as createVaultKeychain, qt as ShieldCheck } from "./router-CiT7hlJn.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as LockOpen } from "./lock-open-jJEqhAs6.js";
import { Xt as deriveMekFromMasterPassword, qt as createMekForPassword } from "./api-v1-zb3c3I23.js";
// src/components/vault/VaultUnlock.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function VaultUnlock({ keychain, onUnlock }) {
	const router = useRouter();
	const [password, setPassword] = (0, import_react.useState)("");
	const [confirm, setConfirm] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [show, setShow] = (0, import_react.useState)(false);
	const entry = keychain.find((item) => item.type === "password" && !item.isPending) ?? keychain.find((item) => item.type === "password");
	const setup = async (event) => {
		event.preventDefault();
		if (busy || !password) return;
		if (password.length < 8) {
			setError("Use at least 8 characters");
			return;
		}
		if (password !== confirm) {
			setError("Passwords do not match");
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const { mekBytes, wrappedKey, salt, params } = await createMekForPassword(password);
			await createVaultKeychain({ data: {
				wrappedKey,
				salt,
				params
			} });
			setPassword("");
			setConfirm("");
			await router.invalidate();
			onUnlock(mekBytes);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not set up your vault");
		} finally {
			setBusy(false);
		}
	};
	if (!entry) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => void setup(event),
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, {
				size: 20,
				className: "text-[var(--ob-text-subtle)]"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "mt-3 text-sm font-semibold text-[var(--ob-text-strong)]",
				children: "Set up your vault"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 max-w-md text-sm text-[var(--ob-text-muted)]",
				children: "Choose a master password. It encrypts your vault on this device and is never sent to the server. There is no way to recover it if you forget it."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-4 flex flex-col gap-2 sm:flex-row",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "password",
						value: password,
						onChange: (event) => setPassword(event.target.value),
						placeholder: "Master password",
						autoComplete: "new-password",
						className: "h-10 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "password",
						value: confirm,
						onChange: (event) => setConfirm(event.target.value),
						placeholder: "Confirm password",
						autoComplete: "new-password",
						className: "h-10 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "submit",
						disabled: busy || !password || !confirm,
						className: "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 15 }), busy ? "Setting up…" : "Create vault"]
					})
				]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
				children: error
			})
		]
	});
	const submit = async (event) => {
		event.preventDefault();
		if (busy || !password) return;
		setBusy(true);
		setError(null);
		try {
			const mek = await deriveMekFromMasterPassword({
				password,
				salt: entry.salt,
				wrappedKey: entry.wrappedKey,
				params: entry.params,
				isArgon: entry.isArgon
			});
			if (!mek) {
				setError("That master password did not unlock the vault.");
				return;
			}
			setPassword("");
			onUnlock(mek);
		} catch {
			setError("Could not unlock the vault on this device.");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => void submit(event),
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, {
					size: 18,
					className: "text-[var(--ob-primary)]"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-sm font-semibold text-[var(--ob-text-strong)]",
					children: "Unlock your vault"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 max-w-md text-sm text-[var(--ob-text-muted)]",
				children: "Enter your master password. It is used on this device only to decrypt names and fields — it is never sent to the server."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-4 flex flex-col gap-2 sm:flex-row",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "relative flex-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: show ? "text" : "password",
						value: password,
						onChange: (event) => setPassword(event.target.value),
						placeholder: "Master password",
						autoComplete: "current-password",
						className: "h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] pl-3 pr-10 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setShow((value) => !value),
						"aria-label": show ? "Hide password" : "Show password",
						className: "absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: show ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EyeOff, { size: 15 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { size: 15 })
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "submit",
					disabled: busy || !password,
					className: "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LockOpen, { size: 15 }), busy ? "Unlocking…" : "Unlock"]
				})]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
				children: error
			})
		]
	});
}
export { VaultUnlock as t };
