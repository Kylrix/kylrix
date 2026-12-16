import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  Check,
  CreditCard,
  Gift,
  GitCommit,
  Loader2,
  Sparkles,
  Tag,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { BillingStatus } from '../../server/api-v1'
import type { MyCoupon } from '../../server/billing/coupons'
import { listMyCoupons } from '../../server/billing/coupons'
import { resolveGiftRecipient } from '../../server/billing'
import type { ContributorOverview } from '../../server/contributors'
import { getMyContributorOverview } from '../../server/contributors'
import { formatDateLabel } from '../../lib/format'
import { SignInButton } from '../auth/SignInButton'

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
  if (isContributor) return '100% Free Forever · Merged PR in past 30 days'
  switch (String(tier).toUpperCase()) {
    case 'TEAMS':
      return '$50/mo · flat, unlimited seats'
    case 'PRO':
      return '$10/mo'
    case 'ORG':
      return 'Custom pricing'
    case 'LIFETIME':
      return 'One-time payment'
    default:
      return 'Free forever'
  }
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
  description?: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <section className="rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
            <Icon size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">{description}</p>
            )}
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
  const navigate = useNavigate()
  const [contributor, setContributor] = useState<ContributorOverview | null>(null)
  const [contributorLoading, setContributorLoading] = useState(false)
  const [coupons, setCoupons] = useState<MyCoupon[]>([])
  const [couponsLoading, setCouponsLoading] = useState(false)
  const [giftQuery, setGiftQuery] = useState('')
  const [giftLoading, setGiftLoading] = useState(false)
  const [giftError, setGiftError] = useState<string | null>(null)

  const tier = String(billing?.tier ?? 'FREE').toUpperCase()
  const isFree = tier === 'FREE'
  const isContributor = tier === 'CONTRIBUTOR'
  const isTeams = tier === 'TEAMS' || tier === 'ORG'
  const isLifetime = tier === 'LIFETIME'

  useEffect(() => {
    if (tier !== 'CONTRIBUTOR') {
      setContributor(null)
      setContributorLoading(false)
      return
    }
    let cancelled = false
    setContributorLoading(true)
    getMyContributorOverview()
      .then((data) => {
        if (!cancelled) setContributor(data)
      })
      .catch(() => {
        if (!cancelled) setContributor(null)
      })
      .finally(() => {
        if (!cancelled) setContributorLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tier])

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
          description="Manage your subscription, review your current plan, and see recent transactions."
        >
          {signedIn ? (
            <p className="text-sm text-[var(--ob-text-muted)]">
              Billing is unavailable offline. Reconnect to check your plan.
            </p>
          ) : (
            <p className="text-sm text-[var(--ob-text-muted)]">
              <SignInButton className="font-medium text-[var(--ob-primary)] hover:underline" />{' '}
              to view your plan, coupons, and transactions.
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
    ? Math.max(0, Math.ceil((graceEndMs - Date.now()) / DAY_MS))
    : null

  const tierBadgeClass = isContributor
    ? 'border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-[var(--ob-success)]'
    : isTeams
      ? 'border-[var(--ob-warning)]/30 bg-[var(--ob-warning)]/10 text-[var(--ob-warning)]'
      : isLifetime
        ? 'border-[var(--ob-warning)]/30 bg-[var(--ob-warning)]/10 text-[var(--ob-warning)]'
        : tier === 'PRO'
          ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]'
          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)]'

  const label = tierLabel(tier)

  const submitGift = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = giftQuery.trim()
    if (!query || giftLoading) return
    setGiftLoading(true)
    setGiftError(null)
    try {
      const result = await resolveGiftRecipient({ data: { query } })
      if (!result.ok) {
        setGiftError(result.error)
        return
      }
      await navigate({
        to: '/billing/checkout',
        search: {
          planId: 'PRO_MONTH',
          months: '1',
          giftRecipientId: result.userId,
          giftRecipientName: result.name,
        },
      })
    } catch {
      setGiftError('Could not find that recipient. Please try again.')
    } finally {
      setGiftLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-12">
      <section className="rounded-[24px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
              <CreditCard size={18} />
            </span>
            <div>
              <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Your Plan
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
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
            <p className="text-[10px] font-black uppercase tracking-widest text-[var(--ob-text-subtle)]">
              Active plan
            </p>
            <p className="mt-0.5 text-2xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              {label.toUpperCase()} PLAN
            </p>
            <p
              className={`mt-1 font-mono text-[11px] font-bold ${
                isContributor ? 'text-[var(--ob-success)]' : 'text-[var(--ob-text-muted)]'
              }`}
            >
              {planPriceLine(tier, isContributor)}
            </p>
            {billing.expiresAt && !isLifetime && (
              <p className="mt-0.5 font-mono text-[10px] text-[var(--ob-text-subtle)]">
                Active until {formatDateLabel(billing.expiresAt)}
              </p>
            )}
          </div>
          {isFree ? (
            <Link
              to="/pricing"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-4 py-2.5 text-xs font-black text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              Upgrade
              <ArrowRight size={13} />
            </Link>
          ) : (
            <Link
              to="/pricing"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2.5 text-xs font-black text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
            >
              View plans
            </Link>
          )}
        </div>

        {isFree && (
          <div className="mt-4 flex flex-col gap-3 border-t-2 border-[var(--ob-border)] pt-4">
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--ob-text-muted)]">
                  Free Plan (Active)
                </span>
                <span className="font-mono text-xs font-bold text-[var(--ob-text-strong)]">$0</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--ob-text-muted)]">
                Universal sync across web, CLI, VS Code, and agents · private vault and one-time codes
                · unlimited workspaces and share links · unlimited agent keys · 30 requests/min and
                500 requests/day.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col rounded-2xl border-2 border-[var(--ob-primary)]/35 bg-[var(--ob-canvas)] p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--ob-tone-indigo-soft)]">
                  Pro
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-2xl font-black text-[var(--ob-text-strong)]">$10</span>
                  <span className="text-[10px] text-[var(--ob-text-subtle)]">/month</span>
                </div>
                <p className="mt-1 flex-1 text-[11px] leading-5 text-[var(--ob-text-muted)]">
                  20x API speed (600/min, 50k calls/day) · background flows · AI sidekick and agents ·
                  two-hour sudo window.
                </p>
                <Link
                  to="/billing/checkout"
                  search={{ planId: 'PRO_MONTH', months: '1', method: 'CRYPTO' }}
                  className="mt-4 inline-flex h-9 items-center justify-center rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] text-[11px] font-black text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
                >
                  Choose Pro
                </Link>
              </div>
              <div className="flex flex-col rounded-2xl border-2 border-[var(--ob-warning)]/35 bg-[var(--ob-canvas)] p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--ob-warning)]">
                  Teams
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-2xl font-black text-[var(--ob-text-strong)]">$50</span>
                  <span className="text-[10px] text-[var(--ob-text-subtle)]">/month · flat</span>
                </div>
                <p className="mt-1 flex-1 text-[11px] leading-5 text-[var(--ob-text-muted)]">
                  Unlimited seats and collaborators · 3,000/min (500k calls/day) · shared vaults ·
                  team audit logs · Security Manager and granular keys.
                </p>
                <Link
                  to="/billing/checkout"
                  search={{ planId: 'TEAMS_MONTH', months: '1', method: 'CRYPTO' }}
                  className="mt-4 inline-flex h-9 items-center justify-center rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] text-[11px] font-black text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
                >
                  Choose Teams
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {isContributor && (
        <section className="rounded-[24px] border-2 border-[var(--ob-success)]/25 bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-success)]/25 bg-[var(--ob-success)]/10 text-[var(--ob-success)]">
                <GitCommit size={18} />
              </span>
              <div>
                <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                  Recent commits
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                  Your activity on Kylrix/kylrix · run branch
                </p>
              </div>
            </div>
            {contributor?.githubUsername && (
              <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                @{contributor.githubUsername}
              </span>
            )}
          </div>

          {contributorLoading ? (
            <p className="mt-4 text-xs text-[var(--ob-text-muted)]">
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
                          className="mt-0.5 shrink-0 text-[var(--ob-success)]"
                        />
                        <span className="min-w-0 break-words">{commit.message}</span>
                      </p>
                      <p className="pl-[22px] font-mono text-[10px] text-[var(--ob-text-subtle)]">
                        Kylrix/kylrix · {formatDateLabel(commit.date)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]">
                      {commit.sha}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-xs leading-5 text-[var(--ob-text-muted)]">
              {contributor?.githubUsername
                ? 'No recent commits on the run branch yet.'
                : 'Connect GitHub under Connected Apps to show your commits on Kylrix/kylrix.'}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-3">
            <span className="text-[10px] text-[var(--ob-text-subtle)]">
              Contributor perks are re-checked every 30 days.
            </span>
            {contributorGraceDays !== null && (
              <span className="font-mono text-[10px] font-bold text-[var(--ob-success)]">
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
          <p className="text-xs text-[var(--ob-text-muted)]">Checking active coupons…</p>
        ) : coupons.length === 0 ? (
          <p className="text-xs text-[var(--ob-text-muted)]">
            No active coupons on this account.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {coupons.map((coupon) => (
              <Link
                key={coupon.couponId}
                to="/billing/coupon/$id"
                params={{ id: coupon.couponId }}
                className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[var(--ob-success)]/25 bg-[var(--ob-canvas)] p-3.5 transition-colors hover:border-[var(--ob-success)] hover:bg-[var(--ob-hover)]"
              >
                <div className="min-w-0">
                  <span className="block truncate font-mono text-xs font-bold uppercase tracking-wider text-[var(--ob-text-strong)]">
                    {coupon.title || coupon.couponId}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] font-black uppercase tracking-wider text-[var(--ob-success)]">
                    {coupon.isLifetime
                      ? '100% Off · Lifetime'
                      : `${coupon.discountPercent}% Off · ${coupon.months} Month${
                          coupon.months > 1 ? 's' : ''
                        }`}
                  </span>
                  {coupon.createdAt && (
                    <span className="mt-0.5 block text-[10px] text-[var(--ob-text-subtle)]">
                      Issued {formatDateLabel(coupon.createdAt)}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 px-2 py-0.5 text-[9px] font-black uppercase text-[var(--ob-success)]">
                    <Check size={9} />
                    Active
                  </span>
                  <span className="text-[10px] font-black text-[var(--ob-text-muted)]">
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
        <form onSubmit={(event) => void submitGift(event)} className="flex flex-col gap-3">
          <div>
            <label
              htmlFor="gift-recipient"
              className="mb-1.5 block text-[10px] font-black uppercase tracking-wider text-[var(--ob-text-subtle)]"
            >
              Recipient username or user ID
            </label>
            <input
              id="gift-recipient"
              type="text"
              value={giftQuery}
              onChange={(event) => setGiftQuery(event.target.value)}
              placeholder="e.g. janesmith or user ID"
              className="h-10 w-full rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 font-mono text-xs text-[var(--ob-text)] outline-none transition-colors placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
          </div>
          {giftError && (
            <p className="font-mono text-xs font-bold text-[var(--ob-danger)]">{giftError}</p>
          )}
          <button
            type="submit"
            disabled={giftLoading || !giftQuery.trim()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] text-xs font-black text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {giftLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Gift size={14} />
            )}
            {giftLoading ? 'Finding recipient…' : 'Gift Pro Access'}
            {!giftLoading && <ArrowRight size={13} />}
          </button>
        </form>
      </BillingSection>

      {billing.transactions.length > 0 && (
        <BillingSection
          icon={CreditCard}
          title="Transaction history"
          description="Your recent plan payments and redemptions."
        >
          <ul className="divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]">
            {billing.transactions.slice(0, 8).map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <span className="min-w-0 truncate text-[var(--ob-text-muted)]">
                  {tx.plan}
                  {tx.provider ? ` · ${tx.provider}` : ''}
                  {tx.createdAt ? ` · ${formatDateLabel(tx.createdAt)}` : ''}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span
                    className={
                      tx.status === 'completed'
                        ? 'text-[var(--ob-success)]'
                        : 'text-[var(--ob-text-subtle)]'
                    }
                  >
                    {tx.status}
                  </span>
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
