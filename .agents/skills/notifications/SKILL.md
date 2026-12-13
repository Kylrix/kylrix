# Notifications (Email + Telegram)

## Unified Product Router (`notify.user`)
- Product features and user-creatable flows never choose an email channel directly. They call the `notify.user` flow action / scheduler tool, which delegates to `notifyUser` in `lib/services/internal/notify-user.ts`.
- Channel order is **Telegram → official Kylrix inbox → email last resort**. Only system-critical mail (OTP/MFA) bypasses the router and sends transactionally.
- Official inbox is the deterministic conversation `sys-<userId>` (`type: 'system'`, `name: 'Kylrix'`), with messages sent as `senderId: 'kylrix'`. No schema additions are needed; it uses `conversations`, `conversation_members`, and `messages`.
- Every successful channel also writes a `notifications` row with `originatorId: 'kylrix'`, `targets: [userId]`, and `metadata.deliveryChannel`. Channel order can be constrained internally with `channels: ['email']` for diagnostics, but user flows must not expose that.
- `notifyUser` email uses the unorganic pipeline with event type `system_notification` (priority 110 / critical) and `metadata.deliveryChannel: 'email'` to suppress the dispatcher's Telegram-first shortcut.

## Delivery Pipeline
1. `sendKylrixEmailNotification` → `dispatchEmailSecure` → `dispatchEmail`.
2. `dispatchEmail` calls `Registry.getMessaging().dispatchUnorganicEmail(...)`.
3. `Registry.getMessaging()` returns `MailerooMessagingAdapter` when `MAILEROO_API_KEY` is set, otherwise `StubMessagingAdapter` (silent no-op — this masked a dead pipeline for months).
4. `dispatchUnorganicEmails` (`lib/unorganic-email-api.ts`) resolves recipients from the `user` table, then:
   - **Telegram first** via `dispatchTelegramNotification` (requires a row in `telegram_connections` keyed by the user id).
   - **Email fallback** via `sendMailerooEmail` (`lib/email/maileroo.ts`).
5. Every attempt writes a row to `chat / unorganic_emails` (`status: sent|failed`, metadata JSON). There is **no background worker**; emails are sent inline, so a "queued" row would never drain. Never leave a code path that only queues.

## Maileroo Contract (Email API v2)
- `POST https://smtp.maileroo.com/api/v2/emails` (`MAILEROO_API_URL` override supported).
- Auth: `X-Api-Key: <sending key>` (docs also allow `Authorization: Bearer`).
- Body: `{ from: {address, display_name?}, to: [{address}], subject, html, plain }`.
- Success `200`: `{ success: true, message, data: { reference_id } }` — read the id from `data.reference_id`.
- `503` includes `Retry-After` seconds — retry once after that delay.
- `401` = invalid key for the Email API.

## Key Type Trap (caused the outage)
- **Account API keys** work at `https://api.maileroo.com/v1` with `Bearer` and manage the account. They are **NOT** Email API sending keys and get a 401 on `smtp.maileroo.com`.
- **Sending keys are per-domain.** Manage them with the Account key:
  - `GET  https://api.maileroo.com/v1/domains/:domain_id/sending-keys` (`domains.sending_keys.read`)
  - `POST https://api.maileroo.com/v1/domains/:domain_id/sending-keys` body `{ "name": "..." }` (`domains.sending_keys.write`) → `201 { data: { id, name, sending_key } }`
- Env convention: `MAILEROO_API_KEY` = domain sending key (send path), `MAILEROO_ACCOUNT_API_KEY` = account key (management/diagnostics only).
- Verified sending domain: `kylrix.space` (domain id `73876`); `EMAIL_FROM=noreply@kylrix.space`. `from` must be on a verified domain.

## Debugging
- Test without a dev server: `pnpm dlx tsx --env-file=.env --env-file=.env.local <script>.mts <userId>`.
- Direct probe: call `sendMailerooEmail` and `dispatchUnorganicEmails` separately to isolate credential vs. pipeline bugs.
- `dispatchUnorganicEmails` returns `{ sent, failed, results: [...] }`. Never read `result.recipients`; that key does not exist and made `notifyUser` throw "Email dispatch failed" *after* Maileroo had already sent the email.
- Transient symptoms seen in this stack: libsql/drizzle `Failed query: select ... from "user"` (one-off, retry passes) and undici `fetch failed` to Maileroo/Telegram. Both senders retry a network failure once (15s timeout each). If `notifyUser` reports `fetch failed`, retry before assuming credentials are wrong.
- Turso schema drift: production `messages` was missing `channel_id` even though `turso-schema.sql` defines it, so every message insert (including the system inbox) failed with `no such column: "channel_id"`. Fixed 2026-12-05 with `ALTER TABLE messages ADD COLUMN channel_id TEXT` + `idx_messages_conv_channel`. If message inserts regress, compare `PRAGMA table_info(messages)` against `turso-schema.sql` first.
- Never print secret values from `.env*`; report keys as present/absent and lengths only.
- **Production OTP can silently succeed while delivery fails**: on 2026-12-10 the OTP endpoint returned `200 {"success":true}` while Vercel's `MAILEROO_API_KEY` was rejected by Maileroo with `401 invalid API key`. The emailOTP callback's return value is currently ignored, so the UI claimed a code was sent. Replaced the production key with the working domain sending key. When a user reports no email code, check production runtime logs for `[Auth] OTP email delivery failed` and Maileroo logs before changing auth logic.

