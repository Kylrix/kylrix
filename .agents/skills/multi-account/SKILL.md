# Multi-Account (Better Auth multi-session)

Kylrix supports several signed-in accounts per browser via Better Auth's `multiSession({ maximumSessions: 5 })` plugin (enabled server-side in `lib/auth/better-auth.ts` and client-side in `lib/auth/better-auth-client.ts`).

## Cookie mechanics

- Active session: `better-auth.session_token`.
- Every signed-in session also gets `better-auth.session_token_multi-<lowercased raw token>`. `multiSession.listDeviceSessions()` reads **only** those `_multi-` cookies and dedupes by `user.id` (one row per account, not per device).
- Better Auth's after-hook writes the `_multi-` cookie on every endpoint that creates a session. Any manual session creation must mirror it.
- `authClient.signOut()` revokes **all** multi-session tokens (Better Auth plugin behavior). Treat app "Sign Out" as global sign-out, not per-account.

## Manual session paths (must mirror the hook)

`verifyPasskeyLoginAction` (`lib/actions/auth-actions.ts`) creates the session with `ctx.internalAdapter.createSession` and hand-signs the active cookie. It must also write:

```
`${sessionCookie.name}_multi-${token.toLowerCase()}` = `${token}.${signature}`
```

using the same HMAC-SHA256/base64 signature and cookie attributes as the active cookie. Skipping this makes a passkey-added second account disappear from the switcher.

## UI surfaces

- `components/auth/AccountSwitcher.tsx` — source of truth. Switch calls `multiSession.setActive`, revoke calls `multiSession.revoke`, add uses `openUnified('login', { mode: 'add-account', isAddAccount: true })`.
- `components/profile/UnifiedProfileView.tsx` — collapsible "Accounts" section for own profile (this is what the profile circle opens).
- `app/(app)/settings/page.tsx` — "Accounts on this Device" card in Account Management.
- `components/layout/ConnectTopbar.tsx` — legacy Ctrl+U panel also renders the switcher.

## State reset rules

The app is user-scoped. Switching or adding an account must not keep the previous user's in-memory providers:

- `AuthContext.switchAccount` reloads the document after `setActive` so Workspace/Vault/Subscription/Profile providers re-hydrate.
- `LoginDrawer.navigateToAppAfterAuth` does a full `window.location.assign(target)` when `isAddAccountMode` (email/OTP/passkey in-app login). OAuth already performs a full-page redirect.
- Active workspace is stored in user prefs and validated against the new user's workspace list, so it falls back to the personal workspace after reload.

## `/login` guard

`app/login/LoginPageClient.tsx` renders the inline login panel only when `!isLoading && !user`; authenticated visitors are redirected to `/app` once. `LoginDrawer`'s session-verify effect also uses a one-shot `sessionRedirectRef` — without these, `close()`/`refreshUser` identity churn while authenticated causes an endless "checking session" spinner with no OAuth buttons.

## Remembered accounts

`AuthContext` upserts current and listed accounts into `localStorage.kylrix_known_accounts` (max 10). `purgeAllClientStorageOnLogout` deletes it, so remembered profiles do not survive a full sign-out.
