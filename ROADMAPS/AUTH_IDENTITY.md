# Authentication, Identity & Authorization

> Scope: Better Auth sessions, email/password, OTP, social, MFA, passkeys, OAuth 2.1/OIDC provider, PATs/agent keys, admin/suspension.
> Status: `[x]` shipped · `[ ]` open. `P0` security/release blocking.

## 1. Session architecture

- [x] **Better Auth is canonical** — `lib/auth/better-auth.ts`; every server action/API path resolves the actor through `auth.api.getSession` (`lib/actions/secure-ops/shared.ts`).
- [x] **Signed session cookies** — manual passkey login now uses `internalAdapter.createSession` + HMAC-SHA256 signed cookie (`auth-actions.ts`), so Better Auth accepts the session. Fixed in `4b27f86`.
- [x] **Client-guarded app shell** — `app/(app)/layout.tsx` intentionally renders anonymous shells; pages gate content client-side while Server Actions/API enforce auth.
- [ ] **P1 — One authorization entry point for pages.** Client guarding is fine for offline-first UX, but any new server-rendered data path must call the shared actor resolver. Add a lint/test rule that forbids direct `auth.api.getSession` outside the resolver.
- [ ] **P2 — Session lifetimes.** Document and test session expiry/refresh (`maxAge` currently falls back to 7 days in the manual path). Ensure native Better Auth and manual paths agree.

## 2. Email/password

- [x] **Password sign-in/sign-up** — Better Auth defaults, with policy toggles in `lib/config/auth-methods.ts`; sign-in only for existing identities (no auto-provision from login).
- [x] **Email OTP** — custom better-auth OTP delivery over Telegram→email, 5-minute codes; commit `0b71e1f`.
- [ ] **P1 — Email ownership is never verified.** There is no `emailAndPassword`/`emailVerification` config and no verification email on signup. Decide: require verification before cloud sync/paid actions, or explicitly accept unverified emails and restrict sensitive features. Today an attacker can register someone else’s address.
- [ ] **P2 — Password reset UX** — confirm Better Auth reset flow is wired to branded mail and rate-limited; document token lifetime.

## 3. Social OAuth (sign-in with Google/GitHub)

- [x] **Providers** — Google/GitHub configured env-gated (`better-auth.ts`).
- [ ] **P1 — Provider discovery lies.** `getEnabledOAuthProvidersAction` returns both providers regardless of env config (`auth-actions.ts`), so the UI offers buttons that fail. Derive the list from actual config.
- [ ] **P2 — Account linking policy** — document whether same-email social/password accounts link automatically; verify link/unlink is Sudo-gated.

## 4. MFA / Two-factor

- [x] **Factors** — Better Auth `twoFactor` with TOTP, email OTP and backup codes (`lib/mfa.ts`); recovery copy in the vault (`lib/mfa-recovery-vault.ts`).
- [ ] **P0/P1 — Remove no-op MFA APIs.** `enableAccountMfa` is an empty function and `getCurrentLoginMethod()` always returns `'password'` (`lib/mfa.ts`). Either implement via `createTotpAuthenticator/verifyTotpAuthenticator` or delete the exported surface so callers cannot believe MFA was enabled when it was not.
- [ ] **P1 — Phone factor** is declared but unimplemented; remove from UI/type or implement.
- [ ] **P1 — Recovery-code lifecycle.** Add rotation, one-time consumption tracking and audit entries; today codes are stored/copied without usage records.
- [ ] **P2 — Step-up enforcement.** Sensitive actions (disable MFA, rotate keys, delete account) must require a fresh factor, not just a session.

## 5. Passkeys / WebAuthn

- [x] **Registration + login + PRF unlock** — full flows in `lib/actions/auth-actions.ts`, `components/overlays/PasskeySetup.tsx`, `lib/passkey.ts`.
- [x] **Single prompt** — `getPasskeyLoginStrategyAction` chooses native Better Auth or one manual ceremony before prompting; fixes the “none found, then picker” double prompt.
- [x] **Replay protection** — challenge tokens are HMAC-signed and single-use via a deterministic `verification` row (`pkchal_<sha256>`).
- [x] **Better Auth mirroring** — login-capable credentials are mirrored into the `passkey` table; keychain metadata is normalized by `parsePasskeyMeta`.
- [x] **Sign-in only** — passkey login no longer creates user rows.
- [ ] **P0/P1 — Pin RP ID and origin.** `resolveOrigin` trusts the request `Host` header and only falls back to config (`auth-actions.ts:32-55`). A spoofed Host can select a different RP ID/origin. Use `BETTER_AUTH_URL`/configured RP ID as the source of truth and reject mismatches; keep localhost only in development.
- [ ] **P1 — Update mirrored public key.** `mirrorPasskeyIntoBetterAuth` updates only `counter`, never `publicKey` (same in the login path). Re-registration with a new credential version leaves a stale key that breaks native sign-in. Upsert publicKey/transports/deviceType on every registration.
- [ ] **P1 — Remove the server-derivable unlock seed.** `verifyPasskeyLoginAction` returns `fallbackSeed = HMAC(secret, credentialId + userId)` and registration exposes the same helper (`auth-actions.ts:545-576`). That is a server-held key escrow for vault unlock. Prefer PRF-derived key only; if a fallback is unavoidable, derive it client-side from user-held material and disclose it.
- [ ] **P1 — Challenge secret naming/separation.** Challenge signing reuses `APPWRITE_API` before `BETTER_AUTH_SECRET` (`getAppwriteSecret`). Introduce a dedicated `PASSKEY_CHALLENGE_SECRET` (or HKDF label) so rotating auth secrets has one documented effect.
- [ ] **P2 — Decrypt-only passkeys** stay out of native login by design; document this in the UI so users know which passkey signs in vs unlocks.
- [ ] **P2 — Cross-device/backup passkey UX** and counter-regression telemetry.

