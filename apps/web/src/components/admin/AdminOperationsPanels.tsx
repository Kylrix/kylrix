import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Ban,
  CalendarDays,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Ticket,
  Trash2,
} from 'lucide-react'
import {
  createAdminCoupon,
  deleteAdminCoupon,
  getSealKeyStatus,
  listAdminCoupons,
  listAdminUsers,
  revokeAdminCoupon,
  sendAdminEmails,
} from '../../server/admin'
import type { AdminCouponRow, AdminUserRow, SealKeyStatus } from '../../server/admin'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../settings/SidebarChoiceField'
import type { ChoiceOption } from '../settings/SidebarChoiceField'
import {
  ADMIN_BTN_GHOST,
  ADMIN_BTN_PRIMARY,
  ADMIN_CARD,
  ADMIN_CARD_TIGHT,
  ADMIN_INPUT,
  ADMIN_LABEL,
  ErrorNotice,
  StatusPill,
  errorMessage,
  formatDate,
  formatNumber,
} from './AdminUi'

const EMAIL_TEMPLATES = [
  { id: 'welcome', label: 'Account Notice' },
  { id: 'security-alert', label: 'Security Alert' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'subscription-update', label: 'Subscription Update' },
]

const COUPON_PLAN_OPTIONS: ChoiceOption[] = [
  { value: 'PRO_MONTH', label: 'Pro monthly', description: 'Monthly Pro subscription.' },
  { value: 'PRO_YEAR', label: 'Pro yearly', description: 'Yearly Pro subscription.' },
  { value: 'TEAMS_MONTH', label: 'Teams monthly', description: 'Monthly Teams base subscription.' },
  { value: 'TEAMS_YEAR', label: 'Teams yearly', description: 'Yearly Teams base subscription.' },
  { value: 'LIFETIME', label: 'Lifetime', description: 'Lifetime access, no renewal.' },
]

