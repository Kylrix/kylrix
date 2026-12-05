# Security & Vault

> Scope: encryption primitives, key hierarchy, zero-knowledge posture, Sudo Mode, vault workflows, secret hygiene, browser security, long-term key custody.
> Status: `[x]` shipped · `[ ]` open. `P0` security/release blocking.
> Related: `AUTH_IDENTITY.md` (identity), `DATA_SYNC_STORAGE.md` §3 (workspace authorization).

## 1. Cryptographic primitives

- [x] **Argon2id** — WASM/hash-wasm derivation, 64 MiB / 3 iterations / parallelism 4 (`lib/masterpass-crypto.ts`, `lib/api/vault-crypto.ts`), with a legacy PBKDF2 fallback for old payloads.
- [x] **AES-256-GCM** — MEK/DEK wrapping and authenticated payload encryption (`lib/api/vault-crypto.ts`).
- [x] **Passkey PRF unlock** — WebAuthn PRF-derived keys for vault unlock (`lib/passkey.ts`), plus `password | passkey | managed` keychain types (`lib/security/enclave.ts`).
- [x] **Deterministic vault workflows** — encrypted entities bypass AI/LLM processing (`lib/workflows/object-workflows.ts`).
- [x] **MasterPass setup/reset/change** — routed through Sudo UI intents, with biometric auto-trigger suppressed for destructive intents (`context/SudoContext.tsx`).
- [x] **Passkey auth repair** — signed Better Auth sessions, challenge burning, counter reconciliation (see `AUTH_IDENTITY.md` §5).
- [ ] **P2 — Crypto test vectors.** Add known-answer tests for Argon2id parameters, GCM envelope format and PRF derivation so refactors cannot silently change ciphertext formats.
- [ ] **P2 — Versioned envelopes.** Ensure every ciphertext carries an algorithm/version prefix and that downgrade attempts fail closed.

## 2. Zero-knowledge posture (product decision required)

- [x] **Client-side E2EE path exists** — MasterPass/passkey unlocks produce a client-held MEK; vault payloads are encrypted before sync.
- [ ] **P0 — The default is not zero-knowledge.** “Managed unlock” (`lib/security/seal-keys.ts`) is a sealed hierarchy: `KYLRIX_MEK (env root) → seal root → per-user SEK → generated managed password → Argon2id KEK → MEK`. `isConvenienceEnabled` returns **true when no preference row exists**, and `resolveManagedConvenienceMekForActor` unwraps the MEK server-side for first-party API/CLI calls (`lib/api/resources.ts`). With the env root, the server can decrypt vault data. Marketing/docs claiming pure zero-knowledge are inaccurate for this mode.
  - Decide and implement one of:
    1. **Default off + explicit opt-in** with a plain-language disclosure (“Kylrix can recover this vault for you”), and server-side routes only when the user opted in.
    2. **Default on but stop calling it zero-knowledge**; rename the promise to “encrypted at rest + recoverable convenience mode” everywhere (UI, docs, pricing).
  - In both cases: per-user HKDF domain separation, rotation runbook (rotate env root → re-seal only), and a user-visible “delete managed key” action.
- [ ] **P0 — Remove the passkey fallback seed escrow.** `fallbackSeed = HMAC(server secret, credentialId + userId)` is returned to the client on passkey login/registration (`auth-actions.ts`). It is derivable by the server and weakens the unlock guarantee. Use PRF output only; if legacy devices need a fallback, derive it from client-held material and disclose the trade-off.
- [ ] **P1 — Document the actual threat model.** State exactly what the server can and cannot read per mode (client unlock, managed convenience, agent workspace keys, shared workspace DEKs). Put it in `docs/security-and-vault.md` and the setup UI.
- [ ] **P1 — Workspace DEK handling.** `listSharedWorkspaceEntities` returns rows plus `dek`; verify DEKs are wrapped per-member and never returned to non-members (see the `P0` membership gap in `DATA_SYNC_STORAGE.md`).

## 3. Sudo Mode

- [x] **UI gate** — `SudoModal` centralizes unlock/setup/reset/change flows; biometric suppression on destructive intents.
- [ ] **P0 — Sudo is client-only.** `lib/sudo-mode.ts` is a module-scoped timestamp; no Server Action or API route calls `isSudoActive`. Any caller can invoke vault mutations, TOTP reveal/export or MasterPass change without a server-verified elevation.
  - Implement: server-issued, short-lived (5 min) sudo token bound to `sessionId + userId + factor`, HMAC-signed or stored hashed in Turso; require it on vault write/delete, TOTP seed reveal, export, key rotation, MFA disable, account deletion.
  - Rotate/revoke on password/passkey change and logout; record grants in the audit log.
- [ ] **P1 — Heartbeat/step-up.** Re-prompt for high-risk actions after idle or IP/UA change; never trust a client timestamp.
- [ ] **P2 — Hardware presence** (WebAuthn assertion or YubiKey) for the highest-risk operations.

## 4. Authorization & isolation (top risks)

