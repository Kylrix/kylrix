import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Activity,
  ArrowRight,
  Check,
  CreditCard,
  Gift,
  GitCommit,
  Sparkles,
  Tag,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { BillingStatus } from '../../server/api-v1'
import type { MyCoupon } from '../../server/billing/coupons'
import { listMyCoupons } from '../../server/billing/coupons'
import type { ContributorOverview } from '../../server/contributors'
import { getMyContributorOverview } from '../../server/contributors'
import { useCachedRows } from '../../lib/local-first/hooks'
import {
  profileOwnContributorCacheKey,
  writeCachedOwnContributor,
} from '../../lib/local-first/profile-cache'
import { formatDateLabel } from '../../lib/format'
import { SignInButton } from '../auth/SignInButton'
import { GiftProSidebar } from './GiftProSidebar'

const DAY_MS = 86_400_000

function tierLabel(tier: string): string {
  switch (String(tier).toUpperCase()) {
    case 'CONTRIBUTOR':
      return 'Contributor'
    case 'PRO':
      return 'Pro'
    case 'TEAMS':
      return 'Teams'
    case 'ORG':
      return 'Organization'
    case 'LIFETIME':
      return 'Lifetime'
    default:
      return 'Free'
  }
}

function planPriceLine(tier: string, isContributor: boolean): string {
  if (isContributor) return 'Free Pro While Active · Merged PR in past 30 days'
  switch (String(tier).toUpperCase()) {
    case 'TEAMS':
      return '$60/mo · 5 seats total incl. owner · +$10/mo per extra seat'
    case 'PRO':
      return '$12/mo'
    case 'ORG':
      return 'Custom pricing'
    case 'LIFETIME':
      return 'One-time payment'
    default:
      return 'Free forever'
  }
}

function readBillingUsage(billing: BillingStatus): BillingStatus['usage'] | null {
  const raw = (billing as Partial<BillingStatus>).usage
  if (
    !raw ||
    typeof raw.callsToday !== 'number' ||
    typeof raw.perDay !== 'number' ||
    typeof raw.perMinute !== 'number'
  ) {
    return null
  }
  return raw
}