export function AdminEmailPanel() {
  const openChoice = useSidebarChoice()
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [recipientIds, setRecipientIds] = useState<Record<string, boolean>>({})
  const [templateId, setTemplateId] = useState('welcome')
  const [searching, setSearching] = useState(false)
  const [sending, setSending] = useState(false)
  const [results, setResults] = useState<Array<{ email: string; status: string }>>([])
  const [error, setError] = useState<string | null>(null)

  const searchUsers = async () => {
    setSearching(true)
    setError(null)
    try {
      const result = await listAdminUsers({
        data: { search, verifiedOnly: true, limit: 50 },
      })
      setUsers(result.users)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load recipients.'))
    } finally {
      setSearching(false)
    }
  }

  useEffect(() => {
    void searchUsers()
  }, [])

  const selectedIds = useMemo(
    () => Object.keys(recipientIds).filter((id) => recipientIds[id]),
    [recipientIds],
  )

  const send = async () => {
    if (selectedIds.length === 0 || sending) return
    setSending(true)
    setError(null)
    setResults([])
    try {
      const result = await sendAdminEmails({
        data: {
          recipientIds: selectedIds,
          templateId,
        },
      })
      setResults(result.results)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not send emails.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className={ADMIN_CARD}>
        <div className="flex items-start gap-2.5">
          <Mail size={16} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Recipients
            </h3>
            <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
              Transactional account notices only — no marketing, promotions, or product
              announcements. Verified recipients only; sends are rate limited and audited.
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void searchUsers()
            }}
            placeholder="Search verified users"
            className={`${ADMIN_INPUT} min-w-52 flex-1`}
          />
          <button type="button" onClick={() => void searchUsers()} disabled={searching} className={ADMIN_BTN_GHOST}>
            {searching ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            Find
          </button>
        </div>
        <div className="mt-3 max-h-60 overflow-y-auto rounded-xl border border-[var(--ob-border)]">
          {users.length === 0 ? (
            <p className="m-0 px-3 py-4 text-xs text-[var(--ob-text-subtle)]">
              No verified users found.
            </p>
          ) : (
            <ul className="m-0 list-none divide-y divide-[var(--ob-border)] p-0">
              {users.map((user) => (
                <li key={user.id}>
                  <div className="flex items-center gap-2.5 px-3 py-2 hover:bg-[var(--ob-hover)]">
                    <SettingsSwitch
                      checked={Boolean(recipientIds[user.id])}
                      label={`Send to ${user.email}`}
                      onChange={(next) =>
                        setRecipientIds((current) => ({
                          ...current,
                          [user.id]: next,
                        }))
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-[var(--ob-text-strong)]">
                        {user.name}
                      </span>
                      <span className="block truncate text-[11px] text-[var(--ob-text-muted)]">
                        {user.email}
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={ADMIN_CARD}>
        <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
          Compose
        </h3>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Template</span>
            <SidebarChoiceButton
              value={EMAIL_TEMPLATES.find((template) => template.id === templateId)?.label ?? 'Welcome'}
              onClick={() =>
                openChoice({
                  title: 'Email template',
                  subtitle: 'Choose the email content to send',
                  options: EMAIL_TEMPLATES.map((template) => ({
                    value: template.id,
                    label: template.label,
                  })),
                  value: templateId,
                  accent: '#6366F1',
                  onSelect: setTemplateId,
                })
              }
            />
          </div>
          <ErrorNotice message={error} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || selectedIds.length === 0}
              className={ADMIN_BTN_PRIMARY}
            >
              {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              Send to {selectedIds.length} recipient{selectedIds.length === 1 ? '' : 's'}
            </button>
            {results.length > 0 && (
              <span className="text-[11px] font-semibold text-[var(--ob-success)]">
                Processed {results.length} email{results.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {results.length > 0 && (
            <ul className="m-0 list-none divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)] p-0">
              {results.map((entry) => (
                <li
                  key={entry.email}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-[11px]"
                >
                  <span className="truncate text-[var(--ob-text-muted)]">{entry.email}</span>
                  <span
                    className={
                      entry.status === 'sent'
                        ? 'font-bold text-[var(--ob-success)]'
                        : 'font-bold text-[var(--ob-danger)]'
                    }
                  >
                    {entry.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

const COUPON_CARD =
  'rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-sm'
const COUPON_ACTION_BTN =
  'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-chip)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)] disabled:cursor-not-allowed disabled:opacity-45'
const COUPON_DANGER_BTN =
  'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-chip)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--ob-danger)] transition-colors hover:border-[var(--ob-danger)] hover:bg-[var(--ob-hover)] disabled:cursor-not-allowed disabled:opacity-45'

const COUPON_STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'depleted', label: 'Depleted' },
  { value: 'revoked', label: 'Revoked' },
  { value: 'expired', label: 'Expired' },
] as const

type CouponStatusFilter = (typeof COUPON_STATUS_FILTERS)[number]['value']

type CouponMeta = {
  planId: string
  months: number
  isLifetime: boolean
  scope: 'open' | 'targeted'
}

const COUPON_PLAN_LABELS: Record<string, string> = {
  PRO_MONTH: 'Pro monthly',
  PRO_YEAR: 'Pro yearly',
  TEAMS_MONTH: 'Teams monthly',
  TEAMS_YEAR: 'Teams yearly',
  LIFETIME: 'Lifetime access',
}

function parseCouponMeta(raw: string | null, targetUserId: string | null): CouponMeta {
  let record: Record<string, unknown> = {}
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        record = parsed as Record<string, unknown>
      }
    } catch {
      /* malformed metadata */
    }
  }
  const gift =
    record.gift && typeof record.gift === 'object' && !Array.isArray(record.gift)
      ? (record.gift as Record<string, unknown>)
      : {}
  const planId = String(record.planId ?? gift.planId ?? 'PRO_MONTH').trim().toUpperCase()
  const monthsRaw = Number(record.months ?? gift.months)
  const rawMonths = Number.isFinite(monthsRaw) && monthsRaw > 0 ? Math.floor(monthsRaw) : 1
  const isLifetime = Boolean(record.isLifetime) || planId.includes('LIFETIME')
  const months = planId.includes('_YEAR') ? 12 : rawMonths
  const scope = record.scope === 'targeted' || targetUserId ? 'targeted' : 'open'
  return { planId, months, isLifetime, scope }
}

function couponPlanLabel(planId: string): string {
  return COUPON_PLAN_LABELS[planId] ?? planId.replace(/_/g, ' ')
}

function couponPath(id: string): string {
  return `/billing/coupon/${encodeURIComponent(id)}`
}

function couponDurationLabel(meta: CouponMeta): string {
  if (meta.isLifetime) return 'Lifetime'
  return `${meta.months} month${meta.months === 1 ? '' : 's'}`
}

function couponDisplayStatus(coupon: AdminCouponRow): string {
  const status = (coupon.status || 'active').toLowerCase()
  if (status === 'active' && coupon.expiresAt) {
    const expiry = new Date(coupon.expiresAt).getTime()
    if (Number.isFinite(expiry) && expiry < Date.now()) return 'expired'
  }
  return status
}

function couponStatusTone(
  status: string,
): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'active') return 'success'
  if (status === 'revoked') return 'danger'
  if (status === 'depleted' || status === 'expired') return 'warning'
  return 'neutral'
}

function CouponCopyButton({
  value,
  label,
  absolute = false,
  size = 'md',
  title,
}: {
  value: string
  label?: string
  absolute?: boolean
  size?: 'sm' | 'md'
  title?: string
}) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
    },
    [],
  )

  const copy = async () => {
    const nextValue =
      absolute && typeof window !== 'undefined' ? `${window.location.origin}${value}` : value
    try {
      await navigator.clipboard.writeText(nextValue)
      setCopied(true)
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
      timeoutRef.current = window.setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard unavailable */
    }
  }

  const copiedClass = copied
    ? 'border-[var(--ob-success)] text-[var(--ob-success)]'
    : 'border-[var(--ob-border)] text-[var(--ob-text)] hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]'
  const sizeClass = size === 'sm' ? 'px-2.5 py-1.5 text-[10px]' : 'px-3 py-2 text-[11px]'

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={title ?? value}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-[var(--ob-chip)] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${copiedClass} ${sizeClass}`}
    >
      {copied ? <Check size={size === 'sm' ? 12 : 13} /> : <Copy size={size === 'sm' ? 12 : 13} />}
      {label ? <span>{copied ? 'Copied' : label}</span> : null}
    </button>
  )
}

function CouponStatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string
  value: string
  hint: string
  icon: ReactNode
}) {
  return (
    <div className={`${COUPON_CARD} flex flex-col p-4`}>
      <div className="flex items-start justify-between gap-2">
        <p className="m-0 text-[10px] font-bold tracking-[0.12em] text-[var(--ob-text-subtle)] uppercase">
          {label}
        </p>
        <span className="text-[var(--ob-tone-indigo-soft)]">{icon}</span>
      </div>
      <p className="m-0 mt-2 text-2xl leading-none font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
        {value}
      </p>
      <p className="m-0 mt-1.5 text-[10px] font-medium text-[var(--ob-text-muted)]">{hint}</p>
    </div>
  )
}

function CouponCard({
  coupon,
  busy,
  isNew,
  onRevoke,
  onDelete,
}: {
  coupon: AdminCouponRow
  busy: boolean
  isNew: boolean
  onRevoke: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [confirm, setConfirm] = useState<'revoke' | 'delete' | null>(null)
  const meta = useMemo(
    () => parseCouponMeta(coupon.metadata, coupon.targetUserId),
    [coupon.metadata, coupon.targetUserId],
  )
  const status = couponDisplayStatus(coupon)
  const active =
    status === 'active' &&
    coupon.redemptionCount < coupon.redemptionLimit
  const usedPercent =
    coupon.redemptionLimit > 0
      ? Math.min(100, Math.round((coupon.redemptionCount / coupon.redemptionLimit) * 100))
      : 0
  const path = couponPath(coupon.id)
  const title =
    coupon.title?.trim() || (meta.scope === 'targeted' ? 'Targeted coupon' : 'Open coupon')

  return (
    <article
      className={`${COUPON_CARD} flex flex-col ${
        isNew ? 'border-[var(--ob-primary)]' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] text-[var(--ob-tone-indigo-soft)]">
            <Ticket size={16} />
          </span>
          <div className="min-w-0">
            <h3
              className="m-0 truncate text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]"
              title={title}
            >
              {title}
            </h3>
            <p className="m-0 mt-0.5 truncate text-[10px] font-semibold text-[var(--ob-text-muted)]">
              {meta.scope === 'targeted' ? 'Targeted coupon' : 'Open coupon'} · Created{' '}
              {formatDate(coupon.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StatusPill tone={couponStatusTone(status)}>{status}</StatusPill>
          {isNew && (
            <span className="rounded-full border border-[var(--ob-primary)] px-2 py-0.5 text-[9px] font-bold tracking-wider text-[var(--ob-tone-indigo-soft)] uppercase">
              New
            </span>
          )}
        </div>
      </div>

      {coupon.note?.trim() ? (
        <p className="m-0 mt-3 text-xs leading-5 text-[var(--ob-text-muted)]">
          {coupon.note.trim()}
        </p>
      ) : null}

      <div className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold tracking-[0.12em] text-[var(--ob-text-subtle)] uppercase">
            Coupon URI
          </span>
          <CouponCopyButton
            value={path}
            label="Copy URI"
            absolute
            size="sm"
            title="Copy full coupon URI"
          />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Link2 size={13} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span
            className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--ob-text-muted)]"
            title={path}
          >
            {path}
          </span>
          <a
            href={path}
            target="_blank"
            rel="noreferrer"
            title="Open coupon page"
            aria-label="Open coupon page"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text)]"
          >
            <ExternalLink size={12} />
          </a>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--ob-border-soft)] pt-2">
          <span
            className="min-w-0 truncate font-mono text-[10px] text-[var(--ob-text-subtle)]"
            title={coupon.id}
          >
            Code: {coupon.id.slice(0, 12)}…
          </span>
          <CouponCopyButton value={coupon.id} label="Copy code" size="sm" title="Copy coupon code" />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3.5">
        <div className="min-w-0">
          <p className="m-0 text-[10px] font-bold tracking-[0.12em] text-[var(--ob-text-subtle)] uppercase">
            Offer
          </p>
          <p className="m-0 mt-1 text-2xl leading-none font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            {coupon.discountPercent}% off
          </p>
          <p className="m-0 mt-1.5 text-[10px] font-semibold text-[var(--ob-text-muted)]">
            {couponPlanLabel(meta.planId)} · {couponDurationLabel(meta)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="m-0 text-[10px] font-bold tracking-[0.12em] text-[var(--ob-text-subtle)] uppercase">
            Usage
          </p>
          <p className="m-0 mt-1 text-sm font-black text-[var(--ob-text-strong)]">
            {formatNumber(coupon.redemptionCount)} / {formatNumber(coupon.redemptionLimit)}
          </p>
          <div className="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-[var(--ob-surface-alt)] sm:w-32">
            <div
              className="h-full rounded-full bg-[var(--ob-primary)]"
              style={{ width: `${usedPercent}%` }}
            />
          </div>
        </div>
      </div>

      {(coupon.expiresAt || coupon.targetUserId) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium text-[var(--ob-text-muted)]">
          {coupon.expiresAt && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={11} />
              Expires {formatDate(coupon.expiresAt)}
            </span>
          )}
          {coupon.targetUserId && (
            <span className="min-w-0 truncate" title={coupon.targetUserId}>
              Reserved for {coupon.targetUserId.slice(0, 12)}…
            </span>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border-soft)] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {active ? (
            confirm === 'revoke' ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-surface-raised)] px-2 py-1">
                <span className="text-[10px] font-bold text-[var(--ob-text)]">Revoke?</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirm(null)
                    onRevoke(coupon.id)
                  }}
                  className="cursor-pointer rounded-lg border border-[var(--ob-danger)] px-2 py-1 text-[10px] font-bold text-[var(--ob-danger)] hover:bg-[var(--ob-danger)]/10 disabled:opacity-45"
                >
                  {busy ? '…' : 'Revoke'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirm(null)}
                  className="cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--ob-text-muted)] hover:text-[var(--ob-text)] disabled:opacity-45"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirm('revoke')}
                className={COUPON_ACTION_BTN}
              >
                <Ban size={12} />
                Revoke
              </button>
            )
          ) : null}
        </div>

        {confirm === 'delete' ? (
          <div className="flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-surface-raised)] px-2 py-1">
            <span className="text-[10px] font-bold text-[var(--ob-text)]">Delete?</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirm(null)
                onDelete(coupon.id)
              }}
              className="cursor-pointer rounded-lg border border-[var(--ob-danger)] px-2 py-1 text-[10px] font-bold text-[var(--ob-danger)] hover:bg-[var(--ob-danger)]/10 disabled:opacity-45"
            >
              {busy ? '…' : 'Delete'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirm(null)}
              className="cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--ob-text-muted)] hover:text-[var(--ob-text)] disabled:opacity-45"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirm('delete')}
            className={COUPON_DANGER_BTN}
          >
            <Trash2 size={12} />
            Delete
          </button>
        )}
      </div>
    </article>
  )
}

