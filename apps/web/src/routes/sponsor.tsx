import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Coins,
  CreditCard,
  Crown,
  ExternalLink,
  Globe,
  Hammer,
  Heart,
  Loader2,
  MessageSquare,
  Sparkles,
  User,
} from 'lucide-react'
import {
  SPONSOR_BADGE_DEFINITIONS,
  createSponsorshipCheckout,
  getSponsorPageData,
  resolveBadgeForAmount,
} from '../server/sponsorship'
import type { BadgeTier, UserBadge } from '../server/sponsorship'

export const Route = createFileRoute('/sponsor')({
  head: () => ({ meta: [{ title: 'Sponsor Kylrix' }] }),
  loader: async () => getSponsorPageData(),
  component: SponsorPage,
})

const PRESET_TIERS: Array<{
  tier: BadgeTier
  amount: number
  label: string
  description: string
  icon: string
}> = [
  {
    tier: 'supporter',
    amount: 5,
    label: 'Supporter',
    description: 'Community backer badge',
    icon: 'heart',
  },
  {
    tier: 'patron',
    amount: 25,
    label: 'Patron',
    description: 'Patron badge on your profile',
    icon: 'sparkles',
  },
  {
    tier: 'builder',
    amount: 100,
    label: 'Builder',
    description: 'Builder badge and priority',
    icon: 'hammer',
  },
  {
    tier: 'sovereign',
    amount: 500,
    label: 'Founding Sponsor',
    description: 'Top-tier founding sponsor',
    icon: 'crown',
  },
]

function badgeIcon(icon: string | null | undefined, size = 16) {
  const props = { size }
  switch (icon) {
    case 'heart':
      return <Heart {...props} />
    case 'sparkles':
      return <Sparkles {...props} />
    case 'hammer':
      return <Hammer {...props} />
    case 'crown':
      return <Crown {...props} />
    default:
      return <Award {...props} />
  }
}

function definitionFor(tier: string | null | undefined) {
  return (
    Object.values(SPONSOR_BADGE_DEFINITIONS).find(
      (entry) => entry.tier === tier,
    ) ?? SPONSOR_BADGE_DEFINITIONS.sponsor_supporter
  )
}

function TierChip({ tier, name }: { tier?: string | null; name?: string }) {
  const definition = definitionFor(tier)
  return (
    <span
      className="inline-flex select-none items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs"
      style={{
        color: definition.color,
        borderColor: `${definition.color}55`,
        backgroundColor: `${definition.color}14`,
      }}
      title={definition.description}
    >
      {badgeIcon(definition.icon, 13)}
      <span className="truncate">{name ?? definition.name}</span>
    </span>
  )
}

