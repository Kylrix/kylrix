import { useRef, useState } from 'react'
import { ArrowRight, Check, Gift, Loader2, LockKeyhole, UserCheck, X } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame } from '../sidebar/SidebarChrome'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { LiveUserSearchInput } from '../common/LiveUserSearchInput'
import { resolveGiftRecipient } from '../../server/billing'
import type { UserSearchResult } from '../../server/user-search'

const ACCENT = '#6366F1'

const STEPS = [
  {
    icon: UserCheck,
    title: 'Pick the account',
    body: 'Search live usernames, display names, or paste an exact user ID.',
  },
  {
    icon: LockKeyhole,
    title: 'Finish at checkout',
    body: 'Confirm the one-month Pro gift and complete payment securely.',
  },
  {
    icon: Gift,
    title: 'Pro turns on',
    body: 'The recipient gets Pro features for one month on their account.',
  },
] as const

export function GiftProSidebar({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  useSidebarPanel(open, {
    key: 'gift-pro',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => <GiftProContent api={api} />,
  })
  return null
}

function GiftProContent({ api }: { api: SidebarLayerApi }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<UserSearchResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submittingRef = useRef(false)

  const submit = async () => {
    if (submittingRef.current) return
    if (selected) {
      submittingRef.current = true
      setBusy(true)
      setError(null)
      try {
        const name =
          selected.name ||
          (selected.username ? `@${selected.username}` : selected.id)
        await navigate({
          to: '/billing/checkout',
          search: {
            planId: 'PRO_MONTH',
            months: '1',
            giftRecipientId: selected.id,
            giftRecipientName: name,
          },
        })
        api.close()
      } catch {
        setError('Could not open checkout for that recipient. Please try again.')
      } finally {
        submittingRef.current = false
        setBusy(false)
      }
      return
    }

    const value = query.trim()
    if (!value) {
      setError('Choose a recipient first.')
      return
    }
    submittingRef.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await resolveGiftRecipient({ data: { query: value } })
      if (!result.ok) {
        setError(result.error)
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
      api.close()
    } catch {
      setError('Could not find that recipient. Please try again.')
    } finally {
      submittingRef.current = false
      setBusy(false)
    }
  }

  const canContinue = Boolean(selected || query.trim())

  return (
    <SidebarFrame
      icon={<Gift size={15} />}
      accent={ACCENT}
      title="Gift Pro"
      subtitle="One month of Pro for someone else"
      onClose={() => api.close()}
      bodyClassName="p-4"
      footer={
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => api.close()}
              disabled={busy}
              className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-[14px] border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 text-xs font-extrabold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || !canContinue}
              className="inline-flex h-11 flex-[1.45] cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-[#6366F1] px-4 text-xs font-extrabold text-[var(--ob-on-tone-fill)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ArrowRight size={14} />
              )}
              {busy
                ? selected
                  ? 'Opening checkout…'
                  : 'Checking recipient…'
                : 'Continue to checkout'}
            </button>
          </div>
          {error && (
            <p className="m-0 rounded-[14px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs leading-5 font-semibold text-white">
              {error}
            </p>
          )}
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-3"
      >
        <section className="ob-depth-card rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-[#6366F1]/35 bg-[#6366F1]/15 text-white">
              <Gift size={20} />
            </span>
            <div className="min-w-0">
              <p className="m-0 font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase">
                Gift checkout
              </p>
              <h3 className="m-0 mt-1 text-base leading-tight font-black text-white [font-family:var(--font-display)]">
                One month of Kylrix Pro
              </h3>
              <p className="m-0 mt-1.5 text-xs leading-5 font-medium text-white">
                Pick the account that should receive the gift, then finish on the secure checkout
                page.
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex flex-wrap gap-2">
            {['Pro monthly', '1 month', 'Instant activation'].map((label) => (
              <span
                key={label}
                className="inline-flex items-center rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[10px] font-bold text-white"
              >
                {label}
              </span>
            ))}
          </div>
        </section>

        <section className="rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <label
              htmlFor="gift-recipient-search"
              className="font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase"
            >
              Recipient
            </label>
            <span className="text-[10px] font-semibold text-white">
              Live username search
            </span>
          </div>

          <LiveUserSearchInput
            id="gift-recipient-search"
            value={query}
            onChange={(value) => {
              setQuery(value)
              setSelected(null)
              setError(null)
            }}
            onSelect={(user) => {
              setSelected(user)
              setQuery(user.username ? `@${user.username}` : user.id)
              setError(null)
            }}
            placeholder="Search name or @username"
            autoFocus
            disabled={busy}
            maxResults={6}
          />

          {selected ? (
            <div className="mt-3 rounded-[16px] border border-[#6366F1]/45 bg-[var(--ob-surface)] p-3">
              <div className="flex items-center gap-3">
                <IdentityAvatar
                  src={selected.image}
                  userId={selected.id}
                  displayName={selected.name}
                  username={selected.username}
                  size={44}
                  borderRadius={14}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="m-0 truncate text-sm font-black text-white">
                      {selected.name}
                    </p>
                    <span className="shrink-0 rounded-md border border-[#6366F1]/35 bg-[#6366F1]/15 px-1.5 py-0.5 text-[9px] font-extrabold tracking-[0.08em] text-white uppercase">
                      Recipient
                    </span>
                  </div>
                  <p className="m-0 mt-0.5 truncate text-xs font-medium text-white">
                    {selected.username ? `@${selected.username}` : selected.id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null)
                    setQuery('')
                    setError(null)
                  }}
                  disabled={busy}
                  aria-label="Clear selected recipient"
                  className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[10px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-45"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--ob-border)] pt-2.5 text-[11px] font-semibold text-white">
                <Check size={13} />
                Account selected — continue to checkout when ready.
              </div>
            </div>
          ) : null}
        </section>

        <section className="rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <p className="m-0 font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase">
            How it works
          </p>
          <ol className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
            {STEPS.map((step, index) => {
              const Icon = step.icon
              return (
                <li key={step.title} className="flex items-start gap-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[10px] border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white">
                    <Icon size={14} />
                  </span>
                  <div className="min-w-0">
                    <p className="m-0 flex items-center gap-2 text-xs font-black text-white">
                      <span className="font-mono text-[10px] text-white">
                        0{index + 1}
                      </span>
                      {step.title}
                    </p>
                    <p className="m-0 mt-0.5 text-[11px] leading-5 font-medium text-white">
                      {step.body}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        <p className="m-0 px-1 text-[11px] leading-5 font-medium text-white">
          The gift applies to the selected account for one month. If you prefer, you can still
          enter an exact username or user ID and continue without picking a suggestion.
        </p>
      </form>
    </SidebarFrame>
  )
}
