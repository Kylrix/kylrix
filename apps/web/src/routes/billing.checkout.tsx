import { staticPageHead } from '../lib/site-meta'
import { useRef, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft, Bitcoin, Check, CreditCard, Loader2, ShieldCheck } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { getBillingOptions, startCheckout } from '../server/billing/checkout'
import { inspectCoupon } from '../server/billing/coupons'
import type { CouponCheck } from '../server/billing/coupons'
import { getCurrentSession } from '../server/session'
import {
  calculatePlanTotalUsd,
  extraTeamSeats,
  formatUsdPrice,
  normalizeTeamSeats,
  TEAM_EXTRA_SEAT_PRICE_USD,
  TEAM_INCLUDED_SEATS,
  teamMonthlyPriceUsd,
  yearlyPlanPriceUsd,
} from '../server/billing/pricing-math'

type PaymentMethodId = 'CRYPTO' | 'CARD'

export const Route = createFileRoute('/billing/checkout')({
  head: () => staticPageHead('checkout'),
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    planId?: string
    months?: string
    method?: string
    giftRecipientId?: string
    giftRecipientName?: string
    giftMessage?: string
    couponId?: string
    seats?: string
  } => ({
    planId: typeof search.planId === 'string' ? search.planId : undefined,
    months: typeof search.months === 'string' ? search.months : undefined,
    method:
      typeof search.method === 'string'
        ? search.method
        : typeof search.paymentMethod === 'string'
          ? search.paymentMethod
          : undefined,
    giftRecipientId: typeof search.giftRecipientId === 'string' ? search.giftRecipientId : undefined,
    giftRecipientName:
      typeof search.giftRecipientName === 'string' ? search.giftRecipientName : undefined,
    giftMessage: typeof search.giftMessage === 'string' ? search.giftMessage : undefined,
    couponId: typeof search.couponId === 'string' ? search.couponId : undefined,
    seats: typeof search.seats === 'string' ? search.seats : undefined,
  }),
  loaderDeps: ({ search }) => ({ couponId: search.couponId }),
  loader: async ({ deps }) => {
    const [user, options] = await Promise.all([getCurrentSession(), getBillingOptions()])
    const coupon: CouponCheck | null =
      deps.couponId && user
        ? await inspectCoupon({ data: { couponId: deps.couponId } }).catch(() => null)
        : null
    return { user, options, coupon }
  },
  component: BillingCheckoutPage,
})

function ledgerFromPlanId(planId: string | undefined): string {
  return (planId ?? 'PRO')
    .toUpperCase()
    .replace(/_MONTH$/, '')
    .replace(/_YEAR$/, '')
}

