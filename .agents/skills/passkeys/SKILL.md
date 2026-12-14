# Passkeys (TanStack Start: Authentication + Vault Decryption)

Scope: `tanstack/apps/web/src`. The root Next.js app is frozen; these rules describe the live TanStack implementation.

## Two stores — keep them mirrored, never assume sync

1. **Better Auth `passkey` table** (`src/server/db/schema.ts`): `credentialID`, padded standard-base64 COSE `publicKey`, `counter`, `deviceType`, `backedUp`, comma-joined `transports`, `aaguid`, `userId`. Used by native Better Auth login (`authClient.signIn.passkey`) and listed as BA-only rows when no keychain row exists.
2. **`keychain` rows with `type: 'passkey'`**: `encryptedPayload` = AES-GCM wrapped MEK base64 (12-byte IV || ciphertext), `metadata` JSON + nested `params` JSON (params also mirrored in `nonce`) with `credentialId`, `publicKey`, `counter`, `transports`, `name`, `rpId`, `prf`, `authPasskey`, plus `deviceType`, `backedUp`, `aaguid`, `created`. Used to unlock/decrypt the vault.

Canonical client-safe parser: `src/lib/passkey-webauthn-options.ts` (`parsePasskeyMeta`, `resolvePasskeyRpId`, `passkeyMatchesHostname`, `transportsForPasskeyEntry`, `passkeyUseLabels`, `passkeyDeviceKind`). Always use it for keychain passkey metadata; supports legacy flattened metadata, nested `params`, and `account` fallback.

`src/server/vault.ts` `getVaultKeychain` enriches passkey rows from `parsePasskeyMeta` and returns them with `type: 'passkey'` so the vault session can perform passkey unlock.

## Registration (create)

Client ceremony: `src/lib/passkey-client.ts` `performPasskeyRegistration({userId, name, useForLogin, mek, fetchFallbackSeed})`:

- 32-byte base64url challenge; `rp.id = resolvePasskeyRpId(window.location.hostname)`; `user.id = standard padded base64` of UTF-8 userId; ES256/RS256; `authenticatorAttachment: 'platform'`, `residentKey: 'required'`, `userVerification: 'preferred'`, `timeout: 60000`, `attestation: 'none'`.
- `extensions.prf = {}` only when `useForLogin` is true.
- Wrap seed order (compatible with frozen Next):
  1. PRF `results.first` when `useForLogin && prf.enabled && result exists` (stored `prf = true`).
  2. Server fallback seed from `getPasskeyRegisterFallbackSeed` = `HMAC-SHA256(secret, credentialId + userId)` base64.
  3. Local digest `SHA-256(credentialId + userId)`.
- Secret precedence must stay `process.env.APPWRITE_API || process.env.BETTER_AUTH_SECRET` (then dev fallback only) in `src/server/passkeys.ts` `passkeySecret()` so existing legacy wrapped keys remain decryptable.
- Wraps the raw 32-byte MEK with AES-GCM (`wrapMekWithPasskeySeed` in `src/lib/vault-crypto.ts`) and returns base64 `12-byte IV || ciphertext`.

Server: `registerPasskey` (`src/server/passkeys.ts`):

- Auth required. Verifies attestation with `verifyRegistrationResponse` using `expectedOrigin`/`expectedRPID` from `resolveOrigin`. Extracts `credential.id/publicKey/counter`, device/backup/aaguid/transports.
- Rejects duplicate `credentialId` globally across **all** keychain passkey rows and Better Auth rows owned by another account ("This passkey is already registered."). Never trust a client-supplied userId.
- Inserts keychain row with full metadata + params. If `useForLogin` is true, mirrors into BA (`mirrorPasskeyIntoBetterAuth`, full metadata); on mirror failure deletes the just-inserted keychain row. If `useForLogin` is false, stays keychain-only (deletes any stale own BA row for that credential).

Settings UI gate: adding a passkey requires an unlocked MEK (managed convenience or Sudo unlock) because the MEK is wrapped into the credential. After registration, refresh keychain cache/list.

## Unlock / decryption

`VaultSession.tsx` `unlockWithPasskey(signal?)`:

1. Resolve signed-in userId via `getCurrentSession()`, falling back to cached `vault:session-user` when offline.
2. `refreshKeychain()` → `getVaultKeychain` (server, fallback cache `vault:keychain`; cache is always rewritten, including empty).
3. `src/lib/passkey-client.ts` `unlockMekWithPasskey({userId, entries, signal, fetchFallbackSeed})`:
   - Filters keychain rows to passkeys with `wrappedKey` + `credentialId`; builds `allowCredentials` with transports; adds PRF eval salt `kylrix-unified-salt-v1` when any entry has `authPasskey || prf`.
   - Races WebAuthn ceremony with `AbortSignal` so switching to password cancels cleanly.
   - Seed candidates in order: PRF result (if entry `prf`) → cached fallback seed (`passkey:seeds:${userId}`) → local digest → server fallback seed with 4s timeout. Cache server fallback seed only after successful unwrap.
   - Returns `{ok:true, mek, credentialId}` or `{ok:false, reason:'cancelled'|'no-passkeys'|'failed'}`.
