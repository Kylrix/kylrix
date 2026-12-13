# Forms — Detail Drawer, Responses, Live Preview

## Non-negotiables (learned the hard way)

1. **Opening a form detail must not wait on any server action.** The list row from
   `listFormsTurso` is already a full `forms` row (including `schema` ← physical
   `schema_json`), so `FormDetail` renders from it directly. The old mount effect
   called `FormsService.getForm()` (a server action) on every open; when the action
   graph was cold/stale in dev the drawer sat on its spinner for minutes.
   `components/forms/FormDetail.tsx` now runs the read only when `initialForm` is
   absent; explicit `loadForm()` calls (after publish/settings save) still refresh.

2. **The Responses tab reads through `GET /api/forms/[id]/submissions`, not a
   server action.** Every server-action invocation in dev re-renders the current
   page RSC (`executeActionAndPrepareForRender`), so a heavy `/forms` tree + action
   compile turns a simple read into an endless spinner. The route is deliberately a
   plain authenticated GET (session → owner/creator or workspace member → bounded
   `form_submissions` read, `LIMIT 1000`). `FormsService.listSubmissions` calls it
   with `AbortSignal.timeout(45s)` and `SubmissionViewer` surfaces the error with a
   Retry button — never an unbounded spinner.

   The read is also **cache-first** (see §6): a cached copy renders immediately and
   the network call is skipped entirely while the local copy is under 60s old.

   This is a scoped exception to the "no new `app/api` product endpoints" guardrail:
   the action path is the broken surface; keep the route thin and never grow it into
   a REST surface (use Server Actions for writes).

3. **Submission state lives in one `status` column** on `form_submissions`
   (`unread` | `read` | `flagged`; default `submitted`). `read`/`flagged` are not
   columns. Toggling flag off resets to `unread`. Drafts are rows whose
   `metadata.isDraft` is true; the viewer filters them out.

4. **Live Preview renders the real renderer inline, not an iframe.**
   `FormDetail`'s Preview tab mounts
   `<PublicFormClient formId={form.$id} initialForm={form} preview />` inside a
   `h-[70vh]` scroll container. The `preview` prop must:
   - skip the form re-fetch / shared-substrate sync when `initialForm` is present,
   - skip the contributor GitHub verification, realtime subscription, and the
     global Enter-key listener,
   - use a `relative min-h-full` root and `absolute` progress bar (not
     `min-h-screen` / `fixed`),
   - **short-circuit `triggerSubmit` to `setSubmitted(true)`** — preview must never
     write a real response row.
   The iframe approach was tried first and rendered blank; do not reintroduce it.

5. **Schema parsing accepts string or array.** Rows from Turso carry `schema` as a
   JSON string; `FormDetail` handles both shapes, while `PublicFormClient` does
   `JSON.parse(form.schema)` and falls back to `[]` — never feed it a pre-parsed
   array without normalizing first or the form renders blank.

## Response payload shape

`payload` is a JSON string keyed by field id; array answers (checkbox) are arrays.
`submitterName` is derived server-side (`submitter_id` or `Anonymous`) and is not a
column. CSV/JSON export is client-side from the already-loaded rows.

## 6. Local-first responses cache (do not regress into DB-per-open)

`FormsService.getCachedSubmissions` / `cacheSubmissions` store the non-draft rows in
LocalEngine under `f_form_submissions_<uid>_<formId>` (user-scoped so accounts never
see each other's cache).

`SubmissionViewer` mounts cache-first:

1. Read LocalEngine and paint the rows immediately (`loading = false`).
2. If the local copy is newer than 60s, **return without touching the network** —
   tab switches and drawer re-opens must not hammer Turso.
3. Otherwise revalidate silently via the GET route; on success replace state and the
   cache. A silent failure keeps the cached rows on screen (offline-tolerant); only
   a cold, cache-less failure shows the error + Retry UI.
4. Read/flag toggles update state, `submissionsRef`, and the cache together.

Never gate the tab on a network read when a cache entry exists, and never write an
empty array over a good cache on a transient failure.

## 7. Access defaults & the single submission path

- **Public portals are guest-open by default.** A live form (public/published,
  not closed) accepts anonymous responses unless the owner explicitly turns it
  off. Guest state lives in `settings.allowAnonymousFill` because `forms` has no
  `is_guest` column on live Turso; `lib/forms/access.ts` is the only reader
  (`isFormLive`, `isFormGuestOpen`, `parseFormSettings`). Never re-derive
  `status === 'published'` inline.
- **Every surface writes through `submitFormResponse`** (`lib/services/form-responses.ts`):
  web renderer, public API/CLI/MCP feedback, and server actions. It enforces
  liveness, expiry, and the guest gate, derives identity server-side, and sends
  the owner email via `after()`. Adding a second insert path will drift.
- **The settings drawer and the share lock must persist the same guest value.**
  `FormSettingsDialog` writes `allowAnonymousFill`; `toggleResourcePublicGuestSecure`
  (`lib/actions/secure-ops/misc.ts`) merges it into the same settings JSON so a
  share-toggle cannot silently flip guest access back to default-open.
- **Feedback is a form, not a table.** `submitFeedback` maps reports onto the
  built-in feedback form (`constants/forms.ts`) so triage stays in
  Settings → General; REST `POST /api/v1/feedback`, MCP `submit_feedback`, and
  `kylrix feedback submit` are all public/anonymous-capable wrappers around it.
