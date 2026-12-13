# Passkeys (Authentication + Vault Decryption)

## Two independent stores — never assume they are in sync

1. **Better Auth `passkey` table** (`lib/db/schema.ts`): credentialID, standard-base64 (padded) COSE `publicKey`, counter, deviceType, backedUp, transports (comma-joined), aaguid, userId. Used exclusively by `authClient.signIn.passkey()`.
2. **`keychain` rows with `type: 'passkey'`**: credentialId + publicKey + wrapped MEK + PRF metadata. Used by `lib/passkey.ts` for vault decryption.

Registration must write both:
- `verifyPasskeyRegistrationAction` mirrors login-capable credentials into `passkey` (server-side, authenticated actor; never trust a client userId).
- `AppwriteService.createKeychainEntry` stores flattened passkey metadata (`credentialId`, `publicKey`, `counter`, `transports`, `name`, `rpId`, `prf`, `authPasskey`) plus the legacy `params` JSON string.

`parsePasskeyMeta` in `lib/actions/auth-actions.ts` normalizes every historical metadata shape (flat, nested `params`, `account` fallback). Use it for anything that reads keychain passkeys.

## Session cookies must be signed

Better Auth reads `better-auth.session_token` (or `__Secure-better-auth.session_token`) via `getSignedCookie`: value must be `<token>.<44-char base64 HMAC-SHA256 token '.' sig>`. A raw token inserted into `session` is rejected and the user appears logged out.

The manual login action now calls `auth.$context.internalAdapter.createSession(userId)` and signs `${token}.${createHmac('sha256', ctx.secret).update(token).digest('base64')}`. Pass the value **unencoded** to Next's `cookies().set` — Next encodes once on write and Better Auth decodes once on read.

## One ceremony only

`getPasskeyLoginStrategyAction` decides the path before prompting:
- `native: true` (all eligible keychain passkeys are mirrored, or only Better Auth rows exist) → `authClient.signIn.passkey()`.
- otherwise → one manual WebAuthn ceremony from keychain `allowCredentials`; after verification the server mirrors the credential into `passkey` and sets a signed session.

Never try Better Auth first and then fall back — that produces two OS prompts ("none found", then the real picker).

## Invariants

- Passkey and password login are **sign-in only**. Never auto-create a `user` row from an assertion (the old `verifyPasskeyLoginAction` did — removed).
- Challenge tokens are HMAC-signed and single-use: the action burns them by inserting `pkchal_<hash>` into `verification` (`onConflictDoNothing().returning()`), so a replayed assertion cannot mint a second session.
- Decryption-only passkeys (`authPasskey: false`) stay out of `passkey` and out of login `allowCredentials`.
- Keychain salt/nonce is unused for passkeys; `nonce` may hold the params JSON.
