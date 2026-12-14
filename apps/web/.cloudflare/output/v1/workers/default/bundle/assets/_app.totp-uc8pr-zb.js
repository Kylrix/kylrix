import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { t as Check } from "./check-DvzfF_C4.js";
import { t as CloudOff } from "./cloud-off-10tNqf0x.js";
import { t as Copy } from "./copy-DrKIFMJs.js";
import { t as Globe } from "./globe-629f8t_1.js";
import { t as GlobeLock } from "./globe-lock-DyKhuSi4.js";
import { t as Lock } from "./lock-BiZLuB6m.js";
import { t as Plus } from "./plus-BhneITiJ.js";
import { It as createLocalStore, Lt as readCache, Rt as writeCache, it as createTotpSecret, lt as setTotpSecretPublic, qt as ShieldCheck, rt as Route, st as deleteTotpSecret } from "./router-CiT7hlJn.js";
import { t as Trash } from "./trash-DBv6xd0N.js";
import { n as PageHeader, t as EmptyState } from "./PageHeader-NME4R9Ys.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { t as VaultUnlock } from "./VaultUnlock-r_bmb9Og.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
import { t as formatDateLabel } from "./format-CU7iKhQo.js";
import { $t as sealFields, Zt as encodeDekFragment, en as unsealFields, nn as unwrapDekBase64 } from "./api-v1-zb3c3I23.js";
import { n as secondsRemaining, t as generateTotp } from "./totp-BeVkaAv0.js";
import { t as useOnlineTick } from "./online-E7ak9E-9.js";
// src/lib/offline/totp-store.ts
var import_react = /* @__PURE__ */ __toESM(require_react());
var store = createLocalStore("totp");
async function listLocalTotpItems() {
	return (await store.list()).sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
}
async function saveLocalTotpItem(item) {
	await store.save(item);
}
async function deleteLocalTotpItem(id) {
	await store.remove(id);
}
// src/routes/_app.totp.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var TOTP_FIELDS = [
	"issuer",
	"accountName",
	"secretKey",
	"url"
];
function TotpCard({ item, fields, now, onDelete, onToggleShare }) {
	const [copied, setCopied] = (0, import_react.useState)(false);
	const [shareBusy, setShareBusy] = (0, import_react.useState)(false);
	const [shareCopied, setShareCopied] = (0, import_react.useState)(false);
	const [shareError, setShareError] = (0, import_react.useState)(null);
	const secret = fields?.secretKey ?? null;
	const readable = Boolean(secret) && secret !== item.encryptedSecret;
	const code = readable ? generateTotp(secret, {
		step: item.period,
		digits: item.digits,
		algorithm: item.algorithm,
		timestamp: now
	}) : null;
	const remaining = secondsRemaining(item.period, now);
	const progress = Math.round(remaining / item.period * 100);
	const copy = async () => {
		if (!code) return;
		try {
			await navigator.clipboard.writeText(code);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {}
	};
	const share = async () => {
		if (shareBusy) return;
		setShareBusy(true);
		setShareError(null);
		try {
			if (await onToggleShare()) {
				setShareCopied(true);
				window.setTimeout(() => setShareCopied(false), 1600);
			}
		} catch (caught) {
			setShareError(caught instanceof Error ? caught.message : "Could not update sharing");
		} finally {
			setShareBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, {
							size: 14,
							className: readable ? "text-[var(--ob-primary)]" : void 0
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "min-w-0 flex-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "truncate text-sm font-semibold text-[var(--ob-text-strong)]",
							children: fields?.issuer || (readable ? "Authenticator" : "Encrypted authenticator")
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "truncate text-xs text-[var(--ob-text-muted)]",
							children: fields?.accountName || `Added ${formatDateLabel(item.createdAt)}`
						})]
					}),
					code ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "font-mono text-lg font-semibold tracking-[0.18em] text-[var(--ob-text-strong)]",
							children: [
								code.slice(0, Math.ceil(code.length / 2)),
								" ",
								code.slice(Math.ceil(code.length / 2))
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => void copy(),
							"aria-label": "Copy code",
							className: "flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
							children: copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
								size: 14,
								className: "text-[var(--ob-success)]"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, { size: 14 })
						})]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]",
						children: fields ? "Unreadable" : "Locked"
					}),
					item.localOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]",
						children: item.pendingKind === "create" ? "On this device" : "Waiting to sync"
					}),
					fields && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => void share(),
						disabled: shareBusy,
						"aria-label": item.isPublic ? "Stop sharing authenticator" : "Share authenticator",
						title: shareCopied ? "Link copied" : item.isPublic ? "Stop sharing" : "Share",
						className: `flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${item.isPublic ? "text-[var(--ob-success)] hover:bg-[var(--ob-hover)]" : "text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"}`,
						children: shareCopied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { size: 13 }) : item.isPublic ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlobeLock, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { size: 13 })
					}),
					fields && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: onDelete,
						"aria-label": "Delete authenticator",
						className: "flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash, { size: 13 })
					})
				]
			}),
			shareError && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-right text-[10px] text-[var(--ob-danger)]",
				children: shareError
			}),
			code && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-2 flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "h-1 flex-1 overflow-hidden rounded-full bg-[var(--ob-chip)]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "h-full rounded-full bg-[var(--ob-primary)] transition-[width] duration-1000 ease-linear",
						style: { width: `${progress}%` }
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "w-8 shrink-0 text-right text-[10px] font-medium text-[var(--ob-text-subtle)]",
					children: [remaining, "s"]
				})]
			})
		]
	});
}
function NewTotp({ mek, offline, onSaved }) {
	const [open, setOpen] = (0, import_react.useState)(false);
	const [issuer, setIssuer] = (0, import_react.useState)("");
	const [accountName, setAccountName] = (0, import_react.useState)("");
	const [secret, setSecret] = (0, import_react.useState)("");
	const [algorithm, setAlgorithm] = (0, import_react.useState)("SHA1");
	const [digits, setDigits] = (0, import_react.useState)("6");
	const [period, setPeriod] = (0, import_react.useState)("30");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const inputClass = "h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]";
	const save = async (event) => {
		event.preventDefault();
		if (busy || !secret.trim()) return;
		setBusy(true);
		setError(null);
		try {
			const { encryptedFields, wrappedDek } = await sealFields({
				issuer,
				accountName,
				secretKey: secret.trim().replace(/\s+/g, "")
			}, TOTP_FIELDS, mek);
			const account = issuer.trim() || accountName.trim() || "Authenticator";
			const metadata = JSON.stringify({
				issuer: encryptedFields.issuer ?? null,
				accountName: encryptedFields.accountName ?? null,
				algorithm,
				digits: Number(digits),
				period: Number(period),
				dek: wrappedDek
			});
			try {
				if (offline) throw new Error("offline");
				await createTotpSecret({ data: {
					account,
					encryptedSecret: encryptedFields.secretKey ?? "",
					metadata
				} });
			} catch {
				await saveLocalTotpItem({
					id: crypto.randomUUID(),
					createdAt: (/* @__PURE__ */ new Date()).toISOString(),
					encryptedSecret: encryptedFields.secretKey ?? "",
					accountName: encryptedFields.accountName ?? null,
					issuer: encryptedFields.issuer ?? null,
					url: null,
					dek: wrappedDek,
					algorithm,
					digits: Number(digits),
					period: Number(period),
					localOnly: true,
					pendingKind: "create",
					pendingAccount: account,
					pendingMetadata: metadata
				});
			}
			setIssuer("");
			setAccountName("");
			setSecret("");
			setAlgorithm("SHA1");
			setDigits("6");
			setPeriod("30");
			setOpen(false);
			onSaved();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not save the authenticator");
		} finally {
			setBusy(false);
		}
	};
	if (!open) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
		type: "button",
		onClick: () => setOpen(true),
		className: "mb-4 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { size: 15 }), "Add authenticator"]
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => void save(event),
		className: "mb-4 flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-2 sm:grid-cols-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: issuer,
						onChange: (event) => setIssuer(event.target.value),
						placeholder: "Service (e.g. GitHub)",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: accountName,
						onChange: (event) => setAccountName(event.target.value),
						placeholder: "Account name",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: secret,
						onChange: (event) => setSecret(event.target.value),
						placeholder: "Base32 secret",
						autoComplete: "off",
						className: inputClass
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
						value: algorithm,
						onChange: (event) => setAlgorithm(event.target.value),
						className: inputClass,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: "SHA1",
								children: "SHA-1"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: "SHA256",
								children: "SHA-256"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: "SHA512",
								children: "SHA-512"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
						value: digits,
						onChange: (event) => setDigits(event.target.value),
						className: inputClass,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: "6",
							children: "6 digits"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: "8",
							children: "8 digits"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
						value: period,
						onChange: (event) => setPeriod(event.target.value),
						className: inputClass,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: "30",
							children: "30 seconds"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: "60",
							children: "60 seconds"
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-[11px] text-[var(--ob-text-subtle)]",
				children: "Paste the setup key from the service. It is encrypted on this device before saving."
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-[var(--ob-danger)]",
				children: error
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					disabled: busy || !secret.trim(),
					className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50",
					children: busy ? "Saving…" : "Save authenticator"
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
function TotpPage() {
	const { signedIn, keychain, items, offline } = Route.useLoaderData();
	const { active } = useWorkspace();
	const router = useRouter();
	const [mek, setMek] = (0, import_react.useState)(null);
	const [unsealed, setUnsealed] = (0, import_react.useState)({});
	const [now, setNow] = (0, import_react.useState)(() => Date.now());
	const [cachedKeychain, setCachedKeychain] = (0, import_react.useState)([]);
	const [cachedItems, setCachedItems] = (0, import_react.useState)([]);
	const [localItems, setLocalItems] = (0, import_react.useState)([]);
	const syncing = (0, import_react.useRef)(false);
	const onlineTick = useOnlineTick();
	const refreshLocal = async () => {
		setLocalItems(await listLocalTotpItems());
	};
	(0, import_react.useEffect)(() => {
		const state = { cancelled: false };
		listLocalTotpItems().then((rows) => {
			if (!state.cancelled) setLocalItems(rows);
		});
		return () => {
			state.cancelled = true;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (offline || !signedIn) return;
		writeCache("vault:keychain", keychain);
		writeCache("vault:totp", items);
	}, [
		offline,
		signedIn,
		keychain,
		items
	]);
	(0, import_react.useEffect)(() => {
		if (!offline) return;
		const state = { cancelled: false };
		Promise.all([readCache("vault:keychain"), readCache("vault:totp")]).then(([cachedChain, cachedRows]) => {
			if (state.cancelled) return;
			setCachedKeychain(cachedChain);
			setCachedItems(cachedRows);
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
					if (item.pendingKind === "delete") await deleteTotpSecret({ data: { id: item.id } });
					else await createTotpSecret({ data: {
						account: item.pendingAccount ?? "Authenticator",
						encryptedSecret: item.encryptedSecret,
						metadata: item.pendingMetadata ?? null
					} });
					await deleteLocalTotpItem(item.id);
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
	const allItems = (0, import_react.useMemo)(() => {
		const source = offline ? cachedItems : items;
		const localById = new Map(localItems.map((row) => [row.id, row]));
		const deletedIds = new Set(localItems.filter((row) => row.pendingKind === "delete").map((row) => row.id));
		const seen = /* @__PURE__ */ new Set();
		const merged = [];
		for (const item of source) {
			if (deletedIds.has(item.id)) continue;
			seen.add(item.id);
			merged.push(localById.get(item.id) ?? item);
		}
		for (const item of localItems) {
			if (seen.has(item.id) || item.pendingKind === "delete") continue;
			seen.add(item.id);
			merged.push(item);
		}
		return merged;
	}, [
		offline,
		cachedItems,
		items,
		localItems
	]);
	(0, import_react.useEffect)(() => {
		if (!mek) {
			setUnsealed({});
			return;
		}
		const state = { cancelled: false };
		const run = async () => {
			const entries = await Promise.all(allItems.map(async (item) => {
				const fields = await unsealFields({
					...item,
					secretKey: item.encryptedSecret
				}, TOTP_FIELDS, mek);
				return [item.id, fields];
			}));
			if (!state.cancelled) setUnsealed(Object.fromEntries(entries));
		};
		run();
		return () => {
			state.cancelled = true;
		};
	}, [mek, allItems]);
	(0, import_react.useEffect)(() => {
		if (!mek) return;
		const timer = window.setInterval(() => setNow(Date.now()), 1e3);
		return () => window.clearInterval(timer);
	}, [mek]);
	const unlocked = Boolean(mek);
	const lock = () => {
		setMek(null);
		setUnsealed({});
	};
	const removeItem = async (id) => {
		const row = allItems.find((item) => item.id === id);
		if (row?.pendingKind === "create") {
			await deleteLocalTotpItem(id);
			await refreshLocal();
			return;
		}
		try {
			if (offline) throw new Error("offline");
			await deleteTotpSecret({ data: { id } });
			await router.invalidate();
		} catch {
			if (!row) return;
			await saveLocalTotpItem({
				...row,
				localOnly: true,
				pendingKind: "delete"
			});
			await refreshLocal();
		}
	};
	const chain = offline ? cachedKeychain : keychain;
	const refreshAfterSave = async () => {
		await refreshLocal();
		if (!offline) await router.invalidate();
	};
	const toggleShare = async (item) => {
		if (!mek) throw new Error("Unlock your vault first");
		if (item.localOnly) throw new Error("Sync this authenticator first");
		if (offline) throw new Error("Connect to change sharing");
		const next = !item.isPublic;
		await setTotpSecretPublic({ data: {
			id: item.id,
			isPublic: next
		} });
		let copied = false;
		if (next) {
			const dek = await unwrapDekBase64({ dek: item.dek }, mek);
			if (!dek) throw new Error("This authenticator has no unlock key yet");
			const url = `${window.location.origin}/totp/${item.id}#${encodeDekFragment(dek)}`;
			await navigator.clipboard.writeText(url);
			copied = true;
		}
		await refreshAfterSave();
		return copied;
	};
	const codes = (0, import_react.useMemo)(() => allItems.map((item) => ({
		item,
		fields: unsealed[item.id]
	})), [allItems, unsealed]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageHeader, {
			title: "TOTPs",
			description: unlocked ? "Codes are generated on this device. Lock when you are done." : "Codes are generated on this device, never on a server. Unlock to start.",
			action: unlocked ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: lock,
				className: "inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, { size: 15 }), "Lock"]
			}) : void 0
		}),
		active && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "mb-4 text-xs text-[var(--ob-text-subtle)]",
			children: "Authenticators are personal and not shared into workspaces."
		}),
		offline && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, {
				size: 15,
				className: "shrink-0 text-[var(--ob-text-subtle)]"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "You are offline. Codes still generate on this device from saved authenticators." })]
		}),
		offline && chain.length === 0 && allItems.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 22 }),
			title: "Authenticators not saved on this device",
			description: "Open your vault once while online so authenticators can unlock here next time."
		}) : !signedIn && !offline ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 22 }),
			title: "Sign in to see your authenticators",
			description: "TOTP entries belong to your account and are decrypted only on your devices.",
			action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, {})
		}) : allItems.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyState, {
			icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 22 }),
			title: "No authenticators yet",
			description: "TOTP entries you add in a Kylrix app will appear here with live codes."
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			!unlocked && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mb-4",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(VaultUnlock, {
					keychain: chain,
					onUnlock: setMek
				})
			}),
			mek && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NewTotp, {
				mek,
				offline,
				onSaved: () => void refreshAfterSave()
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "flex flex-col gap-2",
				children: codes.map(({ item, fields }) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TotpCard, {
					item,
					fields,
					now,
					onDelete: () => void removeItem(item.id),
					onToggleShare: () => toggleShare(item)
				}, item.id))
			})
		] })
	] });
}
export { TotpPage as component };
