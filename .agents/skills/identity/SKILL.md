# Identity, Usernames & Profile Links

## Two username stores (do not conflate)

| Store | Table/field | Role |
|---|---|---|
| Account username | `user.username` (Better Auth username plugin, `UNIQUE`) | Login handle and the **authoritative** name the user chose. |
| Public profile username | `profiles.username` (`UNIQUE`, `NOT NULL`) | Display/lookup handle used by `/u/<username>`, comments, and sharing. |

`profiles` is canonical for *displaying* an identity; `user.username` is canonical for *what the account is called*. The profile must mirror the account handle.

## Hard rules

1. **Never fabricate variants of the user's own handle.** Prior setup code generated `name_v`, `name_key`, and later a 6-char ULID suffix whenever the user's *own* profile row made their handle look taken. That is how `nathfavour` became `nathfavour_v`. Do not reintroduce these patterns.
2. **Availability checks must exclude the caller and check both tables.** `isUsernameAvailableSecure` must:
   - resolve the actor (`getActor()`),
   - query `profiles.username` **and** `user.username`,
   - exclude rows owned by the actor (`ne(profiles.userId, actor.$id)` / `ne(user.id, actor.$id)`).
   Without self-exclusion, a transient profile-fetch miss makes the user's real handle read as "taken" and triggers a rename.
3. **Suffixes are last-resort collision resolution only.** `ensureProfileForUser` may append a ULID suffix when *another* user genuinely owns the base handle. Prefer `user.username || user.displayUsername`, then the email prefix, then `u<userId>`.
4. **Self-heal generated handles.** `SetupContext.triggerCheck` detects `_v`, `_key`, and 6-char suffix variants via `isGeneratedHandleVariant(handle, base)` and restores the account username once per session (`healAttemptedRef`). Keep this path; it repairs profiles corrupted by older builds.
5. **A newly created profile must carry a real handle.** If the profile row lacks a username (length < 3), call `silentPublishUsername()` — but only with candidates derived from account username / email prefix / display name.

## Profile links

- Canonical URL is `/u/<username>` (`app/u/[username]/page.tsx`, resolved by `UsersService.getProfile`).
- Use `` `/u/${encodeURIComponent(username)}` `` (see `app/(app)/app/(app)/notes/Comments.tsx`).
- **Never** build `/connect/u/<username>`. `/connect` is retired; `/connect/u/*` never had a route. The old `getEcosystemUrl('connect')` mapping has been removed from `constants/ecosystem.ts`.
- Remaining `/connect` references are intentional legacy compatibility:
  - `proxy.ts` redirects exact `/connect` / `/connect/` → `/app`.
  - `next.config.js` rewrites `/connect/post/:id*` → `/moment/:id*`.
  - Live subroutes: `app/(app)/connect/discord`, `connect/telegram`, `connect/hangouts/invite/[conversationId]`.
  - `pathname.startsWith('/connect')` guards that suppress chrome/auth redirects on those legacy paths.
- Notifications must not link to `/connect/chats`; the inbox lives under `/app` (default email CTA is `${appBaseUrl()}/app`).

## Session shape

`AuthContext` maps Better Auth users into the app user object and must forward `username` and `displayUsername`:

```ts
username: (bUser as any).username || null,
displayUsername: (bUser as any).displayUsername || null,
```

Without these, `SetupContext` and `UsersService` fall back to email/name and lose the user's chosen handle.

## Private profiles (dormant)

`profiles.is_public = 0` is provisioned for a future Pro "private profile" feature. While dormant, every profile renders the real username + `Identicon`. Comment identity uses `profiles.username` first, `user.username` second, and seeds `Identicon` with the username (guests: `guest:<token/id>`; private: `private:<userId>`). See `.agents/skills/comments/SKILL.md`.
