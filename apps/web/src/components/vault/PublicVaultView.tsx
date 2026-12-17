import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Globe,
  Lock,
  Shield,
  ShieldCheck,
} from 'lucide-react'
import { ObjectComments } from '../comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../share/SharedPageShell'
import { SharedWorkspaceBar } from '../share/SharedWorkspaceBar'
import type { NoteComment } from '../../server/comments'
import type { PublicVaultSecret } from '../../server/vault'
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
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10 ${className}`}
    >
      {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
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
    <div className="rounded-2xl border border-white/[0.08] bg-[#161412] px-4 py-3">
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
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10"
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
          className="mt-1 inline-flex items-center gap-1 break-all text-sm font-semibold text-[#6366F1] hover:underline"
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

export function PublicVaultView({
  secret,
  legacyKey,
  signedIn,
  comments,
}: {
  secret: PublicVaultSecret | null
  legacyKey?: string
  signedIn: boolean
  comments: NoteComment[]
}) {
  const [key, setKey] = useState<string | null>(legacyKey ?? null)
  const [decrypted, setDecrypted] = useState<Decrypted | null>(null)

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

        <article className="mx-auto max-w-[480px] overflow-hidden rounded-[22px] border border-white/[0.08] bg-black shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)]">
          <div className="border-b border-white/[0.08] p-5 sm:p-6">
            <div className="flex items-center gap-3.5">
              <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl border-2 border-white/20 bg-[#161412] text-lg font-black text-[#10B981] [font-family:var(--font-display)]">
                {isEnv ? <Lock size={22} /> : initial}
              </span>
              <div className="min-w-0 flex-1">
                <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#10B981]">
                  <Globe size={10} />
                  {typeLabel}
                </p>
                <h1 className="mt-1 break-words text-xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)]">
                  {displayName}
                </h1>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-3.5 py-3">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#F59E0B]" />
              <p className="text-xs font-medium leading-5 text-white">
                Anyone with this link can view these credentials. The owner can stop sharing at any
                time.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 p-5 sm:p-6">
            {!key && (
              <p className="rounded-2xl border border-white/15 bg-[#161412] px-4 py-3 text-xs leading-5 text-white">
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
                  <div className="rounded-2xl border border-white/[0.08] bg-[#161412] px-4 py-3">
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
                  <div className="rounded-2xl border border-white/[0.08] bg-[#161412] px-4 py-3">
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
                          className="flex items-start justify-between gap-3 rounded-xl bg-black px-3 py-2"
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
                <ShieldCheck size={12} className="text-[#10B981]" />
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
        </div>
      </div>
    </SharedPageShell>
  )
}