function BillingSection({
  icon: Icon,
  title,
  description,
  children,
  action,
}: {
  icon: LucideIcon
  title: string
  description: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-white">
            <Icon size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              {title}
            </h2>
            <p className="mt-1 text-xs leading-5 text-white">{description}</p>
          </div>
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

export function BillingPanel({
  billing,
  signedIn,
}: {
  billing: BillingStatus | null
  signedIn: boolean
}) {
  const contributorCacheKey = billing?.userId
    ? profileOwnContributorCacheKey(billing.userId)
    : 'profile:contributor:own:anonymous'
  const cachedContributorRows = useCachedRows<ContributorOverview>(contributorCacheKey)
  const cachedContributor = cachedContributorRows.at(0) ?? null
  const [contributorLoading, setContributorLoading] = useState(false)
  const [coupons, setCoupons] = useState<MyCoupon[]>([])
  const [couponsLoading, setCouponsLoading] = useState(false)
  const [giftOpen, setGiftOpen] = useState(false)

  const tier = String(billing?.tier ?? 'FREE').toUpperCase()
  const isFree = tier === 'FREE'
  const isContributor = tier === 'CONTRIBUTOR'
  const isTeams = tier === 'TEAMS' || tier === 'ORG'
  const isLifetime = tier === 'LIFETIME'

  useEffect(() => {
    if (tier !== 'CONTRIBUTOR' || !billing?.userId) {
      setContributorLoading(false)
      return
    }
    let cancelled = false
    setContributorLoading(true)
    getMyContributorOverview()
      .then(async (data) => {
        if (!data) return
        await writeCachedOwnContributor(billing.userId, data)
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setContributorLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tier, billing?.userId])

  const contributor = cachedContributor

  useEffect(() => {
    if (!billing?.userId) {
      setCoupons([])
      setCouponsLoading(false)
      return
    }
    let cancelled = false
    setCouponsLoading(true)
    listMyCoupons()
      .then((rows) => {
        if (!cancelled) setCoupons(rows)
      })
      .catch(() => {
        if (!cancelled) setCoupons([])
      })
      .finally(() => {
        if (!cancelled) setCouponsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [billing?.userId])

  if (!billing) {
    return (
      <div className="flex flex-col gap-5 pb-12">
        <BillingSection
          icon={CreditCard}
          title="Billing & Plans"
          description="Manage your subscription and review your current plan."
        >
          {signedIn ? (
            <p className="text-sm text-white">
              Billing is unavailable offline. Reconnect to check your plan.
            </p>
          ) : (
            <p className="text-sm text-white">
              <SignInButton className="font-medium text-white hover:underline" />{' '}
              to view your plan and coupons.
            </p>
          )}
        </BillingSection>
      </div>
    )
  }

  const graceEndMs = contributor?.graceEndsAt
    ? new Date(contributor.graceEndsAt).getTime()
    : Number.NaN
  const contributorGraceDays = Number.isFinite(graceEndMs)
    ? Math.min(30, Math.max(0, Math.ceil((graceEndMs - Date.now()) / DAY_MS)))
    : null

  const tierBadgeClass = isContributor
    ? 'border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-white'
    : isTeams
      ? 'border-[var(--ob-warning)]/30 bg-[var(--ob-warning)]/10 text-white'
      : isLifetime
        ? 'border-[var(--ob-warning)]/30 bg-[var(--ob-warning)]/10 text-white'
        : tier === 'PRO'
          ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-white'
          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white'

  const label = tierLabel(tier)
  const usage = readBillingUsage(billing)
  const usagePct =
    usage && usage.perDay > 0
      ? Math.min(100, Math.round((usage.callsToday / usage.perDay) * 100))
      : 0
  const usageBarPct =
    usage && usage.callsToday > 0 ? Math.max(usagePct, 2) : usagePct
  const usagePctLabel =
    usage && usage.callsToday > 0 && usagePct === 0 ? '<1%' : `${usagePct}%`

  return (
    <div className="flex flex-col gap-5 pb-12">
      <section className="rounded-[24px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-white">
              <CreditCard size={18} />
            </span>
            <div>
              <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Your Plan
              </h2>
              <p className="mt-0.5 text-xs text-white">
                Active subscription privileges
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${tierBadgeClass}`}
          >
            <Sparkles size={10} />
            {label}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t-2 border-[var(--ob-border)] pt-4">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-white">
              Active plan
            </p>
            <p className="mt-0.5 text-2xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              {label.toUpperCase()} PLAN
            </p>
            <p className="mt-1 font-mono text-[11px] font-bold text-white">
              {planPriceLine(tier, isContributor)}
            </p>
            {billing.expiresAt && !isLifetime && (
              <p className="mt-0.5 font-mono text-[10px] text-white">
                Active until {formatDateLabel(billing.expiresAt)}
              </p>
            )}
          </div>
          {isFree ? (
            <Link
              to="/pricing"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-4 py-2.5 text-xs font-black text-[var(--ob-on-primary)] transition-colors hover:border-[var(--ob-primary-dark)] hover:bg-[var(--ob-primary-dark)]"
            >
              Upgrade
              <ArrowRight size={13} />
            </Link>
          ) : (
            <Link
              to="/pricing"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2.5 text-xs font-black text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)]"
            >
              View plans
            </Link>
          )}
        </div>

        {isFree && (
          <div className="mt-4 flex flex-col gap-3 border-t-2 border-[var(--ob-border)] pt-4">
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-white">
                  Free Plan (Active)
                </span>
                <span className="font-mono text-xs font-bold text-[var(--ob-text-strong)]">$0</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-white">
                Universal sync across web, CLI, VS Code, and agents · full private vault, one-time
                codes, and persistent memory · up to 3 workspaces, 2 people per workspace (owner + 1
                member), unlimited share links, and 1 active agent key · 30 requests/min and 500
                requests/day.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col rounded-2xl border-2 border-[var(--ob-primary)]/35 bg-[var(--ob-canvas)] p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-white">
                  Pro
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-2xl font-black text-[var(--ob-text-strong)]">$12</span>
                  <span className="text-[10px] text-white">/month · $126/yr</span>
                </div>
                <p className="mt-1 flex-1 text-[11px] leading-5 text-white">
                  600/min (50k calls/day) · unlimited workspaces, agent keys, and share links ·
                  background and scheduled flows · managed AI agents · scoped keys · up to 3
                  people per workspace (owner + 2 members) · two-hour sudo window. Yearly charges
                  10.5 months for 12.
                </p>
                <Link
                  to="/billing/checkout"
                  search={{ planId: 'PRO_MONTH', months: '1', method: 'CRYPTO' }}
                  className="mt-4 inline-flex h-9 items-center justify-center rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] text-[11px] font-black text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)]"
                >
                  Choose Pro
                </Link>
              </div>
              <div className="flex flex-col rounded-2xl border-2 border-[var(--ob-warning)]/35 bg-[var(--ob-canvas)] p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-white">
                  Teams
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-2xl font-black text-[var(--ob-text-strong)]">$60</span>
                  <span className="text-[10px] text-white">/month base · 5 seats total</span>
                </div>
                <p className="mt-1 flex-1 text-[11px] leading-5 text-white">
                  5 seats total including the owner (owner + 4 members), +$10/mo per extra seat ·
                  3,000/min (500k calls/day) · shared vaults and workspaces · roles · team audit
                  logs · Security Manager · scoped keys. Yearly $630 base + $105/extra seat (10.5
                  months for 12).
                </p>
                <Link
                  to="/billing/checkout"
                  search={{ planId: 'TEAMS_MONTH', months: '1', method: 'CRYPTO' }}
                  className="mt-4 inline-flex h-9 items-center justify-center rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] text-[11px] font-black text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)]"
                >
                  Choose Teams
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {usage && (
        <BillingSection
          icon={Activity}
          title="API & Tool Usage"
          description="API, MCP, and agent calls counted against your daily quota (resets 00:00 UTC)."
        >
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-white">
                  Calls today
                </p>
                <p className="mt-1 font-mono text-lg font-black text-[var(--ob-text-strong)]">
                  {usage.callsToday.toLocaleString()}{' '}
                  <span className="text-xs font-bold text-white">
                    / {usage.perDay.toLocaleString()}
                  </span>
                </p>
              </div>
              <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 font-mono text-[10px] font-bold text-white">
                {usagePctLabel} used
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Daily API and tool usage"
              aria-valuemin={0}
              aria-valuemax={usage.perDay}
              aria-valuenow={Math.min(usage.callsToday, usage.perDay)}
              className="mt-3 h-2 overflow-hidden rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)]"
            >
              <div
                className="h-full rounded-full bg-[var(--ob-primary)]"
                style={{ width: `${usageBarPct}%` }}
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-white">
              <span>{usage.perMinute.toLocaleString()} calls/min limit</span>
              <span className="font-mono">
                {Math.max(0, usage.perDay - usage.callsToday).toLocaleString()} remaining today
              </span>
            </div>
          </div>
        </BillingSection>
      )}

      {isContributor && (
        <section className="rounded-[24px] border-2 border-[var(--ob-success)]/25 bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-success)]/25 bg-[var(--ob-success)]/10 text-white">
                <GitCommit size={18} />
              </span>
              <div>
                <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                  Recent commits
                </h2>
                <p className="mt-0.5 text-xs text-white">
                  Your activity on Kylrix/kylrix · run branch
                </p>
              </div>
            </div>
            {contributor?.githubUsername && (
              <span className="font-mono text-[10px] text-white">
                @{contributor.githubUsername}
              </span>
            )}
          </div>

          {contributorLoading && !contributor ? (
            <p className="mt-4 text-xs text-white">
              Loading your latest commits…
            </p>
          ) : contributor?.recentCommits.length ? (
            <ul className="mt-4 flex flex-col gap-2">
              {contributor.recentCommits.map((commit) => (
                <li key={`${commit.sha}-${commit.date}`}>
                  <a
                    href={commit.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 transition-colors hover:border-[var(--ob-success)]/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="flex items-start gap-2 text-xs font-bold leading-snug text-[var(--ob-text-strong)]">
                        <GitCommit
                          size={14}
                          className="mt-0.5 shrink-0 text-white"
                        />
                        <span className="min-w-0 break-words">{commit.message}</span>
                      </p>
                      <p className="pl-[22px] font-mono text-[10px] text-white">
                        Kylrix/kylrix · {formatDateLabel(commit.date)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] text-white">
                      {commit.sha}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-xs leading-5 text-white">
              {contributor?.githubUsername
                ? 'No recent commits on the run branch yet.'
                : 'Connect GitHub under Connected Apps to show your commits on Kylrix/kylrix.'}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-3">
            <span className="text-[10px] text-white">
              Contributor perks are re-checked every 30 days.
            </span>
            {contributorGraceDays !== null && (
              <span className="font-mono text-[10px] font-bold text-white">
                {contributorGraceDays > 0
                  ? `Refreshes in ${contributorGraceDays}d`
                  : 'Refresh due soon'}
              </span>
            )}
          </div>
        </section>
      )}

      <BillingSection
        icon={Tag}
        title="Your Coupons"
        description="Active promotional codes — click to claim."
      >
        {couponsLoading ? (
          <p className="text-xs text-white">Checking active coupons…</p>
        ) : coupons.length === 0 ? (
          <p className="text-xs text-white">
            No active coupons on this account.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {coupons.map((coupon) => (
              <Link
                key={coupon.couponId}
                to="/billing/coupon/$id"
                params={{ id: coupon.couponId }}
                className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[var(--ob-success)]/25 bg-[var(--ob-canvas)] p-3.5 transition-colors hover:border-[var(--ob-success)]"
              >
                <div className="min-w-0">
                  <span className="block truncate font-mono text-xs font-bold uppercase tracking-wider text-[var(--ob-text-strong)]">
                    {coupon.title || coupon.couponId}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] font-black uppercase tracking-wider text-white">
                    {coupon.isLifetime
                      ? '100% Off · Lifetime'
                      : `${coupon.discountPercent}% Off · ${coupon.months} Month${
                          coupon.months > 1 ? 's' : ''
                        }`}
                  </span>
                  {coupon.createdAt && (
                    <span className="mt-0.5 block text-[10px] text-white">
                      Issued {formatDateLabel(coupon.createdAt)}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 px-2 py-0.5 text-[9px] font-black uppercase text-white">
                    <Check size={9} />
                    Active
                  </span>
                  <span className="text-[10px] font-black text-white">
                    Claim →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </BillingSection>

      <BillingSection
        icon={Gift}
        title="Gift Pro Access"
        description="Put Pro features on another account for a month."
      >
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--ob-text-strong)]">
              Share a month of Pro with someone
            </p>
            <p className="mt-0.5 text-[11px] leading-5 text-white">
              Find their account by username or user ID, then finish at checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGiftOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-4 py-2 text-xs font-black text-[var(--ob-on-primary)] transition-colors hover:border-[var(--ob-primary-dark)] hover:bg-[var(--ob-primary-dark)]"
          >
            <Gift size={14} />
            Gift Pro Access
          </button>
        </div>
        <GiftProSidebar open={giftOpen} onClose={() => setGiftOpen(false)} />
      </BillingSection>

      {billing.transactions.length > 0 && (
        <BillingSection
          icon={CreditCard}
          title="Transaction history"
          description="Your recent plan payments."
        >
          <ul className="divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]">
            {billing.transactions.slice(0, 8).map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <span className="min-w-0 truncate text-white">
                  {tx.plan}
                  {tx.provider ? ` · ${tx.provider}` : ''}
                  {tx.createdAt ? ` · ${formatDateLabel(tx.createdAt)}` : ''}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-white">{tx.status}</span>
                  <span className="font-mono font-semibold text-[var(--ob-text-strong)]">
                    {tx.amountUsd}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </BillingSection>
      )}
    </div>
  )
}