## Product Terminology in Notifications (frontend rebrand)
Backend ids stay legacy (`note_collaborator_added`, `task_assigned`, `project_invited`, `password_shared`, `message_streak`); only the copy shown to users changes:
- Notes → **Ideas** ("Idea collaboration"; source pill "Ideas").
- Tasks → **Goals** ("Goal assignment" + "assigned you to the goal …").
- Projects → **Workspaces** ("Workspace invitation").
- Vault/password/TOTP → **Secrets and auth codes** ("Secret share"; source pill "Secrets").
- Messages/chat → **Inbox** ("Inbox reminder").
- Calls were removed from the product; `call_started` is deleted — never reintroduce call notifications.
- Kylrix ledger/wallet remains: keep `token_transfer_received`.

## Encrypted Inbox Previews
- `metadata.encrypted === true` means we hold no keys. `dispatchUnorganicEmails` replaces the body with an "encrypted activity" message, and `buildEmailHtml` skips `chatMessages` bubbles, showing an "Encrypted" notice instead.
- Telegram gets the same masked body — never send ciphertext or decrypted previews.
- Unencrypted inbox notifications may include preview content (env-secret redaction still applies).

## Telegram status reads must stay read-only
- `checkTelegramConnection` is polled from settings and the pairing drawer. It must be **one Turso read** on `telegram_connections` (single source of truth). Never re-add the Appwrite/systemTables fallback and never kick `syncServerTelegramListener()` from a status check — doing so fired a `getUpdates` Telegram API call on every poll and caused minute-long loads. The listener starts only from `initializeTelegramConnection`.
- Telegram notification prefs live in `user_settings.preferences[telegram_notification_prefs]` via `getUserPreferences`/`mergeUserPreferences` (`lib/data`). `users.get().prefs` is always `{}` — never read prefs from it.
- Client screens hydrate the last known `{ isVerified }` from `lib/local-first/snapshot.ts` (localStorage snapshot with TTL) and revalidate in the background; offline keeps the snapshot.

## Login / 2FA OTP delivery
- The login drawer must expose **Email code** and **Telegram code** as separate, explicit actions (Mail and Send icons). Never present Telegram as a sub-option of "email OTP" or rely on a channel toggle that silently defaults to Telegram.
- OTP delivery channel is chosen by the caller with the request header `x-kylrix-otp-channel: telegram|email` (`lib/auth/better-auth.ts` reads it from the Better Auth endpoint context). Missing header means `auto`: Telegram when the account has a verified `telegram_connections` row, email otherwise.
- OTP emails must be sent directly with `sendOtpEmail` → `sendMailerooEmail`, never through `dispatchUnorganicEmails`. The notification template embeds a branded CTA built from `NEXT_PUBLIC_APP_URL`; in local dev that becomes `http://localhost:3005`, which Gmail spam-filters. OTP mail is a minimal link-free transactional message so it lands in the inbox. This applies to registered and unregistered addresses alike.
- OTP mail uses the standard `EMAIL_FROM` (`noreply@kylrix.space`) like the rest of the product. Maileroo's `Delivered` log event only means Gmail accepted the message; it can still be in spam. Verify with `POST https://api.maileroo.com/v1/logs/search` (Account key, `filters.recipient`) and tell users to mark the sender not-spam.
- Telegram OTPs go through `dispatchTelegramNotification(userId, ...)`, which is already account-scoped. Never query all verified Telegram rows — that bug broadcast every 2FA code to every connected account.
- Never log OTPs, and never persist an OTP in notification queue metadata. OTP mail bypasses the notification queue entirely.
- `readOtpChannel` must check `ctx.getHeader`, then `ctx.headers`, then `ctx.request.headers`; any of these may be the only populated one depending on the Better Auth dispatch path.
- `checkEmailAuthStatusAction` returns `telegramAvailable`, `hasMasterpass`, and `hasPassword` so the drawer can choose the right method. Keep them booleans only (no chat id, username, or hash).
- The login drawer treats this as an enumeration oracle: it must never render a password field before the check resolves, stale responses must be discarded (effect `active` guard + flags reset on every email change), and the action is IP-throttled (60/min, best-effort per instance). Self-host OAuth discovery fails closed (empty provider list) instead of advertising unconfigured Google/GitHub.

