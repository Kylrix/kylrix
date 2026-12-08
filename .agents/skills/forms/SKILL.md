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
