import { staticPageHead } from '../lib/site-meta'
import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Ticket,
} from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { claimCoupon, inspectCoupon } from '../server/billing/coupons'
import type { CouponCheck } from '../server/billing/coupons'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/billing/coupon/$id')({
  head: ({ params }) => staticPageHead('coupon', `/billing/coupon/${params.id}`),
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    const coupon: CouponCheck | null = user
      ? await inspectCoupon({ data: { couponId: params.id } }).catch(() => null)
      : null
    return { user, coupon }
  },
  component: CouponPage,
})

function formatFriendlyError(raw: string): string {
  const message = raw.toLowerCase()
  if (message.includes('not found') || message.includes('no pass code')) {
    return 'This pass code could not be found. Check the link or try another code.'
  }
  if (
    message.includes('no longer valid') ||
    message.includes('expired') ||
    message.includes('depleted') ||
    message.includes('revoked')
  ) {
    return 'This pass has expired or is no longer active.'
  }
  if (message.includes('limit reached')) {
    return 'This pass has already reached its maximum redemptions.'
  }
  if (message.includes('reserved') || message.includes('another account')) {
    return 'This pass is reserved for a specific account.'
  }
  if (message.includes('authentication')) {
    return 'Please sign in to claim this pass.'
  }
  return 'This pass is currently unavailable. Verify the link or try another code.'
}