4. Applies MEK and syncs managed convenience.

`SudoVaultPanel.tsx`:

- Checks passkey availability from keychain rows with `type === 'passkey'`, `credentialId`, and `passkeyMatchesHostname(rpId, window.location.hostname)` + WebAuthn support. Decryption-only passkeys (`authPasskey: false`) still work here; `authPasskey` only gates login.
- Preference `usePasskeysByDefault` persists in offline cache `vault:passkey-preference` (default true). When true and not `change-masterpass`, auto-starts passkey unlock; otherwise shows unlock/passkey buttons.
- Passkey prompt cancel → fallback mode (`unlock` if password exists, else `passkey`); errors show in panel. `change-masterpass` continues to change mode after passkey/password unlock.
- Footer switches between password/passkey; abort controller cancels pending ceremony on close or method switch.

## Login (authentication)

Preflight strategy (never try two ceremonies): `getPasskeyLoginStrategy` scans keychain login state (OR across rows per credentialId) and BA rows to return `{native, eligibleCount, unmirroredCount}`. `native` only when every eligible login credential is mirrored in BA and none are disabled. AuthForm (`src/components/auth/AuthForm.tsx`):

- `native`: `authClient.signIn.passkey({ autoFill: false, returnWebAuthnResponse: true })`; success when `data.session || data.user`; cancellation silent; then `router.invalidate()`.
- Manual fallback when eligible count > 0:
  1. `getPasskeyLoginOptions({hostname, hostHeader})` → `generateAuthenticationOptions` (discoverable, `allowCredentials=[]` unless email supplied) + signed single-use `challengeToken` (HMAC, TTL 5m).
  2. Browser native WebAuthn via `performNativePasskeyAuthentication` (`src/lib/webauthn-utils.ts`) returning clean assertion JSON.
  3. `verifyPasskeyLogin({authResp, challengeToken, hostname, hostHeader})`: find keychain row by credential (or BA-only row), reject disabled keychain credentials, enforce publicKey, use max(keychain counter, BA counter), verify token signature/expiry, burn challenge by inserting `pkchal_<sha256(token)>` into `verification` with `onConflictDoNothing().returning()`, verify assertion via `verifyAuthenticationResponse`. On success update counter (both stores), mirror into BA if keychain row, create BA session via `auth.$context.internalAdapter.createSession(ownerId)`, set signed session cookie + `${cookieName}_multi-${token.toLowerCase()}` cookie (standard padded base64 HMAC signature; raw signed value to TanStack `setCookie` which encodes once), return `wrappedKey`/`fallbackSeed` for keychain rows.
- Sign-in is **only** authentication for an existing user linked to the credential; never create users from assertions.
- Native BA path counter/disable enforcement: `src/server/auth.ts` passkey plugin config sets `rpID`, explicit `origin` array (kylrix.space apex/www, localhost, app origin), and `authentication.afterVerification` hook that looks up matching keychain row by `credentialID` (fallback `clientData.id`), denies if `authPasskey === false`, and updates keychain counter preserving metadata/params shape. Hook throw aborts BA login.

## Editing / listing / deleting

Server fns in `src/server/passkeys.ts`:

- `listPasskeys` merges own keychain rows + own BA rows by credentialId. BA-only rows show `hasVaultKey:false, authPasskey:true`; keychain rows enrich missing transports/name/counter/device from BA. Sorted newest first.
- `updatePasskey({credentialId, name?, authPasskey?})` requires auth, at least one field, and ownership:
  - Rename updates keychain metadata/params (and local row snapshot so a combined authPasskey patch preserves rename) + BA name; rolls back keychain on BA failure. BA-only rows update BA name.
  - Enabling sign-in requires keychain publicKey, mirrors to BA with max counters and full metadata, rolls back keychain on mirror failure. Disabling deletes BA rows and rolls back keychain on failure; BA-only disabling deletes BA row.
- `deletePasskey({credentialId?, keychainId?})` deletes all matching own keychain rows and own BA rows by credentialId; idempotent. UI additionally requires Sudo unlock when removing a vault-key passkey, clears cached seed (`removeCachedPasskeySeed`), refreshes keychain/list.

## Gotchas / invariants

- Never store raw MEK/DEK in caches; only wrapped MEK and post-success passkey fallback seed (`passkey:seeds:${userId}`).
- `parsePasskeyMeta` treats missing `authPasskey` as true; explicit false disables login only.
- Counter for verification must be `max(keychain counter, BA counter)` — native BA login may have advanced the BA counter.
- Challenge tokens are signed with `passkeySecret()` and burned before WebAuthn verification; replay fails.
- `getPasskeyLoginStrategy` native preflight must not be replaced by try-native-then-fallback (double OS prompts).
- Settings passkey keys/UI state are local to `AccountSecurity` in `src/routes/_app.settings.tsx`; never import server DB modules into client code (use `passkey-webauthn-options.ts` for shared helpers).