- [ ] **P0 — Workspace membership enforcement.** `getSharedWorkspaceEntitiesSecure` and `listProjectObjectsByKindSecure` authenticate but do not verify `workspace_members` before reading by caller-supplied workspace ID; helpers in `lib/workspaces/workspace-payloads.ts` lack a membership predicate. This exposes object lists (and DEKs) to any signed-in user who knows an ID. Fix centrally in the helpers (actor + membership/public check) and add negative tests. Full detail in `DATA_SYNC_STORAGE.md` §3.
- [ ] **P1 — No row-level security.** Isolation is application-level `userId`/`workspaceId` filters; admin/system paths use `forceSystem`. Add a repository-level guard that requires an explicit actor scope for every query (no anonymous `.select()`), so a forgotten `where` cannot leak rows.
- [ ] **P1 — Actor admin flag.** `getActor` always returns `isAdmin:false` for session users (`secure-ops/shared.ts`), which is both a UX bug and a dangerous pattern if code later trusts it. Resolve once, centrally.
- [ ] **P1 — Mass-assignment review.** Server actions that spread client payloads into Drizzle inserts must whitelist columns (`workspaceId`, `userId`, `isWorkspace` should always be server-stamped). Add a helper and lint for raw spreads into `values()`.

## 5. Secret hygiene & sanitization

- [x] **Redaction basics** — `lib/logger.ts` and the email renderer redact key-looking values; AI errors are sanitized via `getAgenticUserMessage`; `lib/ai/sanitizer.ts` has unit tests.
- [x] **No plaintext secrets in logs** during the audited paths; `.env.local` is gitignored.
- [ ] **P1 — Outgoing secret sentinel.** `ROADMAP.md` Pillar 4 calls for scanning agent/tool outputs against active secret hashes before sending to remote inference. Not implemented.
- [ ] **P1 — Server action response review.** Passkey fallback seeds and decrypted values travel in action responses (see §2). Establish a rule: secrets leave the server only inside an explicitly typed “reveal” action that requires Sudo.
- [ ] **P2 — Clipboard/auto-lock.** Clear copied secrets after N seconds and lock the vault on idle/tab hidden (configurable).
- [ ] **P2 — Error surfaces.** Ensure DB errors returned to clients never include SQL, connection strings or row contents.

## 6. Browser & transport security

- [x] **Headers** — HSTS, `X-Content-Type-Options`, frame denial, Referrer-Policy, Permissions-Policy, `no-store` on private/API routes (`next.config.js`).
- [ ] **P1 — CSP still allows `'unsafe-inline'` and `'unsafe-eval'`.** For an app that markets client-side encryption, XSS defeats the model. Move to nonce/hash scripts; remove `unsafe-eval` first; isolate third-party widgets.
- [ ] **P1 — Trusted Types / DOM sinks.** Audit `dangerouslySetInnerHTML` and markdown rendering; sanitize with a strict allow-list before injection.
- [ ] **P2 — Subresource integrity** for any externally loaded script; prefer self-hosting.

## 7. Long-term key custody (vision items)

- [ ] **P2 — HSM / Secure Enclave / TPM2** for holding root entropy without exposing keys to RAM (`ROADMAP.md` Pillar 4). Start with WebAuthn hmac-secret/PRF and YubiKey; platform enclaves after.
- [ ] **P2 — Post-quantum migration plan.** Current primitives are classical (X25519 for chat, Ed25519/EdDSA for tokens, RSA for some webhook verification). Define a hybrid KEM/signature migration and a crypto-agility envelope version.
- [ ] **P2 — Webhook verification keys** should be configurable, not compiled-in; verify timestamp/replay protection.
- [ ] **P3 — Decentralized identity (DID)** and self-sovereign passkey accounts (`ROADMAP.md` Pillar 5) — exploratory only.

## 8. Recovery & destructive actions

- [x] **MasterPass reset** flows through Sudo; vault reset exists.
- [ ] **P1 — Recovery disclosure.** If managed convenience is on, account recovery can restore vault access; if off, losing MasterPass/passkey means permanent loss. Say this before setup, not after.
- [ ] **P1 — Export before delete.** Account deletion should offer a verified export and require Sudo + typed confirmation; purge keys, seals, PATs, sessions and storage objects.
- [ ] **P2 — Backup codes** for MFA and a printed recovery kit for passkeys.

## 9. Testing & operations

- [ ] **P1 — Negative security tests:** non-member workspace reads, Sudo bypass attempts, replayed passkey challenges, PAT wildcard use, revoked-token reuse, cross-user object IDs.
- [ ] **P1 — Audit persistence tests** once `security_logs` writes are restored (`AUTH_IDENTITY.md` §9).
- [ ] **P2 — Dependency and secret scanning in CI** (`OPERATIONS_QUALITY.md`).
- [ ] **P2 — Incident runbook:** key rotation, seal-root rotation, token revocation, user notification.

## 10. Sequencing

1. **P0:** workspace membership checks; Sudo server enforcement; audit writes; managed-unlock decision + disclosure; remove fallback seed; passkey origin pinning.
2. **P1:** CSP tightening; row-scope guard in the repository; secret reveal actions; threat-model docs; negative tests.
3. **P2:** HSM/PRF hardware, PQ plan, clipboard/auto-lock, webhook key config.
