import { useEffect, useRef, useState } from 'react'
import {
  Award,
  Check,
  Coins,
  CreditCard,
  Crown,
  Globe,
  Hammer,
  Heart,
  Loader2,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { createSponsorshipCheckout, getSponsorPageData } from '../../server/sponsorship'
import type { SponsorPageData } from '../../server/sponsorship'
import { SPONSOR_BADGE_DEFINITIONS, resolveBadgeForAmount } from '../../lib/sponsorship-badges'
import type { BadgeTier } from '../../lib/sponsorship-badges'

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

function badgeIcon(icon: string | null | undefined, size = 14) {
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

function SponsorPanelContent({ api, signedIn }: { api: SidebarLayerApi; signedIn: boolean }) {
  const [data, setData] = useState<SponsorPageData | null>(null)
  const [amountInput, setAmountInput] = useState('25')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [message, setMessage] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submittingRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    void getSponsorPageData()
      .then((next) => {
        if (cancelled) return
        setData(next)
        const suggested = next.viewerUsername ?? next.viewerName ?? ''
        if (suggested) setName((current) => current || suggested)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const amount = Number.parseFloat(amountInput) || 0
  const resolvedBadge = resolveBadgeForAmount(amount)

  const submit = async () => {
    if (submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      const result = await createSponsorshipCheckout({
        data: {
          amountUsd: amount,
          tier: resolvedBadge?.tier ?? 'supporter',
          sponsorName: isAnonymous ? null : name.trim() || null,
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
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const badgeDefinition = resolvedBadge
    ? Object.values(SPONSOR_BADGE_DEFINITIONS).find((entry) => entry.tier === resolvedBadge.tier)
    : null

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-surface)] text-white">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--ob-border)] px-5 py-4">
        <div className="min-w-0">
          <h2 className="m-0 flex items-center gap-2 text-base font-black leading-tight text-white [font-family:var(--font-display)]">
            <Heart size={16} className="text-white" />
            Sponsor Kylrix
          </h2>
          <p className="mt-0.5 text-[11px] font-semibold text-white">
            Open source, independently funded.
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.close()}
          className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1.5 text-white transition-colors hover:border-[var(--ob-border-strong)]"
          aria-label="Close sponsor panel"
        >
          <X size={18} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {!signedIn && (
          <p className="mb-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-[11px] font-semibold text-white">
            You can sponsor as a guest, or sign in to attach the badge to your profile.
          </p>
        )}

        {data && data.badges.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#6366F1]/25 bg-[#6366F1]/10 px-3 py-2">
            <Sparkles size={13} className="text-white" />
            <span className="text-[11px] font-bold text-white">Your badges</span>
            {data.badges.map((badge) => (
              <span
                key={badge.id}
                className="rounded-md border border-[#6366F1]/30 bg-[#6366F1]/15 px-1.5 py-0.5 font-mono text-[10px] text-white"
              >
                {badge.name}
              </span>
            ))}
          </div>
        )}

        <div className="space-y-5">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-white">
              Choose a tier
            </p>
            <div className="grid grid-cols-2 gap-2">
              {PRESET_TIERS.map((preset) => {
                const selected = amount === preset.amount
                const definition = Object.values(SPONSOR_BADGE_DEFINITIONS).find(
                  (entry) => entry.tier === preset.tier,
                )
                return (
                  <button
                    key={preset.tier}
                    type="button"
                    onClick={() => {
                      setAmountInput(String(preset.amount))
                      setError(null)
                    }}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[#6366F1]/60 bg-[#6366F1]/15'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]"
                        style={{ color: definition?.color }}
                      >
                        {badgeIcon(preset.icon, 13)}
                      </span>
                      <span className="font-mono text-xs font-bold text-white">
                        ${preset.amount}
                      </span>
                    </div>
                    <span className="block text-[11px] font-bold text-white">
                      {preset.label}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-snug text-white">
                      {preset.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5">
            <div>
              <span className="block text-[11px] font-bold text-white">Custom amount</span>
              <span className="block text-[10px] text-white">Any USD amount, $1 minimum</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs text-white">$</span>
              <input
                type="number"
                min={1}
                step={1}
                value={amountInput}
                onChange={(event) => {
                  setAmountInput(event.target.value)
                  setError(null)
                }}
                className="w-24 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-[#6366F1]"
              />
            </div>
          </div>

          {resolvedBadge && badgeDefinition && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white">
                Badge
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-[10px]"
                style={{
                  color: 'var(--ob-text-strong)',
                  borderColor: `${badgeDefinition.color}55`,
                  backgroundColor: `${badgeDefinition.color}14`,
                }}
              >
                {badgeIcon(badgeDefinition.icon, 12)}
                {badgeDefinition.name}
              </span>
            </div>
          )}

          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-white">
              Payment method
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-white">
                  <CreditCard size={14} />
                  Card
                </span>
                <span className="mt-1 block text-[10px] text-white">
                  Crypto is the only method for sponsorships.
                </span>
              </div>
              <div className="rounded-xl border border-[#6366F1]/60 bg-[#6366F1]/10 p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-white">
                  <Coins size={14} className="text-white" />
                  Crypto
                </span>
                <span className="mt-1 block text-[10px] text-white">
                  BTC, ETH, USDT and more via BlockBee.
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--ob-border)] pt-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white">
              Recognition details
            </p>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-white">
                Display name
              </span>
              <div className="relative">
                <User
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-white"
                />
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={
                    data?.viewerUsername ? `@${data.viewerUsername}` : data?.viewerName ?? 'Your name or handle'
                  }
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-8 pr-3 text-xs text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
                />
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-white">
                Website or social link
              </span>
              <div className="relative">
                <Globe
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-white"
                />
                <input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://"
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] py-2 pl-8 pr-3 text-xs text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
                />
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-white">
                Message
              </span>
              <textarea
                rows={3}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Optional message for the sponsor wall"
                className="w-full resize-none rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
              />
            </label>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setIsPublic((value) => !value)}
                className="flex items-center gap-2 text-left text-[11px] font-semibold text-white"
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded border ${
                    isPublic
                      ? 'border-[#6366F1] bg-[#6366F1] text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)]'
                  }`}
                >
                  {isPublic && <Check size={11} />}
                </span>
                Show my sponsorship on the public wall
              </button>
              <button
                type="button"
                onClick={() => setIsAnonymous((value) => !value)}
                className="flex items-center gap-2 text-left text-[11px] font-semibold text-white"
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded border ${
                    isAnonymous
                      ? 'border-[#6366F1] bg-[#6366F1] text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)]'
                  }`}
                >
                  {isAnonymous && <Check size={11} />}
                </span>
                Sponsor anonymously
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-white">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-[var(--ob-border)] px-5 py-4">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={submitting || amount < 1}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#6366F1] text-xs font-black text-white transition-colors hover:bg-[#5254E8] disabled:opacity-40"
        >
          {submitting ? <Loader2 size={14} className="animate-spin" /> : <Heart size={14} />}
          {submitting ? 'Starting checkout…' : `Sponsor $${amount || 0}`}
        </button>
        <p className="mt-2 text-center text-[10px] text-white">
          Checkout is handled securely by BlockBee.
        </p>
      </div>
    </div>
  )
}

export function SponsorPanel({
  open,
  onClose,
  signedIn,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
}) {
  useSidebarPanel(open, {
    key: 'sponsor',
    width: 520,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => (
      <SponsorPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        signedIn={signedIn}
      />
    ),
  })
  return null
}