function CouponPage() {
  const { id } = Route.useParams()
  const { user, coupon } = Route.useLoaderData()
  const { open: openLogin } = useLoginDrawer()
  const navigate = useNavigate()

  const [attempt, setAttempt] = useState<string>(id)
  const [claiming, setClaiming] = useState(false)
  const [customError, setCustomError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) openLogin()
  }, [user, openLogin])

  const offer = coupon && coupon.ok ? coupon : null
  const initialState = !user
    ? 'signed-out'
    : coupon === null
      ? 'error'
      : coupon.ok
        ? coupon.alreadyClaimed
          ? 'claimed'
          : 'ready'
        : 'error'
  const state = customError ? 'error' : initialState
  const errorMessage = customError ?? (coupon && !coupon.ok ? formatFriendlyError(coupon.error) : '')

  const onClaim = async () => {
    if (!offer || claiming) return
    setClaiming(true)
    setCustomError(null)
    try {
      const result = await claimCoupon({ data: { couponId: offer.couponId } })
      if (!result.ok) {
        setCustomError(formatFriendlyError(result.error))
        return
      }
      if (result.requiresPayment) {
        await navigate({
          to: '/billing/checkout',
          search: {
            planId: result.planId,
            months: String(result.months),
            couponId: result.couponId,
          },
        })
        return
      }
      await navigate({ to: '/billing/success' })
    } catch {
      setCustomError('We could not reach the billing service. Please try again.')
    } finally {
      setClaiming(false)
    }
  }

  const tryAnother = () => {
    const next = attempt.trim()
    if (!next) return
    setCustomError(null)
    void navigate({ to: '/billing/coupon/$id', params: { id: next } })
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={28} />
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            <ArrowLeft size={13} />
            Settings
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center sm:p-8">
          {state === 'signed-out' && (
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-primary)]">
                <Ticket size={26} />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-text-subtle)]">
                  Kylrix access pass
                </p>
                <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  Sign in to claim
                </h1>
                <p className="mt-1 text-xs text-[var(--ob-text-muted)]">
                  Link pass <span className="font-mono text-[var(--ob-text)]">{id}</span> to your
                  account.
                </p>
              </div>
              <SignInButton
                label="Sign in to redeem"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
              />
            </div>
          )}

          {state === 'ready' && offer && (
            <div className="flex flex-col items-center gap-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-primary)]">
                <Sparkles size={26} />
              </div>
              <div>
                <p
                  className={`text-[10px] font-semibold uppercase tracking-[0.2em] ${
                    offer.isLifetime ? 'text-[var(--ob-warning,var(--ob-primary))]' : 'text-[var(--ob-success)]'
                  }`}
                >
                  {offer.isLifetime ? 'Lifetime access' : 'Valid pass'}
                </p>
                <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  {offer.isLifetime
                    ? 'Lifetime access pass'
                    : offer.discountPercent >= 100
                      ? 'Free access pass'
                      : `${offer.discountPercent}% off`}
                </h1>
                <p className="mt-1 text-xs text-[var(--ob-text-muted)]">
                  {offer.isLifetime
                    ? 'Claim permanent access with no renewals.'
                    : offer.discountPercent >= 100
                      ? `Claim ${offer.months} month${offer.months > 1 ? 's' : ''} of paid access for free.`
                      : `Apply ${offer.discountPercent}% off your ${offer.planId.replace('_MONTH', '').replace('_YEAR', '').toLowerCase()} plan.`}
                </p>
              </div>

              <div className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-left">
                <Row
                  label="Discount"
                  value={
                    offer.discountPercent >= 100 ? '100% free' : `${offer.discountPercent}% off`
                  }
                  accent
                />
                <Row
                  label="Duration"
                  value={offer.isLifetime ? 'Permanent' : `${offer.months} month${offer.months > 1 ? 's' : ''}`}
                />
                <Row label="Plan" value={offer.planId.replace(/_/g, ' ')} last />
              </div>

              <button
                type="button"
                onClick={() => void onClaim()}
                disabled={claiming}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {claiming ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                {claiming
                  ? 'Applying pass…'
                  : offer.discountPercent >= 100
                    ? 'Redeem pass'
                    : 'Apply to checkout'}
                {!claiming && <ArrowRight size={14} />}
              </button>
              <Link
                to="/settings"
                className="text-[11px] text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
              >
                Cancel and return to settings
              </Link>
            </div>
          )}

          {state === 'claimed' && (
            <div className="flex flex-col items-center gap-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 text-[var(--ob-success)]">
                <CheckCircle2 size={26} />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-success)]">
                  Pass active
                </p>
                <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  Already applied
                </h1>
                <p className="mt-1 text-xs text-[var(--ob-text-muted)]">
                  This pass is already linked to your account. Paid features are unlocked.
                </p>
              </div>
              <Link
                to="/billing/success"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-xs font-semibold text-[var(--ob-on-primary)] hover:opacity-90"
              >
                View subscription
                <ArrowRight size={14} />
              </Link>
            </div>
          )}

          {state === 'error' && (
            <div className="flex flex-col items-center gap-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-warning,var(--ob-border))] bg-[var(--ob-canvas)] text-[var(--ob-warning,var(--ob-text-muted))]">
                <AlertCircle size={26} />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-text-subtle)]">
                  Pass status
                </p>
                <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  Pass unavailable
                </h1>
                <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
                  {errorMessage || 'This pass is no longer active.'}
                </p>
              </div>

              <div className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-left">
                <label
                  htmlFor="coupon-code"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]"
                >
                  Try another pass code
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="coupon-code"
                    type="text"
                    value={attempt}
                    onChange={(event) => setAttempt(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') tryAnother()
                    }}
                    placeholder="Enter code"
                    className="h-9 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 font-mono text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
                  />
                  <button
                    type="button"
                    onClick={tryAnother}
                    disabled={!attempt.trim()}
                    className="inline-flex h-9 items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
                  >
                    Verify
                  </button>
                </div>
              </div>

              <Link
                to="/settings"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
              >
                Return to settings
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

function Row({
  label,
  value,
  accent = false,
  last = false,
}: {
  label: string
  value: string
  accent?: boolean
  last?: boolean
}) {
  return (
    <div
      className={`flex items-center justify-between py-1.5 ${
        last ? '' : 'border-b border-[var(--ob-border)]'
      }`}
    >
      <span className="text-xs text-[var(--ob-text-muted)]">{label}</span>
      <span
        className={`font-mono text-xs font-semibold ${
          accent ? 'text-[var(--ob-success)]' : 'text-[var(--ob-text-strong)]'
        }`}
      >
        {value}
      </span>
    </div>
  )
}
