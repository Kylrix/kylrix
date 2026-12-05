# Scheduler (scheduled tool/agent jobs)

## Shape
- Table `scheduled_jobs` (Turso): `id, user_id, tool_id, params, status, next_run_at (epoch ms), interval_seconds, attempts, max_attempts, lease_until, last_error, result, created_at, updated_at, completed_at`.
- Source of truth: `turso-schema.sql`; drizzle mirror `scheduledJobs` in `lib/db/schema.ts`.
- Core service: `lib/scheduler/service.ts`.
- Tick entrypoint: `POST /api/internal/runtime-functions` with `{ job: 'run_scheduled_jobs', payload: { batchSize } }`, guarded by `KYLRIX_INTERNAL_JOBS_SECRET` (timing-safe, min 32 chars).

## Execution model (at-least-once)
1. One atomic lease statement marks up to `batchSize` due rows `status='running'`, `attempts=attempts+1`, `lease_until=now+120s`, `RETURNING *`.
2. Jobs run sequentially with a time budget (default 40s, max 55s). Unprocessed leased rows are released back to `pending` before the function returns.
3. Success: one-shot → `succeeded`; repeating → `pending` with `attempts=0` and `next_run_at` advanced by `interval_seconds` (min 60s).
4. Failure: `pending` with exponential backoff (1m, 2m, 4m … capped 1h) until `max_attempts` (default 5, max 10), then `failed`.
5. Terminal rows older than 30 days are purged in batches during ticks.
- Crash/timeout safety comes from `lease_until`; an abandoned `running` row becomes leasable after 2 minutes.

## Built-in tools
- `agent.run` — `runAgentTask` (Workers AI → Google → OpenAI/OpenRouter → synthetic fallback). Params: `prompt` (required), `workspaceId`, `context`, `model`, `createIdeaOnComplete`, `createGoalOnComplete`.
- `notify.user` — unified product notification router: Telegram → official Kylrix inbox (`sys-<userId>`) → email. User-creatable flows use this instead of choosing a channel directly.
- `notify.email` — branded `buildEmailHtml` + `sendMailerooEmail` to the account's own address only.
- `notify.telegram` — HTML-escaped message to the user's own verified Telegram connection.

## Reminders
- **Goal deadlines auto-schedule.** `upsertGoalTurso` is the single write choke point (web autosave, `createGoalSecure`, API/CLI mirror), so it calls `syncGoalReminder` after merging the final row. Goals with a future `dueDate` get one `notify.user` job at `dueDate - 10m`; completed/trashed goals and removed deadlines cancel it. `syncGoalReminder` compares `metadata.reminderDueMs` + `reminderTitle` so routine autosaves never churn jobs.
- Auto reminders stamp `metadata.scheduled = true`, `reminderJobId`, `reminderDueMs`, `reminderTitle`, `reminderRunAt`, `reminderSource = 'auto'`. Manual bell reminders without a due date are never cleared by autosave; an explicit `metadata.scheduled = false` opts out. Overdue goals do not hot-loop (no new job until the deadline is edited).
- Goal/event toggles schedule one `notify.user` job per logical item via `lib/scheduler/reminders.ts`; re-enabling replaces the previous pending job (`reminderKey` = `goal:<id>` / `event:<id>`). `deleteGoalTurso` and the API delete path cancel by key.
- Reminder copy is explicit: title `Goal due soon` / `Event starting soon`, body includes the item title and a UTC deadline (`formatReminderDeadline`), and the CTA deep-links to `/goal/<id>` or `/events/<id>` with label `Open goal` / `Open event`. `notify.user` accepts `ctaText` (defaults to `Open Kylrix`) for Telegram, inbox, and email.
- **Never put localhost in notifications.** `notificationAppBaseUrl()` (`lib/notifications/urls.ts`) prefers `KYLRIX_NOTIFICATION_APP_URL`, then a non-loopback `BETTER_AUTH_URL`, then the public default; `NEXT_PUBLIC_APP_URL` is localhost in dev and must not drive email/Telegram links. Telegram also gets an inline URL button (`reply_markup`) when `ctaUrl` is present.
- Event reminders run 10 minutes before `startTime`; goal reminders use the due date. The job id is stored in the row's `metadata.reminderJobId`.
- Reminder times are clamped to at least 60 seconds in the future so a past due date does not hot-loop.
- Flow scheduling: `flow.run` jobs use the same scheduler; flows can also contain the `notify.user` action, so the scheduler and flow engine share one notification policy.
- Any other registered `lib/tools/registry.ts` tool id is executed with `{ userId, actorUserId }` (best effort: session-only server actions will fail in cron context; prefer tool ids backed by `ApiResources`).

