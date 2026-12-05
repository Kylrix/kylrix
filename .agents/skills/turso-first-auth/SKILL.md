# Turso-First Auth and Data Loading

## Purpose

Keep authenticated product flows fast and deterministic during the Appwrite-to-Better Auth/Turso migration.

## Required rules

- Resolve the Better Auth session before attempting any legacy JWT, registry, or Appwrite-compatible adapter.
- Server Actions must use `auth.api.getSession({ headers: await headers() })` as the primary actor source.
- Client loaders must use the Better Auth session ID and call direct Turso actions.
- Never make a dead legacy request a prerequisite for vault unlock, MasterPass detection, admin checks, token operations, referrals, or object lists.
- Treat an empty result as a valid empty Turso result only after the direct Turso query completes; do not silently replace it with a slow legacy fallback.
- Keep encrypted payloads opaque. Normalize only metadata required by the UI; never log secrets, salts, wrapped keys, or plaintext.

## Password sign-in after the Appwrite migration

- `getUserPasswordSyncStatusTurso` / `checkAndSyncAppwritePasswordToBetterAuth` are dead stubs (always "synced"); never route password login through them.
- Password sign-in is only offered when the account exists (`userExists === true`) and has a credential password or a vault key. New accounts must use email/Telegram OTP.
- Migrated accounts may have a stale Better Auth password hash. `provisionVaultPasswordAction` is the only allowed reconciliation path: it proves the submitted password decrypts the existing keychain row (`deriveMekFromMasterPassword`) before updating the credential hash. It never creates users and is rate-limited.
- Client flow: try Better Auth sign-in → on failure, call `provisionVaultPasswordAction` only when `hasMasterpass` → retry sign-in → `ensureMasterPassVaultConfigured`. If the vault still cannot unlock, sign out rather than leaving a half-authenticated session.

## Review checklist

When a screen is slow or reports missing data:

1. Trace the first authentication call and remove legacy-first ordering.
2. Verify the direct Turso table and ownership predicate.
3. Check for empty stubs (`return []`, `return false`) and Appwrite fallback calls.
4. Preserve workspace and encryption filtering after the direct query.
