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

The app is user-scoped. Switching or adding an account must not keep the previous user's in-memory providers or cached data:

- `lib/services/account-sandbox.ts` owns the transition purge.
  - `kylrix_active_account_id` records the account whose caches are live.
  - `markAccountTransitionPending()` writes `kylrix_account_transition_from` before a sign-in that may replace the active account (OAuth redirect, email OTP verify, account switch).
  - `ensureAccountSandboxBoot()` runs before `AuthProvider` renders children. When the transition marker exists it synchronously removes every localStorage/sessionStorage key except device UI prefs (theme, language, dev mode, shortcuts) and `kylrix_known_accounts`, then purges RxDB in the background.
  - `AuthContext.refreshUser` compares the previous account id with the session user. On a mismatch it awaits `purgeAccountScopedState()`, stamps the new active id, clears the marker, and reloads the document. It never calls `setUser` first, so providers cannot merge the two accounts.
- `AuthContext.switchAccount` marks the transition before `multiSession.setActive`; the refresh path performs the purge/reload. Do not reintroduce the old `setTimeout(reload)` merge path.
- `LoginDrawer.navigateToAppAfterAuth` still does a full `window.location.assign(target)` when `isAddAccountMode` (email/OTP/passkey in-app login). OAuth already performs a full-page redirect.
- Logout keeps `kylrix_active_account_id` (so a later different-account login is detected) but deletes `kylrix_known_accounts` and the transition marker. `purgeAllClientStorageOnLogout` delegates to `purgeAccountScopedState`.
- Active workspace is stored in user prefs and validated against the new user's workspace list, so it falls back to the personal workspace after reload.

## Cache isolation invariants

- Never read or write the old global list keys `f_projects_list`, `kylrix_workspaces`, `kylrix_all_cached_workspaces`, or `f_events_list`. Workspace and event caches are keyed by user id (`f_projects_list_${uid}`, `kylrix_workspaces_${uid}`, `f_events_list_${uid}`).
- `WorkspaceContext` must never merge `prev` state into the list on a user change or on a refresh. Refreshes are guarded by the current user id so a slow response from the previous account is discarded.
- `EventsContext` resets its list on user change and guards async loads with the current user id.
- `persistWorkspacesOfflineStore` writes only `kylrix_workspaces_${uid}`.

## Workspace visibility (and the legacy-membership leak)

**Symptom that must never return:** after switching accounts, the switcher showed the previous account's workspaces labelled "Shared", and their objects spilled into the new account.

Root cause: `listWorkspacesTurso` unioned `workspace_members` and `project_objects` rows into the visible workspace list. `workspace_members` is a vestigial Appwrite-era table with **no writer** (real invites go to `collaborators`), so its rows merely co-linked accounts that had ever been signed in on the same device. Object join rows are a consequence of access, not evidence of it.

Rules:

- Workspace visibility = rows where `creator_id`/`owner_id` is in `resolveAllUserIds(uid)` **plus** `collaborators` rows (`resource_type='project'`) for the uid. Nothing else.
- `getWorkspaceTurso`, thread parent access, and form-submission access must grant shared access only through accepted `collaborators` rows (same pending/declined/revoked filtering as `verifyResourcePermissionSecure`). Never add a `workspace_members` fallback.
- `workspace_members` may still be used for non-authorization reads (chat fan-out recipient lists) and for legacy-row cleanup on workspace delete.
- "(shared)" means exactly two things: an explicit invite (`collaborators`) or a public/invite link the account opened (`visited_shared_workspaces_${uid}`, written only by `registerSharedWorkspace`). It must never mean "owned by another account on this device".
- `WorkspaceContext.refreshWorkspaces` treats a successful `listWorkspacesTurso` response as authoritative for foreign-owned rows: cached candidates not present in the server list and not owned/agentic are dropped. The rehydrate effect likewise restores only owned/agentic rows from cache; shares come from the server refresh or the visited-links cache.

## `/login` guard

`app/login/LoginPageClient.tsx` renders the inline login panel only when `!isLoading && !user`; authenticated visitors are redirected to `/app` once. `LoginDrawer`'s session-verify effect also uses a one-shot `sessionRedirectRef` — without these, `close()`/`refreshUser` identity churn while authenticated causes an endless "checking session" spinner with no OAuth buttons.

## Remembered accounts

`AuthContext` upserts current and listed accounts into `localStorage.kylrix_known_accounts` (max 10). `purgeAllClientStorageOnLogout` deletes it, so remembered profiles do not survive a full sign-out.