function BillingCheckoutPage() {
  const { user, options, coupon } = Route.useLoaderData()
  const search = Route.useSearch()
  const { open: openLogin } = useLoginDrawer()

  const appliedCoupon = coupon && coupon.ok ? coupon : null
  const couponError = coupon && !coupon.ok ? coupon.error : null

  const requestedMethod = search.method === 'CARD' ? 'CARD' : search.method === 'CRYPTO' ? 'CRYPTO' : null
  const availableMethods = options.methods.map((method) => method.id)
  const initialMethod: PaymentMethodId | null =
    requestedMethod && availableMethods.includes(requestedMethod)
      ? requestedMethod
      : availableMethods[0] ?? null

  const couponMonths = appliedCoupon ? Math.min(appliedCoupon.months, 36) : null
  const planIdIsYearly = (search.planId ?? '').toUpperCase().includes('_YEAR')
  const requestedMonths =
    couponMonths ??
    (planIdIsYearly ? 12 : Number.parseInt(search.months ?? '', 10))
  const [months, setMonths] = useState<number>(
    couponMonths ?? (requestedMonths >= 12 ? 12 : 1),
  )
  const requestedSeats = Number.parseInt(search.seats ?? '', 10)
  const [seats, setSeats] = useState<number>(normalizeTeamSeats(requestedSeats))
  const [method, setMethod] = useState<PaymentMethodId | null>(initialMethod)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const startingRef = useRef(false)

  const ledgerKey = appliedCoupon
    ? appliedCoupon.planId.replace(/_MONTH$/, '').replace(/_YEAR$/, '')
    : ledgerFromPlanId(search.planId)
  const plan =
    options.plans.find((entry) => entry.ledgerKey === ledgerKey && entry.priceUsd > 0) ??
    options.plans.find((entry) => entry.priceUsd > 0)

  if (!options.enabled || !plan) {
    return (
      <BillingShell>
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
          <h1 className="text-lg font-semibold text-[var(--ob-text-strong)]">
            Checkout isn&apos;t available here
          </h1>
          <p className="mt-2 text-sm text-white">
            This deployment doesn&apos;t sell plans. Everything in the free tier still works.
          </p>
          <Link
            to="/pricing"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)]"
          >
            Back to pricing
          </Link>
        </div>
      </BillingShell>
    )
  }

  if (!user) {
    return (
      <BillingShell>
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 text-white">
            <ShieldCheck size={24} />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-[var(--ob-text-strong)]">
            Sign in to continue checkout
          </h1>
          <p className="mt-2 text-sm text-white">
            Plans are tied to your account so they follow you across devices. Your local work stays
            on this device either way.
          </p>
          <SignInButton
            label="Sign in to continue"
            className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-semibold text-[var(--ob-on-primary)] hover:bg-[var(--ob-primary-dark)]"
          />
          <Link
            to="/pricing"
            className="mt-3 inline-block text-[11px] text-white hover:text-[var(--ob-text)]"
          >
            Back to pricing
          </Link>
        </div>
      </BillingShell>
    )
  }

  if (couponError) {
    return (
      <BillingShell>
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
          <h1 className="text-lg font-semibold text-[var(--ob-text-strong)]">
            This pass can&apos;t be applied
          </h1>
          <p className="mt-2 text-sm text-white">{couponError}</p>
          <Link
            to="/pricing"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 text-xs font-semibold text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)]"
          >
            Back to pricing
          </Link>
        </div>
      </BillingShell>
    )
  }

  const isTeamsPlan = plan.ledgerKey === 'TEAMS'

  const onContinue = async (selectedMethod: PaymentMethodId) => {
    if (startingRef.current) return
    startingRef.current = true
    setStarting(true)
    setError(null)
    try {
      const result = await startCheckout({
        data: {
          planId: `${plan.ledgerKey}_${months >= 12 ? 'YEAR' : 'MONTH'}`,
          method: selectedMethod,
          months,
          seats: isTeamsPlan ? seats : null,
          countryCode: 'US',
          couponId: search.couponId ?? null,
          giftRecipientId: search.giftRecipientId ?? null,
          giftRecipientName: search.giftRecipientName ?? null,
          giftMessage: search.giftMessage ?? null,
        },
      })
      if (result.ok) {
        window.location.assign(result.url)
        return
      }
      if (result.authRequired) {
        openLogin()
      }
      setError(result.error)
    } catch {
      setError('Could not reach the payment provider. Please try again.')
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  const effectiveMonths = method === 'CARD' ? (months >= 12 ? 12 : 1) : months
  const baseTotal = calculatePlanTotalUsd(plan.priceUsd, effectiveMonths, isTeamsPlan ? seats : undefined)
  const discountPercent = appliedCoupon?.discountPercent ?? 0
  const total = Math.round(baseTotal * (1 - discountPercent / 100) * 100) / 100
  const extraSeats = isTeamsPlan ? extraTeamSeats(seats) : 0
  const monthlyTotal = isTeamsPlan ? teamMonthlyPriceUsd(seats) : plan.priceUsd

  return (
    <BillingShell>
      <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white">
              {search.giftRecipientId ? 'Gift checkout' : 'Checkout'}
            </p>
            <h1 className="mt-2 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              {plan.name} plan
            </h1>
            <p className="mt-1 text-xs text-white">{plan.description}</p>
          </div>
          <span className="rounded-full border border-[var(--ob-border)] px-3 py-1 text-[11px] font-medium text-white">
            {isTeamsPlan ? `from $${plan.priceUsd}/mo` : `$${plan.priceUsd}/mo`}
          </span>
        </div>

        {search.giftRecipientId && (
          <p className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-white">
            This is a gift for {search.giftRecipientName || search.giftRecipientId}.
            {search.giftMessage ? ` Message: “${search.giftMessage}”` : ''}
          </p>
        )}

        <div className="mt-6 space-y-5">
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--ob-text-strong)]">Billing period</p>
            {appliedCoupon ? (
              <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs text-white">
                Duration is fixed by your pass:{' '}
                <span className="font-semibold text-[var(--ob-text-strong)]">
                  {effectiveMonths} month{effectiveMonths > 1 ? 's' : ''}
                </span>
                {appliedCoupon.isLifetime ? ' (lifetime access)' : ''}.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {[1, 12].map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMonths(option)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      months === option
                        ? 'border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                    }`}
                  >
                    <span className="block text-xs font-semibold text-[var(--ob-text-strong)]">
                      {option === 1 ? 'Monthly' : 'Yearly'}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-white">
                      {option === 1 ? 'Cancel any time' : '12 months for 10.5 · save 12.5%'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {isTeamsPlan && !appliedCoupon && (
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
              <p className="text-xs font-semibold text-[var(--ob-text-strong)]">Team seats</p>
              <p className="mt-1 text-[10px] leading-4 text-white">
                ${plan.priceUsd}/mo includes {TEAM_INCLUDED_SEATS} seats total (owner +{' '}
                {TEAM_INCLUDED_SEATS - 1} members). Each extra seat is ${TEAM_EXTRA_SEAT_PRICE_USD}/mo ($
                {formatUsdPrice(yearlyPlanPriceUsd(TEAM_EXTRA_SEAT_PRICE_USD))}/yr at the yearly
                rate).
              </p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSeats((current) => normalizeTeamSeats(current - 1))}
                  className="h-8 w-8 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-sm font-semibold text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)]"
                  aria-label="Remove a seat"
                >
                  −
                </button>
                <span className="text-sm font-semibold text-[var(--ob-text-strong)]">
                  {seats} seats
                </span>
                <button
                  type="button"
                  onClick={() => setSeats((current) => normalizeTeamSeats(current + 1))}
                  className="h-8 w-8 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-sm font-semibold text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)]"
                  aria-label="Add a seat"
                >
                  +
                </button>
              </div>
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--ob-text-strong)]">Payment method</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.methods.map((option) => {
                const active = method === option.id
                const Icon = option.id === 'CARD' ? CreditCard : Bitcoin
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setMethod(option.id)}
                    className={`flex items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
                      active
                        ? 'border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                    }`}
                  >
                    <Icon size={16} className="mt-0.5 shrink-0 text-white" />
                    <span>
                      <span className="block text-xs font-semibold text-[var(--ob-text-strong)]">
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-4 text-white">
                        {option.description}
                      </span>
                    </span>
                    {active && <Check size={14} className="ml-auto shrink-0 text-white" />}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <div className="flex items-center justify-between text-xs text-white">
              <span>
                {plan.name} · {effectiveMonths} month{effectiveMonths > 1 ? 's' : ''}
                {isTeamsPlan ? ` · ${seats} seats` : ''}
              </span>
              <span>${formatUsdPrice(monthlyTotal)} / month</span>
            </div>
            {isTeamsPlan && extraSeats > 0 && (
              <div className="mt-2 flex items-center justify-between text-xs text-white">
                <span>
                  ${plan.priceUsd} base + {extraSeats} extra seat{extraSeats === 1 ? '' : 's'} × $
                  {TEAM_EXTRA_SEAT_PRICE_USD}/mo
                </span>
                <span>${formatUsdPrice(monthlyTotal)} / month</span>
              </div>
            )}
            {appliedCoupon && (
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-white">
                  Pass discount ({discountPercent}%)
                </span>
                <span className="font-mono text-xs font-semibold text-white">
                  -${(Math.round((baseTotal - total) * 100) / 100).toFixed(2)}
                </span>
              </div>
            )}
            <div className="mt-2 flex items-center justify-between border-t border-[var(--ob-border)] pt-2">
              <span className="text-xs font-semibold text-[var(--ob-text-strong)]">Total due today</span>
              <span className="font-mono text-base font-semibold text-[var(--ob-text-strong)]">
                ${total.toFixed(2)}
              </span>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white">
              Prices in USD. Yearly billing charges 10.5 months for 12 months of access. Paid plans
              unlock higher API limits, team features, flows, and AI features right after payment
              confirms.
            </p>
          </div>

          {error && (
            <p className="rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs text-white">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={method ? () => void onContinue(method) : undefined}
            disabled={!method || starting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-xs font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-60"
          >
            {starting ? <Loader2 size={14} className="animate-spin" /> : null}
            {starting
              ? 'Opening secure checkout…'
              : appliedCoupon && discountPercent >= 100
                ? 'Claim pass and activate'
                : 'Continue to secure checkout'}
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[10px] text-white">
            <ShieldCheck size={11} />
            Payment is handled by the selected provider. Kylrix never sees your card details.
          </p>
        </div>
      </div>
    </BillingShell>
  )
}

function BillingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-surface)]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={28} />
          <Link
            to="/pricing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            <ArrowLeft size={13} />
            Pricing
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg px-4 py-10 sm:px-6">{children}</main>
    </div>
  )
}