function SponsorPage() {
  const { sponsors, badges, viewerName } = Route.useLoaderData()

  const [tab, setTab] = useState<'sponsor' | 'wall'>('sponsor')
  const [amountInput, setAmountInput] = useState('25')
  const [name, setName] = useState(viewerName ?? '')
  const [url, setUrl] = useState('')
  const [message, setMessage] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const amount = Number.parseFloat(amountInput) || 0
  const resolvedBadge = resolveBadgeForAmount(amount)

  const onSubmit = async () => {
    if (submitting) return
    if (amount < 1) {
      setError('Minimum sponsorship amount is $1.00 USD.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const result = await createSponsorshipCheckout({
        data: {
          amountUsd: amount,
          tier: resolvedBadge?.tier ?? 'supporter',
          sponsorName: name.trim() || null,
          sponsorUrl: url.trim() || null,
          sponsorMessage: message.trim() || null,
          isPublic,
          isAnonymous,
          method: 'CRYPTO',
        },
      })
      if (result.ok) {
        window.location.assign(result.url)
        return
      }
      setError(result.error)
    } catch {
      setError('Could not start sponsorship checkout. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo size={28} />
          <div className="flex items-center gap-2">
            <Link
              to="/pricing"
              className="rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Pricing
            </Link>
            <Link
              to="/app"
              className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              Open workspace
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={14} />
          Back home
        </Link>

        <div className="mb-8">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]">
            <Heart size={13} className="fill-[var(--ob-primary)]" />
            <span>Open source and independent</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl">
            Sponsor Kylrix
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ob-text-muted)]">
            Kylrix is open source and independently funded. Sponsorships pay for
            continuous development, security research, and the tools that keep
            your work private.
          </p>

          {badges.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Sparkles
                  size={16}
                  className="shrink-0 text-[var(--ob-primary)]"
                />
                <div className="min-w-0">
                  <span className="block truncate text-xs font-medium text-[var(--ob-text-strong)]">
                    Your sponsor badges
                  </span>
                  <span className="block text-[11px] text-[var(--ob-text-subtle)]">
                    These appear on your public profile
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {badges.map((badge: UserBadge) => (
                  <TierChip
                    key={badge.id}
                    tier={badge.tier}
                    name={badge.name}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex gap-2 border-b border-[var(--ob-border)] pb-2">
            <button
              type="button"
              onClick={() => setTab('sponsor')}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === 'sponsor'
                  ? 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]'
                  : 'border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
              }`}
            >
              Become a sponsor
            </button>
            <button
              type="button"
              onClick={() => setTab('wall')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === 'wall'
                  ? 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-strong)]'
                  : 'border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
              }`}
            >
              Wall of sponsors
              {sponsors.length > 0 && (
                <span className="rounded-full bg-[var(--ob-chip)] px-1.5 text-[10px] font-mono text-[var(--ob-text-muted)]">
                  {sponsors.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {tab === 'sponsor' && (
          <div className="space-y-8">
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
              <div className="space-y-6">
                <div>
                  <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                    Choose a sponsorship tier
                  </p>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {PRESET_TIERS.map((preset) => {
                      const definition = Object.values(
                        SPONSOR_BADGE_DEFINITIONS,
                      ).find((entry) => entry.tier === preset.tier)
                      const selected = amount === preset.amount
                      return (
                        <button
                          key={preset.tier}
                          type="button"
                          onClick={() => {
                            setAmountInput(String(preset.amount))
                            setError(null)
                          }}
                          className={`rounded-xl border p-4 text-left transition-colors ${
                            selected
                              ? 'border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10'
                              : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:bg-[var(--ob-hover)]'
                          }`}
                        >
                          <div className="mb-2 flex items-center justify-between">
                            <span
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]"
                              style={{ color: definition?.color }}
                            >
                              {badgeIcon(preset.icon, 15)}
                            </span>
                            <span className="font-mono text-sm font-semibold text-[var(--ob-text-strong)]">
                              ${preset.amount}
                            </span>
                          </div>
                          <span className="block text-xs font-medium text-[var(--ob-text-strong)]">
                            {preset.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ob-text-subtle)]">
                            {preset.description}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                    Payment method
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 opacity-55">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="flex items-center gap-2 text-xs font-semibold text-[var(--ob-text-muted)]">
                          <CreditCard size={15} />
                          Card
                        </span>
                        <span className="text-[9px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                          Unavailable
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-[var(--ob-text-subtle)]">
                        Crypto is the only method for sponsorships.
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--ob-primary)]/60 bg-[var(--ob-primary)]/10 p-4">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="flex items-center gap-2 text-xs font-semibold text-[var(--ob-text-strong)]">
                          <Coins
                            size={15}
                            className="text-[var(--ob-primary)]"
                          />
                          Crypto
                        </span>
                        <span className="h-2 w-2 rounded-full bg-[var(--ob-primary)]" />
                      </div>
                      <p className="text-[11px] leading-snug text-[var(--ob-text-subtle)]">
                        BTC, ETH, USDT and more via BlockBee.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:flex-row sm:items-center">
                  <div>
                    <span className="block text-xs font-medium text-[var(--ob-text-strong)]">
                      Custom amount
                    </span>
                    <span className="block text-[11px] text-[var(--ob-text-subtle)]">
                      Any USD amount, $1 minimum
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm text-[var(--ob-text-muted)]">
                      $
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={amountInput}
                      onChange={(event) => {
                        setAmountInput(event.target.value)
                        setError(null)
                      }}
                      className="w-28 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 font-mono text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
                    />
                    <span className="font-mono text-xs text-[var(--ob-text-muted)]">
                      USD
                    </span>
                  </div>
                </div>

                {resolvedBadge && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                        Badge
                      </span>
                      <TierChip tier={resolvedBadge.tier} />
                    </div>
                    <span className="hidden text-[11px] text-[var(--ob-text-subtle)] sm:inline">
                      {resolvedBadge.description}
                    </span>
                  </div>
                )}

                <div className="space-y-4 border-t border-[var(--ob-border)] pt-5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                    Recognition details
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="sponsor-name"
                        className="mb-1 block text-xs font-medium text-[var(--ob-text)]"
                      >
                        Display name
                      </label>
                      <div className="relative">
                        <User
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
                        />
                        <input
                          id="sponsor-name"
                          type="text"
                          disabled={isAnonymous}
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          placeholder={viewerName ?? 'Your name or handle'}
                          className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)] disabled:opacity-40"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="sponsor-url"
                        className="mb-1 block text-xs font-medium text-[var(--ob-text)]"
                      >
                        Website or social link
                      </label>
                      <div className="relative">
                        <Globe
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
                        />
                        <input
                          id="sponsor-url"
                          type="url"
                          disabled={isAnonymous}
                          value={url}
                          onChange={(event) => setUrl(event.target.value)}
                          placeholder="https://example.com"
                          className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)] disabled:opacity-40"
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="sponsor-message"
                      className="mb-1 block text-xs font-medium text-[var(--ob-text)]"
                    >
                      Public message
                    </label>
                    <div className="relative">
                      <MessageSquare
                        size={14}
                        className="absolute left-3 top-3 text-[var(--ob-text-subtle)]"
                      />
                      <textarea
                        id="sponsor-message"
                        rows={2}
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        placeholder="Keep up the great work on private, local-first software."
                        className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:gap-5">
                    <label className="flex cursor-pointer select-none items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isPublic && !isAnonymous}
                        disabled={isAnonymous}
                        onChange={(event) => setIsPublic(event.target.checked)}
                        className="h-4 w-4 accent-[var(--ob-primary)]"
                      />
                      <span className="text-xs text-[var(--ob-text-muted)]">
                        Show on the public wall
                      </span>
                    </label>
                    <label className="flex cursor-pointer select-none items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(event) => {
                          setIsAnonymous(event.target.checked)
                          if (event.target.checked) setIsPublic(false)
                        }}
                        className="h-4 w-4 accent-[var(--ob-primary)]"
                      />
                      <span className="text-xs text-[var(--ob-text-muted)]">
                        Stay anonymous
                      </span>
                    </label>
                  </div>
                </div>

                {error && (
                  <p className="rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs text-[var(--ob-danger)]">
                    {error}
                  </p>
                )}

                <div className="flex flex-col items-center justify-between gap-4 border-t border-[var(--ob-border)] pt-5 sm:flex-row">
                  <p className="text-[11px] leading-relaxed text-[var(--ob-text-subtle)]">
                    Processed by BlockBee (BTC, ETH, SOL, LTC, USDT, USDC). Sign
                    in first if you want the badge attached to your profile.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSubmit()}
                    disabled={submitting || amount < 1}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-6 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50 sm:w-auto"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Opening checkout…</span>
                      </>
                    ) : (
                      <>
                        <span>Sponsor with crypto · ${amount.toFixed(0)}</span>
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                Badge tiers
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.values(SPONSOR_BADGE_DEFINITIONS).map((definition) => (
                  <div
                    key={definition.id}
                    className="flex flex-col justify-between rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4"
                  >
                    <div>
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)]"
                          style={{ color: definition.color }}
                        >
                          {badgeIcon(definition.icon, 15)}
                        </span>
                        <span className="font-mono text-xs text-[var(--ob-text-subtle)]">
                          ${definition.minAmountUsd}+
                        </span>
                      </div>
                      <h4 className="mb-1 text-sm font-medium text-[var(--ob-text-strong)]">
                        {definition.name}
                      </h4>
                      <p className="text-xs leading-relaxed text-[var(--ob-text-muted)]">
                        {definition.description}
                      </p>
                    </div>
                    <div className="mt-4 border-t border-[var(--ob-border)] pt-3">
                      <TierChip tier={definition.tier} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'wall' && (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
            <div className="mb-4">
              <h3 className="text-lg font-medium text-[var(--ob-text-strong)]">
                Wall of sponsors
              </h3>
              <p className="text-xs text-[var(--ob-text-muted)]">
                People and organizations supporting Kylrix.
              </p>
            </div>

            {sponsors.length === 0 ? (
              <div className="py-12 text-center">
                <Heart
                  size={30}
                  className="mx-auto mb-2 text-[var(--ob-text-subtle)]"
                />
                <p className="mb-3 text-xs text-[var(--ob-text-muted)]">
                  Be the first founding sponsor on the wall.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('sponsor')}
                  className="rounded-lg bg-[var(--ob-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)]"
                >
                  Become a sponsor
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {sponsors.map((sponsor) => (
                  <div
                    key={sponsor.id}
                    className="flex flex-col justify-between rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4"
                  >
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium text-[var(--ob-text-strong)]">
                            {sponsor.sponsorName || 'Supporter'}
                          </span>
                          {sponsor.sponsorUrl && (
                            <a
                              href={sponsor.sponsorUrl}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]"
                              title="Visit website"
                            >
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                        <TierChip tier={sponsor.tier} />
                      </div>
                      {sponsor.sponsorMessage && (
                        <p className="mb-3 text-xs italic leading-relaxed text-[var(--ob-text-muted)]">
                          &ldquo;{sponsor.sponsorMessage}&rdquo;
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--ob-border)] pt-2 font-mono text-[10px] text-[var(--ob-text-subtle)]">
                      <span>${sponsor.amount.toFixed(2)} USD</span>
                      <span>
                        {sponsor.createdAt
                          ? new Date(sponsor.createdAt).toLocaleDateString()
                          : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <p className="mt-6 text-center text-[11px] text-[var(--ob-text-subtle)]">
          Prefer subscriptions?{' '}
          <Link
            to="/pricing"
            className="text-[var(--ob-primary)] hover:underline"
          >
            Compare plans
          </Link>
        </p>
      </main>
    </div>
  )
}