## Surfaces
- Registry tools: `scheduler.job.create|list|cancel|reschedule` (UI/agent tool calls, require `context.userId`).
- MCP tools: `schedule_job`, `list_scheduled_jobs`, `cancel_scheduled_job`, `reschedule_scheduled_job` (require PAT/OAuth scope `tools:execute`).
- Job creation validates tool id, JSON params ≤ 16KB, runAt within [now−60s, now+1y], interval 60s–366d. Scheduler tools cannot schedule themselves.

## Cron drivers
- Preferred: Cloudflare Worker `workers/scheduler-cron/worker.mjs`, cron `* * * * *`, secrets `KYLRIX_APP_URL` + `KYLRIX_JOBS_SECRET`. Deploy: `node workers/scheduler-cron/deploy.mjs` with `CLOUDFLARE_API` (needs **Workers Scripts:Edit**), `CLOUDFLARE_ACCOUNT_ID`, `KYLRIX_INTERNAL_JOBS_SECRET`.
- Immediate fallback: `.github/workflows/scheduler-tick.yml` every 5 minutes (public repo = free). Uses repo variable `KYLRIX_APP_URL` + secret `KYLRIX_INTERNAL_JOBS_SECRET`.
- Both drivers may run simultaneously; the SQL lease makes double-ticks safe (no duplicate execution), only extra cheap queries.
- GitHub Actions cron minimum is 5 minutes; Cloudflare supports 1 minute.

## Gotchas (hard-won)
- Raw libsql rows are snake_case; drizzle rows are camelCase. `parseRow` is for raw SQL, `mapDrizzleRow` for drizzle — do not mix.
- Turso over HTTP intermittently closes idle keep-alive sockets (`UND_ERR_SOCKET`, "fetch failed"), including on write-back after a job already ran. All scheduler DB calls go through `withRetry`/`exec` (3 attempts); keep it that way or jobs will be marked failed after successful side effects (duplicate-ish retries).
- `CLOUDFLARE_API` may be an account-owned token (`cfat…`), not a user token. Account tokens return 401 on `/user/tokens/verify` and cannot use `/user/*`; that is expected, not invalid. Verify with `/accounts/{id}`, `/zones?name=…`, or `/accounts/{id}/workers/scripts` instead.
- The Worker schedules endpoint takes a **bare JSON array**, `[{ "cron": "* * * * *" }]`, not `{ schedules: [...] }`. The wrong shape returns 400 code 10026. `deploy.mjs` must send the array or the upload succeeds but cron is never set.
- As of 2026-12-05 the account token has Workers Scripts:Edit and `kylrix-scheduler` is deployed with `* * * * *` → `https://www.kylrix.space/api/internal/runtime-functions`. The GitHub Actions tick is now redundant (double ticks remain lease-safe), but keep it until a Cloudflare tick is observed.
- `NEXT_PUBLIC_APP_URL` is localhost in dev; the cron app URL comes from `KYLRIX_SCHEDULER_APP_URL` (defaults to `BETTER_AUTH_URL` → `https://www.kylrix.space`).
- Do not expose a public "tick" endpoint without the internal secret; the route is intentionally secret-gated and lives under `app/api/internal`.
- Free-plan budget: one lease query per tick when idle; GitHub 5-minute ticks on a public repo are free. Avoid Vercel Hobby cron for 1-minute schedules (once/day limit).
- **Localhost testing:** Cloudflare cron targets production, so to execute a locally-created job with local code, run `node scripts/test-scheduler-tick.mjs` against `http://localhost:3005` (reads `.env.local`, never prints the secret). Create a goal due ~2–15 minutes out, let the autosave land, then fire the tick. Overdue goals are intentionally skipped.
- **Shared DB race:** local dev and production point at the same Turso, and the Cloudflare worker ticks production every minute. A locally-created due job can be leased by stale production code before the local tick runs. `last_error = 'Tool "notify.user" not found in registry.'` means production predates the `notify.user` branch — deploy is required before prod cron can deliver these reminders.
- Local E2E verified 2026-12-05: a goal created through the local API with due `+11m` scheduled its reminder at `+1m`; the tick returned `leased 1 / executed 1 / failed 0`, proving the auto-reminder and local execution path together.
