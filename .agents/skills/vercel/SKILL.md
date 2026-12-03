---
name: vercel
description: Safe Vercel CLI workflows, production and preview deployment guidelines, and environment variable management.
---

# Vercel Deployment Workflows

## 0. Which Repo/Project Is Actually Live (CRITICAL)
- Production is the Vercel project `kylrix` on the **personal** `nathfavour` account, fed by `nathfavour/kylrix`. The org repo `Kylrix/kylrix` is **not** connected to Vercel (free plan rejects org repos); the fork-sync is the deployment bridge.
- Pushing to `origin` (`Kylrix/kylrix`) never deploys. A deploy happens only when the fork `nathfavour/kylrix` is synced — and fork sync is allowed only after `pnpm lint` + build verification pass, to avoid wasting build minutes.
- Local link lives in `.vercel/project.json` (projectId `prj_jj7p5K7kf9Nd3R36XwM5r5uaeoTb`, orgId `team_byLdcZyn9GWpAboHFhCTRN67`). Do not create a second Vercel project for the org repo.

## 1. Safe Deployment & CLI Ops
- Inspect deployments, preview builds, and runtime logs safely via Vercel CLI.
- Never modify Vercel project environment variables directly unless explicitly instructed.
- Never run `vercel deploy` / `vercel --prod` manually; production rolls out from the fork sync only.

## 2. Environment Variables (non-interactive)
- List names only: `vercel env ls production` (values are encrypted; secrets stay "Hidden").
- Upsert from local env without printing the value:
  `printf '%s' "$VALUE" | vercel env add NAME production --force`
- `master` is the Production Branch, so preview adds targeting it fail (`--git-branch master` → "Cannot set Production Branch ... for a Preview Environment Variable"). Add production vars only.
- `KYLRIX_INTERNAL_JOBS_SECRET` (64 chars, same as `.env.local`) is set in production — the internal jobs route returns 503 without it.
