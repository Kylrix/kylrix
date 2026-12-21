import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Flag,
  Globe,
  Lock,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { ObjectComments } from '../comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../share/SharedPageShell'
import { SharedWorkspaceBar } from '../share/SharedWorkspaceBar'
import type { NoteComment } from '../../server/comments'
import type { PublicVaultSecret, PublicVaultShareView } from '../../server/vault'
import {
  decodeDekFragment,
  decryptWithDek,
  looksEncrypted,
} from '../../lib/vault-crypto'
import { formatDateLabel } from '../../lib/format'
import { customFieldPairs } from '../../lib/vault-display'
import { MarkdownContent } from '../markdown/MarkdownContent'

type Decrypted = {
  name: string
  username: string | null
  password: string | null
  url: string | null
  notes: string | null
  customFields: { label: string; value: string }[]
  cardNumber: string | null
  cardholderName: string | null
  cardExpiry: string | null
  cardCVV: string | null
  cardPIN: string | null
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function safeLinkHref(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith('//')) return null
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

async function decryptSecret(secret: PublicVaultSecret, key: string | null): Promise<Decrypted> {
  const fallbackName = looksEncrypted(secret.name) ? 'Shared item' : secret.name || 'Shared item'
  if (!key) {
    return {
      name: fallbackName,
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: [],
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    }
  }
  const dek = decodeDekFragment(key)
  const open = async (value: string | null): Promise<string | null> => {
    if (!value) return null
    if (!looksEncrypted(value)) return value
    return decryptWithDek(value, dek)
  }
  const [
    nameDecrypted,
    username,
    password,
    url,
    notes,
    customRaw,
    cardNumber,
    cardholderName,
    cardExpiry,
    cardCVV,
    cardPIN,
  ] = await Promise.all([
    open(secret.name),
    open(secret.username),
    open(secret.password),
    open(secret.url),
    open(secret.notes),
    open(secret.customFields),
    open(secret.cardNumber),
    open(secret.cardholderName),
    open(secret.cardExpiry),
    open(secret.cardCVV),
    open(secret.cardPIN),
  ])
  const name = looksEncrypted(secret.name)
    ? (nameDecrypted ?? fallbackName)
    : secret.name || 'Shared item'
  return {
    name,
    username,
    password,
    url,
    notes,
    customFields: customFieldPairs(customRaw),
    cardNumber,
    cardholderName,
    cardExpiry,
    cardCVV,
    cardPIN,
  }
}

function CopyButton({
  value,
  label,
  className = '',
}: {
  value: string
  label: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={() => void copy()}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-white transition-colors hover:border-white/20 ${className}`}
    >
      {copied ? <Check size={14} className="text-white" /> : <Copy size={14} />}
    </button>
  )
}

function FieldRow({
  label,
  value,
  secret,
  link,
}: {
  label: string
  value: string
  secret?: boolean
  link?: boolean
}) {
  const [shown, setShown] = useState(!secret)

  const display = secret && !shown ? '•'.repeat(Math.min(Math.max(value.length, 8), 20)) : value
  const linkHref = link ? safeLinkHref(value) : null

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
          {label}
        </p>
        <div className="flex items-center gap-1">
          {secret && (
            <button
              type="button"
              aria-label={shown ? `Hide ${label}` : `Show ${label}`}
              onClick={() => setShown((prev) => !prev)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-white transition-colors hover:border-white/20"
            >
              {shown ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          )}
          <CopyButton value={value} label={label} />
        </div>
      </div>
      {linkHref ? (
        <a
          href={linkHref}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-1 inline-flex items-center gap-1 break-all text-sm font-semibold text-white hover:underline"
        >
          {value}
          <ExternalLink size={11} className="shrink-0" />
        </a>
      ) : (
        <p
          className={`mt-1 break-words text-sm font-semibold text-white ${
            secret || label.toLowerCase().includes('user') || label.toLowerCase().includes('card')
              ? 'font-mono'
              : ''
          }`}
        >
          {display}
        </p>
      )}
    </div>
  )
}

function ReportSharedItem({ itemId, onSuspended }: { itemId: string; onSuspended: () => void }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('Harmful or abusive content')
  const [details, setDetails] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setSubmitting(true)
    setError(null)
    setMessage(null)
    try {
      const response = await fetch(
        `/api/v1/vault/public/${encodeURIComponent(itemId)}/report`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ reason, details: details.trim() || undefined }),
        },
      )
      const payload = (await response.json().catch(() => null)) as
        | {
            ok?: boolean
            error?: { message?: string } | string
            data?: { suspended?: boolean; alreadyReported?: boolean }
          }
        | null
      if (!response.ok || payload?.ok === false) {
        const rawError = payload?.error
        const errorMessage =
          typeof rawError === 'string' ? rawError : rawError?.message || 'Could not send report.'
        setError(errorMessage)
        return
      }
      if (payload?.data?.suspended) {
        onSuspended()
        return
      }
      setMessage(
        payload?.data?.alreadyReported
          ? 'We already received a report from this device. Thank you.'
          : 'Thanks. Your report was received and will be reviewed.',
      )
      setOpen(false)
    } catch {
      setError('Could not send report. Check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
        {message ? <span>{message}</span> : <span>Something wrong with this shared item?</span>}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-white/30"
        >
          <Flag size={12} />
          Report
        </button>
      </div>
    )
  }

  return (
    <div className="mt-4 rounded-2xl border border-white/15 bg-[var(--ob-surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-white">Report this shared item</p>
          <p className="mt-1 text-xs leading-5 text-white">
            Reports from several unrelated visitors hide this link automatically while it is reviewed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-white/15 px-2.5 py-1 text-xs font-semibold text-white hover:border-white/30"
        >
          Close
        </button>
      </div>
      <label className="mt-3 block text-xs font-semibold text-white">
        Reason
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="mt-1 w-full rounded-xl border border-white/15 bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white outline-none focus:border-[#6366F1]"
        >
          <option>Harmful or abusive content</option>
          <option>Exposed private or personal information</option>
          <option>Spam, scam, or phishing</option>
          <option>Unwanted or accidental sharing</option>
          <option>Other</option>
        </select>
      </label>
      <label className="mt-3 block text-xs font-semibold text-white">
        Details (optional)
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value.slice(0, 500))}
          rows={3}
          placeholder="Tell us briefly what is wrong with this page."
          className="mt-1 w-full resize-none rounded-xl border border-white/15 bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
        />
      </label>
      {error && <p className="mt-2 text-xs font-medium text-white">{error}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-xl border border-white/15 bg-[var(--ob-canvas)] px-3.5 py-2 text-sm font-semibold text-white hover:border-white/30"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void submit()}
          className="rounded-xl bg-[#6366F1] px-3.5 py-2 text-sm font-semibold text-[var(--ob-on-tone-fill)] hover:bg-[#5254E8] disabled:opacity-60"
        >
          {submitting ? 'Sending…' : 'Submit report'}
        </button>
      </div>
    </div>
  )
}

export function PublicVaultView({
  view,
  legacyKey,
  signedIn,
  comments,
}: {
  view: PublicVaultShareView
  legacyKey?: string
  signedIn: boolean
  comments: NoteComment[]
}) {
  const [key, setKey] = useState<string | null>(legacyKey ?? null)
  const [decrypted, setDecrypted] = useState<Decrypted | null>(null)
  const [suspendedLocally, setSuspendedLocally] = useState(false)
  const secret = view.state === 'active' ? view.secret : null

  useIsomorphicLayoutEffect(() => {
    if (!secret) return
    let cancelled = false
    const run = async (activeKey: string | null) => {
      if (activeKey !== key) setKey(activeKey)
      const next = await decryptSecret(secret, activeKey)
      if (!cancelled) setDecrypted(next)
    }
    const initialKey =
      legacyKey ??
      (typeof window !== 'undefined'
        ? window.location.hash.replace(/^#/, '') || null
        : null)
    void run(initialKey)
    const onHashChange = () => {
      void run(window.location.hash.replace(/^#/, '') || null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => {
      cancelled = true
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [secret, legacyKey])

  const fields = useMemo(() => {
    if (!decrypted) return []
    const rows: { label: string; value: string; secret?: boolean; link?: boolean }[] = []
    if (decrypted.username) rows.push({ label: 'Username', value: decrypted.username })
    if (decrypted.password) rows.push({ label: 'Password', value: decrypted.password, secret: true })
    if (decrypted.url) rows.push({ label: 'Website', value: decrypted.url, link: true })
    if (decrypted.cardNumber)
      rows.push({ label: 'Card number', value: decrypted.cardNumber, secret: true })
    if (decrypted.cardholderName)
      rows.push({ label: 'Cardholder', value: decrypted.cardholderName })
    if (decrypted.cardExpiry) rows.push({ label: 'Expiry', value: decrypted.cardExpiry })
    if (decrypted.cardCVV) rows.push({ label: 'CVV', value: decrypted.cardCVV, secret: true })
    if (decrypted.cardPIN) rows.push({ label: 'PIN', value: decrypted.cardPIN, secret: true })
    return rows
  }, [decrypted])

  if (view.state === 'suspended' || suspendedLocally) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<ShieldAlert size={22} />}
          title="This shared item was suspended"
          description="This item is hidden after reports from multiple unrelated visitors. The owner can review it and turn sharing back on from their vault."
        />
      </SharedPageShell>
    )
  }

  if (!secret) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<Shield size={22} />}
          title="This item is not public"
          description="The link may be expired, or the owner turned sharing off."
        />
      </SharedPageShell>
    )
  }

  const isEnv = secret.itemType === 'env' || secret.itemType === 'environment'
  const typeLabel = isEnv ? 'Shared Environment' : 'Shared Secret'
  const displayName = decrypted?.name ?? ((looksEncrypted(secret.name) ? 'Shared item' : secret.name) || 'Shared item')
  const initial = displayName.trim().charAt(0).toUpperCase() || 'K'
  const envText = decrypted?.customFields.length
    ? decrypted.customFields.map((pair) => `${pair.label}=${pair.value}`).join('\n')
    : ''

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-4 sm:px-6">
        <SharedWorkspaceBar
          objectType="vault"
          signedIn={signedIn}
          itemData={{
            id: secret.id,
            title: displayName,
            type: secret.itemType,
            fields: decrypted?.username
              ? [{ label: 'Username', value: decrypted.username }]
              : undefined,
          }}
        />

        <article className="mx-auto max-w-[480px] overflow-hidden rounded-[22px] border border-white/[0.08] bg-[var(--ob-surface)] shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)]">
          <div className="border-b border-white/[0.08] p-5 sm:p-6">
            <div className="flex items-center gap-3.5">
              <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl border-2 border-white/20 bg-[var(--ob-canvas)] text-lg font-black text-white [font-family:var(--font-display)]">
                {isEnv ? <Lock size={22} /> : initial}
              </span>
              <div className="min-w-0 flex-1">
                <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  <Globe size={10} />
                  {typeLabel}
                </p>
                <h1 className="mt-1 break-words text-xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)]">
                  {displayName}
                </h1>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-3.5 py-3">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-white" />
              <p className="text-xs font-medium leading-5 text-white">
                Anyone with this link can view these credentials. The owner can stop sharing at any
                time.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 p-5 sm:p-6">
            {!key && (
              <p className="rounded-2xl border border-white/15 bg-[var(--ob-canvas)] px-4 py-3 text-xs leading-5 text-white">
                This link is missing its unlock key, so the saved fields stay sealed. Ask the owner
                for a fresh share link.
              </p>
            )}

            {key && !decrypted && (
              <p className="py-4 text-center text-sm font-medium text-white">Unlocking…</p>
            )}

            {decrypted && (
              <>
                {fields.length === 0 && (
                  <p className="py-2 text-sm font-medium text-white">
                    No saved fields were found for this item.
                  </p>
                )}
                {fields.map((field) => (
                  <FieldRow
                    key={`${field.label}-${field.value}`}
                    label={field.label}
                    value={field.value}
                    secret={field.secret}
                    link={field.link}
                  />
                ))}

                {decrypted.notes && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                        Notes
                      </p>
                      <CopyButton value={decrypted.notes} label="Notes" />
                    </div>
                    <MarkdownContent content={decrypted.notes} className="mt-1 text-sm" />
                  </div>
                )}

                {decrypted.customFields.length > 0 && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                        {isEnv ? 'Environment variables' : 'Custom fields'}
                      </p>
                      {isEnv && decrypted.customFields.length > 0 && (
                        <CopyButton
                          value={decrypted.customFields.map((pair) => `${pair.label}=`).join('\n')}
                          label="Variable names only"
                        />
                      )}
                      {envText && (
                        <CopyButton
                          value={envText}
                          label={isEnv ? 'Environment variables' : 'Custom fields'}
                        />
                      )}
                    </div>
                    <dl className="mt-2 flex flex-col gap-1.5">
                      {decrypted.customFields.map((pair) => (
                        <div
                          key={`${pair.label}-${pair.value}`}
                          className="flex items-start justify-between gap-3 rounded-xl bg-[var(--ob-surface)] px-3 py-2"
                        >
                          <dt className="font-mono text-[11px] font-bold text-white">{pair.label}</dt>
                          <dd className="min-w-0 break-all text-right font-mono text-[11px] text-white">
                            {pair.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </>
            )}

            <div className="mt-2 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                <ShieldCheck size={12} className="text-white" />
                Secured by Kylrix Vault
              </p>
              <span className="text-[10px] font-medium text-white">
                Updated {formatDateLabel(secret.updatedAt)}
              </span>
            </div>
          </div>
        </article>

        <div className="mx-auto mt-4 max-w-[480px]">
          <ObjectComments
            targetType="vault"
            targetId={secret.id}
            signedIn={signedIn}
            comments={comments}
          />
          <ReportSharedItem itemId={secret.id} onSuspended={() => setSuspendedLocally(true)} />
        </div>
      </div>
    </SharedPageShell>
  )
}