export function AdminCouponsPanel() {
  const openChoice = useSidebarChoice()
  const [coupons, setCoupons] = useState<AdminCouponRow[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [discount, setDiscount] = useState('100')
  const [planId, setPlanId] = useState('PRO_MONTH')
  const [months, setMonths] = useState('1')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [limit, setLimit] = useState('1')
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<CouponStatusFilter>('all')
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null)

  const loadCoupons = async () => {
    setLoading(true)
    setError(null)
    try {
      setCoupons(await listAdminCoupons())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load coupons.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadCoupons()
  }, [])

  const normalizedPlanId = planId.toUpperCase()
  const isLifetime = normalizedPlanId.includes('LIFETIME')
  const planIsYearly = normalizedPlanId.includes('_YEAR')
  const planText =
    COUPON_PLAN_OPTIONS.find((option) => option.value === planId)?.label ?? 'Pro monthly'

  const stats = useMemo(() => {
    let active = 0
    let revoked = 0
    let redemptions = 0
    let capacity = 0
    for (const coupon of coupons) {
      if (couponDisplayStatus(coupon) === 'active') active += 1
      if (couponDisplayStatus(coupon) === 'revoked') revoked += 1
      redemptions += coupon.redemptionCount
      capacity += coupon.redemptionLimit
    }
    return { total: coupons.length, active, revoked, redemptions, capacity }
  }, [coupons])

  const statusCounts = useMemo(() => {
    const counts: Record<CouponStatusFilter, number> = {
      all: coupons.length,
      active: 0,
      depleted: 0,
      revoked: 0,
      expired: 0,
    }
    for (const coupon of coupons) {
      const status = couponDisplayStatus(coupon)
      if (status === 'active') counts.active += 1
      else if (status === 'depleted') counts.depleted += 1
      else if (status === 'revoked') counts.revoked += 1
      else if (status === 'expired') counts.expired += 1
    }
    return counts
  }, [coupons])

  const filteredCoupons = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return coupons.filter((coupon) => {
      const status = couponDisplayStatus(coupon)
      if (statusFilter !== 'all' && status !== statusFilter) return false
      if (!needle) return true
      const meta = parseCouponMeta(coupon.metadata, coupon.targetUserId)
      const haystack = [
        coupon.id,
        coupon.title ?? '',
        coupon.note ?? '',
        coupon.status ?? '',
        couponPlanLabel(meta.planId),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(needle)
    })
  }, [coupons, query, statusFilter])

  const create = async () => {
    if (creating) return
    const discountValue = Number(discount)
    if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > 100) {
      setError('Discount must be between 0 and 100.')
      return
    }
    const limitValue = Number(limit)
    if (!Number.isFinite(limitValue) || limitValue < 1) {
      setError('Redemption limit must be at least 1.')
      return
    }
    const monthsValue = isLifetime ? 1 : planIsYearly ? 12 : Number(months)
    if (!isLifetime && !planIsYearly && (!Number.isFinite(monthsValue) || monthsValue < 1)) {
      setError('Months must be at least 1.')
      return
    }
    setCreating(true)
    setError(null)
    try {
      const result = await createAdminCoupon({
        data: {
          discountPercent: Math.floor(discountValue),
          planId,
          months: isLifetime ? 1 : planIsYearly ? 12 : Math.floor(monthsValue),
          title: title.trim() || undefined,
          note: note.trim() || undefined,
          redemptionLimit: Math.floor(limitValue),
        },
      })
      setTitle('')
      setNote('')
      setLastCreatedId(result.coupons.at(0)?.id ?? null)
      await loadCoupons()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not create coupon.'))
    } finally {
      setCreating(false)
    }
  }

  const revoke = async (id: string) => {
    setBusyId(id)
    setError(null)
    try {
      await revokeAdminCoupon({ data: { couponId: id } })
      await loadCoupons()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not revoke coupon.'))
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id: string) => {
    setBusyId(id)
    setError(null)
    try {
      await deleteAdminCoupon({ data: { couponId: id } })
      await loadCoupons()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not delete coupon.'))
    } finally {
      setBusyId(null)
    }
  }

  const previewDiscount =
    Number.isFinite(Number(discount)) ? Math.min(100, Math.max(0, Math.floor(Number(discount)))) : 0
  const previewLimit =
    Number.isFinite(Number(limit)) && Number(limit) >= 1 ? Math.floor(Number(limit)) : 1
  const previewMonths = planIsYearly
    ? 12
    : Number.isFinite(Number(months)) && Number(months) >= 1
      ? Math.floor(Number(months))
      : 1
  const previewDuration = isLifetime
    ? 'Lifetime'
    : `${previewMonths} month${previewMonths === 1 ? '' : 's'}`
  const lastCreated = coupons.find((coupon) => coupon.id === lastCreatedId) ?? null

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <CouponStatCard
          label="Total coupons"
          value={formatNumber(stats.total)}
          hint="All coupons created"
          icon={<Ticket size={14} />}
        />
        <CouponStatCard
          label="Active"
          value={formatNumber(stats.active)}
          hint="Ready to redeem"
          icon={<Check size={14} />}
        />
        <CouponStatCard
          label="Redemptions"
          value={`${formatNumber(stats.redemptions)} / ${formatNumber(stats.capacity)}`}
          hint="Used vs available uses"
          icon={<Link2 size={14} />}
        />
        <CouponStatCard
          label="Revoked"
          value={formatNumber(stats.revoked)}
          hint="Disabled coupons"
          icon={<Ban size={14} />}
        />
      </div>

      <section className={COUPON_CARD}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] text-[var(--ob-tone-indigo-soft)]">
              <Ticket size={16} />
            </span>
            <div>
              <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Create coupon
              </h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
                Coupon creation, revocation, and deletion are audited.
              </p>
            </div>
          </div>
          <StatusPill tone="info">Audited</StatusPill>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Discount %</span>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={100}
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
                className={`${ADMIN_INPUT} pr-8`}
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] font-bold text-[var(--ob-text-subtle)]">
                %
              </span>
            </div>
          </label>
          <div className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Plan</span>
            <button
              type="button"
              onClick={() =>
                openChoice({
                  title: 'Coupon plan',
                  subtitle: 'Choose which plan this coupon applies to',
                  options: COUPON_PLAN_OPTIONS,
                  value: planId,
                  accent: '#6366F1',
                  onSelect: (nextPlanId) => {
                    setPlanId(nextPlanId)
                    const normalized = nextPlanId.toUpperCase()
                    if (!normalized.includes('LIFETIME')) {
                      setMonths(normalized.includes('_YEAR') ? '12' : '1')
                    }
                  },
                })
              }
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-3 py-2 text-left text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-primary)] hover:bg-[var(--ob-hover)]"
            >
              <span className="truncate">{planText}</span>
              <ChevronRight size={14} className="shrink-0 text-[var(--ob-text-subtle)]" />
            </button>
          </div>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Months</span>
            <input
              type="number"
              min={1}
              value={isLifetime ? '1' : planIsYearly ? '12' : months}
              disabled={isLifetime || planIsYearly}
              onChange={(event) => setMonths(event.target.value)}
              className={`${ADMIN_INPUT} disabled:cursor-not-allowed disabled:opacity-45`}
            />
            {isLifetime ? (
              <span className="text-[10px] font-medium text-[var(--ob-text-muted)]">
                Lifetime access has no duration.
              </span>
            ) : planIsYearly ? (
              <span className="text-[10px] font-medium text-[var(--ob-text-muted)]">
                Yearly plans include 12 months.
              </span>
            ) : null}
          </label>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Redemption limit</span>
            <input
              type="number"
              min={1}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              className={ADMIN_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2 xl:col-span-2">
            <span className={ADMIN_LABEL}>Title (optional)</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Launch week pass"
              className={ADMIN_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2 xl:col-span-2">
            <span className={ADMIN_LABEL}>Note (optional)</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional context for this coupon"
              className={ADMIN_INPUT}
            />
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="m-0 text-[10px] font-bold tracking-[0.12em] text-[var(--ob-text-subtle)] uppercase">
              Preview
            </p>
            <p className="m-0 mt-1 text-xs font-semibold text-[var(--ob-text)]">
              {planText} · {previewDuration} · {previewDiscount}% off · {previewLimit} use
              {previewLimit === 1 ? '' : 's'} · Open to anyone
            </p>
            <p className="m-0 mt-0.5 text-[10px] font-medium text-[var(--ob-text-muted)]">
              Creates a shareable coupon URI you can copy from the card below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void create()}
            disabled={creating}
            className={`${ADMIN_BTN_PRIMARY} shrink-0`}
          >
            {creating ? <Loader2 size={13} className="animate-spin" /> : <Ticket size={13} />}
            Create coupon
          </button>
        </div>
      </section>

      <ErrorNotice message={error} />

      {lastCreated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ob-success)] bg-[var(--ob-surface-raised)] p-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-[var(--ob-success)] text-[var(--ob-success)]">
              <Check size={15} />
            </span>
            <div className="min-w-0">
              <p className="m-0 text-xs font-black text-[var(--ob-text-strong)]">Coupon created</p>
              <p className="m-0 mt-0.5 text-[11px] font-medium text-[var(--ob-text-muted)]">
                Copy the URI or open the coupon page to share it.
              </p>
            </div>
          </div>
          <CouponCopyButton
            value={couponPath(lastCreated.id)}
            label="Copy URI"
            absolute
            title="Copy full coupon URI"
          />
        </div>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Coupons{' '}
              <span className="text-[11px] font-semibold text-[var(--ob-text-muted)]">
                ({filteredCoupons.length}
                {filteredCoupons.length !== coupons.length ? ` of ${coupons.length}` : ''})
              </span>
            </h3>
            <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
              Copy a coupon URI, inspect usage, or disable access.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ob-text-subtle)]"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search coupons"
                className={`${ADMIN_INPUT} pl-8`}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadCoupons()}
              disabled={loading}
              className={ADMIN_BTN_GHOST}
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              Reload
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {COUPON_STATUS_FILTERS.map((filter) => {
            const active = statusFilter === filter.value
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatusFilter(filter.value)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${
                  active
                    ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text)]'
                }`}
              >
                {filter.label}
                <span className="font-mono text-[9px] opacity-70">{statusCounts[filter.value]}</span>
              </button>
            )
          })}
        </div>

        {loading && coupons.length === 0 ? (
          <div className={`${COUPON_CARD} flex items-center justify-center gap-2 py-10 text-xs font-semibold text-[var(--ob-text-muted)]`}>
            <Loader2 size={15} className="animate-spin" />
            Loading coupons…
          </div>
        ) : filteredCoupons.length === 0 ? (
          <div className={`${COUPON_CARD} flex flex-col items-center gap-2 py-10 text-center`}>
            <span className="grid h-11 w-11 place-items-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] text-[var(--ob-text-subtle)]">
              <Ticket size={18} />
            </span>
            <p className="m-0 text-sm font-black text-[var(--ob-text-strong)]">
              {coupons.length === 0 ? 'No coupons yet' : 'No coupons match your filters'}
            </p>
            <p className="m-0 max-w-sm text-[11px] leading-5 text-[var(--ob-text-muted)]">
              {coupons.length === 0
                ? 'Create a coupon above and share its URI with the recipient.'
                : 'Try a different search or clear the status filter.'}
            </p>
            {coupons.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setStatusFilter('all')
                }}
                className={COUPON_ACTION_BTN}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {filteredCoupons.map((coupon) => (
              <CouponCard
                key={coupon.id}
                coupon={coupon}
                busy={busyId === coupon.id}
                isNew={coupon.id === lastCreatedId}
                onRevoke={(id) => void revoke(id)}
                onDelete={(id) => void remove(id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

export function AdminSealPanel() {
  const [status, setStatus] = useState<SealKeyStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      setStatus(await getSealKeyStatus())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load seal key status.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const cards = status
    ? [
        { label: 'Active root version', value: status.version ?? 'Not initialized', mono: true },
        {
          label: 'Status',
          value: `${status.status ?? '—'}${status.origin ? ` · ${status.origin}` : ''}`,
        },
        { label: 'Last rotated', value: status.rotatedAt ? formatDate(status.rotatedAt) : '—' },
        { label: 'Superseded roots', value: formatNumber(status.supersededRoots), mono: true },
        { label: 'User seal keys', value: formatNumber(status.sealKeyUsers), mono: true },
        { label: 'Managed key seals', value: formatNumber(status.managedUsers), mono: true },
      ]
    : []

  return (
    <div className={ADMIN_CARD}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <KeyRound size={16} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Seal key status
            </h3>
            <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
              Status of the deployment seal root and per-user key envelopes. Rotation tooling is
              managed separately by the operator environment.
            </p>
          </div>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className={ADMIN_BTN_GHOST}>
          {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          Refresh
        </button>
      </div>
      <div className="mt-3">
        <ErrorNotice message={error} />
      </div>
      {status ? (
        <dl className="m-0 mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <div key={card.label} className={ADMIN_CARD_TIGHT}>
              <dt className="text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
                {card.label}
              </dt>
              <dd
                className={`mt-1 font-black text-[var(--ob-text-strong)] ${
                  card.mono ? 'font-mono text-lg' : 'text-sm'
                }`}
              >
                {card.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="m-0 mt-4 text-xs text-[var(--ob-text-subtle)]">
          {loading ? 'Checking seal key state…' : 'No seal key state available.'}
        </p>
      )}
    </div>
  )
}
