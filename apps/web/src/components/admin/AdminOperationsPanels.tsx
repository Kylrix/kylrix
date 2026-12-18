import { useEffect, useMemo, useState } from 'react'
import {
  Ban,
  KeyRound,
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
  CopyButton,
  ErrorNotice,
  StatusPill,
  errorMessage,
  formatDate,
  formatNumber,
} from './AdminUi'

const EMAIL_TEMPLATES = [
  { id: 'welcome', label: 'Welcome' },
  { id: 'ecosystem-update', label: 'Ecosystem Update' },
  { id: 'security-alert', label: 'Security Alert' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'subscription-update', label: 'Subscription Update' },
  { id: 'gift-coupon', label: 'Gift Coupon' },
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
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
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
          subject: subject.trim() || undefined,
          html: body.trim() || undefined,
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
              Only verified email addresses can receive admin mail. Sends are rate limited and
              recorded in the audit trail.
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
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Subject override</span>
            <input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Optional — defaults to the template subject"
              className={ADMIN_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Message body override</span>
            <textarea
              rows={4}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Optional — defaults to the template copy"
              className={`${ADMIN_INPUT} resize-y`}
            />
          </label>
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

  const create = async () => {
    if (creating) return
    setCreating(true)
    setError(null)
    try {
      await createAdminCoupon({
        data: {
          discountPercent: Number(discount) || 100,
          planId,
          months: Number(months) || 1,
          title: title.trim() || undefined,
          note: note.trim() || undefined,
          redemptionLimit: Number(limit) || 1,
        },
      })
      setTitle('')
      setNote('')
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

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className={ADMIN_CARD}>
        <div className="flex items-start gap-2.5">
          <Ticket size={16} className="mt-0.5 text-[var(--ob-tone-indigo-soft)]" />
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Create coupon
            </h3>
            <p className="m-0 mt-0.5 text-[11px] text-[var(--ob-text-muted)]">
              Coupon creation, revocation, and deletion are audited.
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Discount %</span>
            <input
              type="number"
              min={0}
              max={100}
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
              className={ADMIN_INPUT}
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Plan</span>
            <SidebarChoiceButton
              value={COUPON_PLAN_OPTIONS.find((option) => option.value === planId)?.label ?? 'Pro monthly'}
              onClick={() =>
                openChoice({
                  title: 'Coupon plan',
                  subtitle: 'Choose which plan this coupon applies to',
                  options: COUPON_PLAN_OPTIONS,
                  value: planId,
                  accent: '#6366F1',
                  onSelect: setPlanId,
                })
              }
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Months</span>
            <input
              type="number"
              min={1}
              value={months}
              onChange={(event) => setMonths(event.target.value)}
              className={ADMIN_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Optional label"
              className={ADMIN_INPUT}
            />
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
          <label className="flex flex-col gap-1">
            <span className={ADMIN_LABEL}>Note</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Internal note"
              className={ADMIN_INPUT}
            />
          </label>
        </div>
        <div className="mt-3">
          <button type="button" onClick={() => void create()} disabled={creating} className={ADMIN_BTN_PRIMARY}>
            {creating ? <Loader2 size={13} className="animate-spin" /> : <Ticket size={13} />}
            Create coupon
          </button>
        </div>
      </div>

      <div className={ADMIN_CARD}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            Coupons ({coupons.length})
          </h3>
          <button type="button" onClick={() => void loadCoupons()} disabled={loading} className={ADMIN_BTN_GHOST}>
            {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Reload
          </button>
        </div>
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
        <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--ob-border)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="bg-[var(--ob-surface)] text-[10px] font-bold tracking-wider text-[var(--ob-text-subtle)] uppercase">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Discount</th>
                <th className="px-3 py-2">Usage</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Created</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ob-border)]">
              {coupons.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[var(--ob-text-subtle)]">
                    {loading ? 'Loading coupons…' : 'No coupons yet.'}
                  </td>
                </tr>
              )}
              {coupons.map((coupon) => (
                <tr key={coupon.id} className="hover:bg-[var(--ob-hover)]">
                  <td className="px-3 py-2.5">
                    <CopyButton value={coupon.id} label={`${coupon.id.slice(0, 12)}…`} />
                    {(coupon.title || coupon.note) && (
                      <p className="m-0 mt-0.5 max-w-48 truncate text-[10px] text-[var(--ob-text-subtle)]">
                        {coupon.title || coupon.note}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-bold text-[var(--ob-text-strong)]">
                    {coupon.discountPercent}%
                  </td>
                  <td className="px-3 py-2.5 text-[var(--ob-text-muted)]">
                    {coupon.redemptionCount} / {coupon.redemptionLimit}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone={coupon.status === 'active' ? 'success' : 'neutral'}>
                      {coupon.status}
                    </StatusPill>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[var(--ob-text-muted)]">
                    {formatDate(coupon.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {coupon.status === 'active' && (
                        <button
                          type="button"
                          disabled={busyId === coupon.id}
                          onClick={() => void revoke(coupon.id)}
                          className="cursor-pointer rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)] disabled:opacity-50"
                          title="Revoke coupon"
                        >
                          <Ban size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === coupon.id}
                        onClick={() => void remove(coupon.id)}
                        className="cursor-pointer rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)] disabled:opacity-50"
                        title="Delete coupon"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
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