## 6. OAuth 2.1 / OIDC provider

- [x] **Authorization code + PKCE required** — `@better-auth/oauth-provider`, consent screen at `/oauth/consent`.
- [x] **Opaque access tokens** stored hashed, lookup in `lib/oauth2/verify-access-token.ts`; **JWKS** at `/.well-known/jwks.json` (EdDSA default); **refresh tokens** (30-day); introspection/revocation endpoints exposed.
- [x] **Scopes** — OAuth scopes reuse developer scopes; enforced at `/api/v1`.
- [ ] **P1 — Client policy.** No per-client scope allow-list; the plugin’s default grant set includes `client_credentials`. Restrict allowed grants per app, require explicit consent for write scopes, and audit app secret rotation.
- [ ] **P1 — Document flows** (PKCE, refresh rotation, token lifetimes, scope→endpoint map) next to the OpenAPI spec (`DEVELOPER_PLATFORM.md`).
- [ ] **P2 — DCR decision** — dynamic client registration is disabled; either enable with abuse controls or state manual registration as policy.
- [ ] **P2 — Conformance tests** for `id_token` claims, nonce, audience, and key rotation.

## 7. PATs, agent keys & API actors

- [x] **PAT formats + hashed lookup** — `kyl_pat_/kyl_apat_/kyl_apk_/kyl_aet_` (`lib/services/pats.ts`, `lib/api/guard.ts`); agent keys and AET envelopes.
- [x] **Scopes** — ~38 scopes (`lib/api/scopes.ts`), workspace jailing for PATs, HTTPS/loopback requirement for agent headers.
- [ ] **P0/P1 — Stop silent wildcard elevation.** `'*' | 'all' | 'full'` expands to every scope (`scopes.ts:111-117`). Require an explicit admin-only path to mint wildcard tokens and show the consequence in the UI.
- [ ] **P1 — Scope check for session-kind actors.** `kind === 'session'` bypasses scope checks (`guard.ts:223-225`). That is defensible for first-party sessions, but make it explicit (separate trusted actor type) rather than a boolean shortcut, and never let agent/OAuth actors inherit it.
- [ ] **P1 — Token rotation.** Only create/updateScopes/revoke exist. Add rotate (overlap window), last-used metadata, and expiry defaults.
- [ ] **P1 — Revocation propagation.** Revocation is cached in-process for 60s (`pats.ts`); cross-instance/serverless replicas may accept a revoked token. Use a short shared cache/Turso check or publish invalidation.
- [ ] **P2 — Better Auth rate limiter** is unconfigured (defaults/in-memory). Configure it with shared storage; keep the existing API tiers.
- [ ] **P2 — Pairing (RFC 8628)** — implemented for CLI; add expiry/one-time tests and a user-visible device list with revoke.

## 8. Admin, suspension & abuse

- [x] **Admin gate** — `ADMINS` email allow-list (`lib/actions/admin/check-admin.ts`); admin tabs for coupons/teams.
- [ ] **P0 — Account suspension is a no-op.** `suspendAccountAndLogIpSecure` returns `true` without changing state (`lib/services/internal/subscription-entitlement.ts`). Implement: status column/flag, session revocation, PAT/agent-key revocation, API rejection, audit entry, and an admin action.
- [ ] **P1 — `getActor` never returns `isAdmin: true`** for session users (`shared.ts`), so admin UI drift is inevitable. Resolve admin status once in the actor and test it.
- [ ] **P1 — Abuse signals.** Pair suspension with rate-limit violations, billing fraud and repeated auth failures; write to the live audit store (below).

## 9. Audit & identity events

- [x] **Event model exists** — `lib/audit.ts` defines auth/vault/MasterPass/PAT events and redaction.
- [ ] **P0 — Audit writes are dead.** `AuditLogger.flush()` calls `AppwriteService.createSecurityLog`, which is now a no-op stub (`lib/data/index.ts:434`). Only `passkey.added` is wired. Write to `security_logs`/`activity_log` via Drizzle, batch, and fail loudly (or queue) instead of silently succeeding.
- [ ] **P1 — Cover the events that matter:** sign-in success/failure, OTP sent/verified, passkey add/remove/login, MFA enable/disable, PAT create/rotate/revoke, OAuth app/consent changes, vault unlock, Sudo grant, suspension.
- [ ] **P1 — Retention/export** policy for audit rows (privacy + incident response).

## 10. Sequencing

1. **P0:** fix audit persistence; implement suspension; pin passkey origin; remove the server-held fallback seed; stop silent wildcard PATs.
2. **P1:** email verification decision; real MFA enable API; mirrored publicKey updates; PAT rotation/revocation propagation; provider discovery from config.
3. **P2:** OAuth client scope policy, rate-limiter storage, pairing device list, step-up auth.
