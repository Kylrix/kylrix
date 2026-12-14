import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Copy } from "./copy-DrKIFMJs.js";
import { n as EyeOff, t as Eye } from "./eye-Dwxzex7K.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { It as createLocalStore, Jt as KeyRound, Lt as readCache, Rt as writeCache, ct as deleteVaultSecret, dt as updateVaultSecret, ot as createVaultSecret, qt as ShieldCheck, u as Route, ut as setVaultSecretPublic } from "./router-CiT7hlJn.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Pencil } from "./pencil-VNXxs6UL.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { t as VaultUnlock } from "./VaultUnlock-r_bmb9Og.js";
import { r as formatRelativeTime } from "./format-CU7iKhQo.js";
import { $t as sealFields, Kt as VAULT_ENCRYPTED_FIELDS, Zt as encodeDekFragment, nn as unwrapDekBase64, tn as unsealVaultRow } from "./api-v1-zb3c3I23.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/lib/offline/vault-store.ts
var import_react = /* @__PURE__ */ __toESM(require_react());
var store = createLocalStore("vault");
async function listLocalVaultItems() {
	return (await store.list()).sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
}
async function saveLocalVaultItem(item) {
	await store.save(item);
}
async function deleteLocalVaultItem(id) {
	await store.remove(id);
}
function vaultFieldsFromRow(row) {
	return {
		username: row.username,
		password: row.password,
		url: row.url,
		notes: row.notes,
		customFields: row.customFields,
		cardNumber: row.cardNumber,
		cardholderName: row.cardholderName,
		cardExpiry: row.cardExpiry,
		cardCVV: row.cardCVV,
		cardPIN: row.cardPIN
	};
}
// src/routes/_app.vault.index.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var TYPE_LABELS = {
	login: "Login",
	password: "Password",
	card: "Card",
	note: "Secure note",
	api_key: "API key",
	env: "Environment bundle",
	identity: "Identity",
	secret: "Secret"
};
function labelFor(item) {
	const key = (item.itemType || item.type || "").toLowerCase();
	return TYPE_LABELS[key] ?? (key ? key.replace(/[_-]+/g, " ") : "Item");
}
function FieldRow({ label, value, secret = false }) {
	const [revealed, setRevealed] = (0, import_react.useState)(false);
	const [copied, setCopied] = (0, import_react.useState)(false);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex items-start gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "min-w-0 flex-1",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-[10px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: label
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-0.5 break-all font-mono text-sm text-[var(--ob-text)]",
				children: secret && !revealed ? "•".repeat(Math.min(value.length, 16)) : value
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex shrink-0 items-center gap-1",
			children: [secret && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => setRevealed((current) => !current),
				"aria-label": revealed ? `Hide ${label}` : `Show ${label}`,
				className: "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: revealed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EyeOff, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { size: 13 })
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => void copy(),
				"aria-label": `Copy ${label}`,
				className: "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
					size: 13,
					className: "text-[var(--ob-success)]"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, { size: 13 })
			})]
		})]
	});
}
function customFieldPairs(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (Array.isArray(parsed)) return parsed.filter((entry) => Boolean(entry) && typeof entry === "object").map((entry) => ({
			label: String(entry.label ?? entry.key ?? entry.name ?? "Field"),
			value: String(entry.value ?? "")
		})).filter((pair) => pair.value.length > 0);
		if (parsed && typeof parsed === "object") return Object.entries(parsed).filter(([, value]) => typeof value === "string" || typeof value === "number").map(([key, value]) => ({
			label: key,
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
function VaultDetail({ row, unsealed, mek, offline, onDelete, onSaved }) {
	const pairs = customFieldPairs(unsealed.customFields);
	const [editing, setEditing] = (0, import_react.useState)(false);
	const [saving, setSaving] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [shareBusy, setShareBusy] = (0, import_react.useState)(false);
	const [shareCopied, setShareCopied] = (0, import_react.useState)(false);
	const [shareError, setShareError] = (0, import_react.useState)(null);
	const [draft, setDraft] = (0, import_react.useState)({
		name: unsealed.name ?? "",
		username: unsealed.username ?? "",
		password: unsealed.password ?? "",
		url: unsealed.url ?? "",
		notes: unsealed.notes ?? ""
	});
	const inputClass = "h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]";
	const save = async (event) => {
		event.preventDefault();
		if (saving) return;
		setSaving(true);
		setError(null);
		try {
			const { encryptedFields } = await sealFields({
				name: draft.name,
				username: draft.username,
				password: draft.password,
				url: draft.url,
				notes: draft.notes
			}, VAULT_ENCRYPTED_FIELDS, mek, row.dek);
			const fields = {
				username: encryptedFields.username ?? null,
				password: encryptedFields.password ?? null,
				url: encryptedFields.url ?? null,
				notes: encryptedFields.notes ?? null
			};
			try {
				if (offline) throw new Error("offline");
				await updateVaultSecret({ data: {
					id: row.id,
					title: encryptedFields.name ?? draft.name.trim(),
					fields
				} });
			} catch {
				await saveLocalVaultItem({
					...row,
					name: encryptedFields.name ?? draft.name.trim(),
					username: fields.username,
					password: fields.password,
					url: fields.url,
					notes: fields.notes,
					updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
					localOnly: true,
					pendingKind: "update"
				});
			}
			setEditing(false);
			await onSaved();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save changes");
		} finally {
			setSaving(false);
		}
	};
	const toggleShare = async () => {
		if (shareBusy) return;
		setShareBusy(true);
		setShareError(null);
		try {
			const next = !row.isPublic;
			if (offline) throw new Error("Connect to change sharing");
			await setVaultSecretPublic({ data: {
				id: row.id,
				isPublic: next
			} });
			if (next) {
				const dek = await unwrapDekBase64(row, mek);
				if (!dek) throw new Error("This item has no unlock key yet");
				const url = `${window.location.origin}/vault/${row.id}#${encodeDekFragment(dek)}`;
				await navigator.clipboard.writeText(url);
				setShareCopied(true);
				window.setTimeout(() => setShareCopied(false), 1600);
			}
			await onSaved();
		} catch (caught) {
			setShareError(caught instanceof Error ? caught.message : "Could not update sharing");
		} finally {
			setShareBusy(false);
		}
	};
	if (editing) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => void save(event),
		className: "flex flex-col gap-2 border-t border-[var(--ob-border)] px-4 py-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-2 sm:grid-cols-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: draft.name,
						onChange: (event) => setDraft({
							...draft,
							name: event.target.value
						}),
						placeholder: "Item name",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: draft.username,
						onChange: (event) => setDraft({
							...draft,
							username: event.target.value
						}),
						placeholder: "Username or email",
						autoComplete: "off",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: draft.password,
						onChange: (event) => setDraft({
							...draft,
							password: event.target.value
						}),
						placeholder: "Password or secret",
						autoComplete: "new-password",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: draft.url,
						onChange: (event) => setDraft({
							...draft,
							url: event.target.value
						}),
						placeholder: "Link (optional)",
						className: inputClass
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
				value: draft.notes,
				onChange: (event) => setDraft({
					...draft,
					notes: event.target.value
				}),
				placeholder: "Notes (optional)",
				rows: 2,
				className: "w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-[var(--ob-danger)]",
				children: error
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					disabled: saving || !draft.name.trim(),
					className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
					children: saving ? "Saving…" : "Save changes"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => setEditing(false),
					className: "rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Cancel"
				})]
			})
		]
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex flex-col gap-2 border-t border-[var(--ob-border)] px-4 py-3",
		children: [
			unsealed.username && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "Username",
				value: unsealed.username
			}),
			unsealed.password && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "Password",
				value: unsealed.password,
				secret: true
			}),
			unsealed.url && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "Link",
				value: unsealed.url
			}),
			unsealed.cardNumber && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "Card number",
				value: unsealed.cardNumber,
				secret: true
			}),
			unsealed.cardholderName && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "Cardholder",
				value: unsealed.cardholderName
			}),
			unsealed.cardExpiry && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "Expiry",
				value: unsealed.cardExpiry
			}),
			unsealed.cardCVV && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "CVV",
				value: unsealed.cardCVV,
				secret: true
			}),
			unsealed.cardPIN && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: "PIN",
				value: unsealed.cardPIN,
				secret: true
			}),
			pairs.map((pair) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FieldRow, {
				label: pair.label,
				value: pair.value
			}, `${pair.label}-${pair.value}`)),
			unsealed.notes && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-[10px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
					children: "Notes"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ob-text)]",
					children: unsealed.notes
				})]
			}),
			!unsealed.username && !unsealed.password && !unsealed.url && !unsealed.notes && pairs.length === 0 && !unsealed.cardNumber && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-[var(--ob-text-muted)]",
				children: "No readable fields were found for this item."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap justify-end gap-2 pt-1",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void toggleShare(),
						disabled: shareBusy,
						className: `inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${row.isPublic ? "border-[var(--ob-success)]/50 text-[var(--ob-success)] hover:bg-[var(--ob-hover)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]"}`,
						children: [row.isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 12 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 12 }), shareCopied ? "Link copied" : row.isPublic ? "Stop sharing" : "Share"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => {
							setDraft({
								name: unsealed.name ?? "",
								username: unsealed.username ?? "",
								password: unsealed.password ?? "",
								url: unsealed.url ?? "",
								notes: unsealed.notes ?? ""
							});
							setEditing(true);
						},
						className: "inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, { size: 12 }), "Edit"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: onDelete,
						className: "inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 12 }), "Move to trash"]
					})
				]
			}),
			shareError && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-right text-xs text-[var(--ob-danger)]",
				children: shareError
			})
		]
	});
}
var NEW_TYPES = [
	"login",
	"password",
	"card",
	"note",
	"api_key"
];
function NewVaultItem({ mek, offline, onSaved }) {
	const [open, setOpen] = (0, import_react.useState)(false);
	const [type, setType] = (0, import_react.useState)("login");
	const [name, setName] = (0, import_react.useState)("");
	const [username, setUsername] = (0, import_react.useState)("");
	const [password, setPassword] = (0, import_react.useState)("");
	const [url, setUrl] = (0, import_react.useState)("");
	const [notes, setNotes] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const inputClass = "h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]";
	const save = async (event) => {
		event.preventDefault();
		if (busy || !name.trim()) return;
		setBusy(true);
		setError(null);
		try {
			const { encryptedFields, wrappedDek } = await sealFields({
				name,
				username,
				password,
				url,
				notes
			}, VAULT_ENCRYPTED_FIELDS, mek);
			const metadata = JSON.stringify({
				itemType: type,
				dek: wrappedDek
			});
			const fields = {
				username: encryptedFields.username ?? null,
				password: encryptedFields.password ?? null,
				url: encryptedFields.url ?? null,
				notes: encryptedFields.notes ?? null
			};
			try {
				if (offline) throw new Error("offline");
				await createVaultSecret({ data: {
					type,
					title: encryptedFields.name ?? name.trim(),
					metadata,
					fields
				} });
			} catch {
				await saveLocalVaultItem({
					id: crypto.randomUUID(),
					type,
					itemType: type,
					storageVersion: 2,
					workspaceId: null,
					updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
					name: encryptedFields.name ?? name.trim(),
					username: fields.username,
					password: fields.password,
					url: fields.url,
					notes: fields.notes,
					customFields: null,
					cardNumber: null,
					cardholderName: null,
					cardExpiry: null,
					cardCVV: null,
					cardPIN: null,
					dek: wrappedDek,
					localOnly: true,
					pendingKind: "create",
					pendingType: type,
					pendingMetadata: metadata
				});
			}
			setName("");
			setUsername("");
			setPassword("");
			setUrl("");
			setNotes("");
			setOpen(false);
			onSaved();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the item");
		} finally {
			setBusy(false);
		}
	};
	if (!open) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
		type: "button",
		onClick: () => setOpen(true),
		className: "mb-4 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { size: 15 }), "Add item"]
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => void save(event),
		className: "mb-4 flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-2 sm:grid-cols-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: name,
						onChange: (event) => setName(event.target.value),
						placeholder: "Item name",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
						value: type,
						onChange: (event) => setType(event.target.value),
						className: inputClass,
						children: NEW_TYPES.map((value) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value,
							children: TYPE_LABELS[value] ?? value
						}, value))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: username,
						onChange: (event) => setUsername(event.target.value),
						placeholder: "Username or email",
						autoComplete: "off",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: password,
						onChange: (event) => setPassword(event.target.value),
						placeholder: "Password or secret",
						autoComplete: "new-password",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: url,
						onChange: (event) => setUrl(event.target.value),
						placeholder: "Link (optional)",
						className: inputClass
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
				value: notes,
				onChange: (event) => setNotes(event.target.value),
				placeholder: "Notes (optional)",
				rows: 2,
				className: "w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-[11px] text-[var(--ob-text-subtle)]",
				children: "Everything is encrypted on this device before it is saved."
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-[var(--ob-danger)]",
				children: error
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					disabled: busy || !name.trim(),
					className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
					children: busy ? "Saving…" : "Save item"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => setOpen(false),
					className: "rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Cancel"
				})]
			})
		]
	});
}
function VaultPage() {
	const { signedIn, keychain, secrets, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const router = useRouter();
	const [mek, setMek] = (0, import_react.useState)(null);
	const [unsealed, setUnsealed] = (0, import_react.useState)({});
	const [typeFilter, setTypeFilter] = (0, import_react.useState)(null);
	const [expandedId, setExpandedId] = (0, import_react.useState)(null);
	const [cachedKeychain, setCachedKeychain] = (0, import_react.useState)([]);
	const [cachedSecrets, setCachedSecrets] = (0, import_react.useState)([]);
	const [localItems, setLocalItems] = (0, import_react.useState)([]);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const refreshLocal = async () => {
		setLocalItems(await listLocalVaultItems());
	};
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		listLocalVaultItems().then((rows) => {
			if (!state.cancelled) setLocalItems(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn) return;
		writeCache("vault:keychain", keychain);
		writeCache("vault:secrets", secrets);
	}, [
		offline,
		signedIn,
		keychain,
		secrets
	]);
	(0, import_react.useEffect)(() => {
		if (!offline) return;
		const state = { cancelled: false };
		Promise.all([readCache("vault:keychain"), readCache("vault:secrets")]).then(([cachedChain, cachedRows]) => {
			if (state.cancelled) return;
			setCachedKeychain(cachedChain);
			setCachedSecrets(cachedRows);
		});
		return () => {
			state.cancelled = true;
		};
	}, [offline]);
	(0, import_react.useEffect)(() => {
		if (offline || localItems.length === 0 || syncing.current) return;
		syncing.current = true;
		(async () => {
			const pushed = [];
			try {
				for (const item of localItems) {
					if (item.pendingKind === "delete") await deleteVaultSecret({ data: { id: item.id } });
					else if (item.pendingKind === "update") await updateVaultSecret({ data: {
						id: item.id,
						title: item.name,
						fields: vaultFieldsFromRow(item)
					} });
					else await createVaultSecret({ data: {
						type: item.pendingType ?? item.type,
						title: item.name,
						metadata: item.pendingMetadata ?? null,
						fields: vaultFieldsFromRow(item)
					} });
					await deleteLocalVaultItem(item.id);
					pushed.push(item.id);
				}
				setLocalItems((rows) => rows.filter((row) => !pushed.includes(row.id)));
				await router.invalidate();
			} catch {
				if (pushed.length > 0) setLocalItems((rows) => rows.filter((row) => !pushed.includes(row.id)));
			} finally {
				syncing.current = false;
			}
		})();
	}, [
		offline,
		localItems,
		router,
		onlineTick
	]);
	const allSecrets = (0, import_react.useMemo)(() => {
		const source = offline ? cachedSecrets : secrets;
		const localById = new Map(localItems.map((row) => [row.id, row]));
		const deletedIds = new Set(localItems.filter((row) => row.pendingKind === "delete").map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const secret of source) {
			if (deletedIds.has(secret.id)) continue;
			seen.add(secret.id);
			merged.push(localById.get(secret.id) ?? secret);
		}
		for (const item of localItems) {
			if (seen.has(item.id) || item.pendingKind === "delete") continue;
			seen.add(item.id);
			merged.push(item);
		}
		return merged;
	}, [
		offline,
		cachedSecrets,
		secrets,
		localItems
	]);
	(0, import_react.useEffect)(() => {
		if (!mek) {
			setUnsealed({});
			return;
		}
		const state = { cancelled: false };
		const run = async () => {
			const entries = await Promise.all(allSecrets.map(async (secret) => {
				const fields = await unsealVaultRow({ ...secret }, mek);
				return [secret.id, fields];
			}));
			if (!state.cancelled) setUnsealed(Object.fromEntries(entries));
		};
		run();
		return () => {
			state.cancelled = true;
		};
	}, [mek, allSecrets]);
	const scoped = (0, import_react.useMemo)(() => allSecrets.filter((item) => active ? item.workspaceId === active.id : !item.workspaceId), [allSecrets, active]);
	const types = (0, import_react.useMemo)(() => {
		const counts = /* @__PURE__ */ new Map();
		for (const item of scoped) {
			const label = labelFor(item);
			counts.set(label, (counts.get(label) ?? 0) + 1);
		}
		return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
	}, [scoped]);
	const visible = (0, import_react.useMemo)(() => typeFilter ? scoped.filter((item) => labelFor(item) === typeFilter) : scoped, [scoped, typeFilter]);
	const unlocked = Boolean(mek);
	const displayName = (item) => {
		const name = unsealed[item.id]?.name;
		if (!name) return `Encrypted ${labelFor(item).toLowerCase()}`;
		return name;
	};
	const lock = () => {
		setMek(null);
		setUnsealed({});
		setExpandedId(null);
	};
	const removeItem = async (id) => {
		const row = allSecrets.find((item) => item.id === id);
		if (row?.pendingKind === "create") {
			await deleteLocalVaultItem(id);
			setExpandedId(null);
			await refreshLocal();
			return;
		}
		try {
			if (offline) throw new Error("offline");
			await deleteVaultSecret({ data: { id } });
			await router.invalidate();
		} catch {
			if (!row) return;
			await saveLocalVaultItem({
				...row,
				localOnly: true,
				pendingKind: "delete"
			});
			setExpandedId(null);
			await refreshLocal();
		}
	};
	const chain = offline ? cachedKeychain : keychain;
	const refreshAfterSave = async () => {
		await refreshLocal();
		if (!offline) await router.invalidate();
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "Vault",
			description: unlocked ? "Decrypted on this device. Lock when you are done." : "Secrets stay encrypted on the server. Unlock here to read them on this device.",
			action: unlocked ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: lock,
				className: "inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 15 }), "Lock vault"]
			}) : void 0
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Showing vault items saved on this device." })]
		}),
		offline && chain.length === 0 && allSecrets.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 22 }),
			title: "Vault not saved on this device",
			description: "Open your vault once while online so it can unlock here next time."
		}) : !signedIn && !offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 22 }),
			title: "Sign in to see your vault",
			description: "Vault items are tied to your account and decrypted only on your devices.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			!unlocked && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(VaultUnlock, {
				keychain: chain,
				onUnlock: setMek
			}),
			mek && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NewVaultItem, {
				mek,
				offline,
				onSaved: () => void refreshAfterSave()
			}),
			scoped.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-4",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
					icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 22 }),
					title: "No items yet",
					description: "Vault items you save in a Kylrix app will appear here, grouped by type."
				})
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-4 mb-4 flex flex-wrap gap-1.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					"aria-pressed": !typeFilter,
					onClick: () => setTypeFilter(null),
					className: `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${!typeFilter ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
					children: ["All", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "ml-1.5 text-[var(--ob-text-subtle)]",
						children: scoped.length
					})]
				}), types.map(([label, count]) => {
					const isActive = typeFilter === label;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						"aria-pressed": isActive,
						onClick: () => setTypeFilter(isActive ? null : label),
						className: `rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${isActive ? "border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]" : "border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
						children: [label, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "ml-1.5 text-[var(--ob-text-subtle)]",
							children: count
						})]
					}, label);
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "flex flex-col gap-2",
				children: visible.map((item) => {
					const isOpen = expandedId === item.id;
					const fields = unsealed[item.id];
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
						className: "overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setExpandedId(isOpen ? null : item.id),
								"aria-expanded": isOpen,
								className: "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--ob-hover)]",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]",
										children: unlocked && fields?.name ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, {
											size: 14,
											className: "text-[var(--ob-primary)]"
										}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 14 })
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "min-w-0 flex-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "truncate text-sm font-semibold capitalize text-[var(--ob-text-strong)]",
											children: displayName(item)
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
											className: "text-xs text-[var(--ob-text-muted)]",
											children: [
												labelFor(item),
												" · Updated ",
												formatRelativeTime(item.updatedAt)
											]
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
										children: unlocked && fields?.name ? "Open" : "Locked"
									}),
									item.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
										children: item.pendingKind === "create" ? "On this device" : "Waiting to sync"
									})
								]
							}),
							isOpen && fields && mek && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(VaultDetail, {
								row: item,
								unsealed: fields,
								mek,
								offline,
								onDelete: () => void removeItem(item.id),
								onSaved: refreshAfterSave
							}),
							isOpen && !fields && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "border-t border-[var(--ob-border)] px-4 py-3",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, {
										size: 13,
										className: "text-[var(--ob-success)]"
									}), "Unlock the vault to read this item."]
								})
							})
						]
					}, item.id);
				})
			})] })
		] })
	] });
}
export { VaultPage as component };
