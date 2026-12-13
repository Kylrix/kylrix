import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Eye, EyeOff, ExternalLink, Globe, Shield } from 'lucide-react'
import { ObjectComments } from '../comments/ObjectComments'
import { Logo } from '../brand/Logo'
import { SignInButton } from '../auth/SignInButton'
import type { NoteComment } from '../../server/comments'
import type { PublicVaultSecret } from '../../server/vault'
import {
  decodeDekFragment,
  decryptWithDek,
  looksEncrypted,
} from '../../lib/vault-crypto'

function customFieldPairs(raw: string | null): { label: string; value: string }[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.entries(parsed as Record<string, unknown>)
        .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
        .map(([label, value]) => ({ label, value: String(value) }))
    }
  } catch {
    return [{ label: 'Custom fields', value: raw }]
  }
  return []
}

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
    const plain = await decryptWithDek(value, dek)
    return plain
  }
  const name = looksEncrypted(secret.name)
    ? (await open(secret.name)) ?? fallbackName
    : secret.name || 'Shared item'
  const customRaw = await open(secret.customFields)
  return {
    name,
    username: await open(secret.username),
    password: await open(secret.password),
    url: await open(secret.url),
    notes: await open(secret.notes),
    customFields: customFieldPairs(customRaw),
    cardNumber: await open(secret.cardNumber),
    cardholderName: await open(secret.cardholderName),
    cardExpiry: await open(secret.cardExpiry),
    cardCVV: await open(secret.cardCVV),
    cardPIN: await open(secret.cardPIN),
  }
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
    <div className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
          {label}
        </p>
        {link ? (
          <a
            href={value}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-0.5 inline-flex items-center gap-1 break-all text-sm text-[var(--ob-primary)] hover:underline"
          >
            {value}
            <ExternalLink size={11} className="shrink-0" />
          </a>
        ) : (
          <p className="mt-0.5 break-words font-mono text-sm text-[var(--ob-text)]">
            {shown ? value : '••••••••••••'}
          </p>
        )}
      </div>
      {secret && (
        <button
          type="button"
          aria-label={shown ? `Hide ${label}` : `Show ${label}`}
          onClick={() => setShown((prev) => !prev)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
        >
          {shown ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      )}
      <button
        type="button"
        aria-label={`Copy ${label}`}
        onClick={() => void copy()}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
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

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '')
    if (hash) setKey(hash)
  }, [])

  useEffect(() => {
    if (!secret) return
    let cancelled = false
    void decryptSecret(secret, key).then((next) => {
      if (!cancelled) setDecrypted(next)
    })
    return () => {
      cancelled = true
    }
  }, [secret, key])

  const fields = useMemo(() => {
    if (!decrypted) return []
    const rows: { label: string; value: string; secret?: boolean; link?: boolean }[] = []
    if (decrypted.username) rows.push({ label: 'Username', value: decrypted.username })
    if (decrypted.password) rows.push({ label: 'Password', value: decrypted.password, secret: true })
    if (decrypted.url) rows.push({ label: 'Link', value: decrypted.url, link: true })
    if (decrypted.cardNumber)
      rows.push({ label: 'Card number', value: decrypted.cardNumber, secret: true })
    if (decrypted.cardholderName)
      rows.push({ label: 'Cardholder', value: decrypted.cardholderName })
    if (decrypted.cardExpiry) rows.push({ label: 'Expiry', value: decrypted.cardExpiry })
    if (decrypted.cardCVV) rows.push({ label: 'CVV', value: decrypted.cardCVV, secret: true })
    if (decrypted.cardPIN) rows.push({ label: 'PIN', value: decrypted.cardPIN, secret: true })
    for (const pair of decrypted.customFields) {
      rows.push({ label: pair.label, value: pair.value })
    }
    return rows
  }, [decrypted])

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          <SignInButton className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 md:py-12">
        {!secret ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <Shield size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This item is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The link may be expired, or the owner turned sharing off.
            </p>
          </div>
        ) : (
          <>
            <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-primary)]">
                  <Shield size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                    <Globe size={10} />
                    Shared {secret.itemType}
                  </span>
                  <h1 className="mt-0.5 break-words text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                    {decrypted?.name ?? 'Shared item'}
                  </h1>
                </div>
              </div>

              {!key && (
                <p className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs leading-5 text-[var(--ob-text-muted)]">
                  This link is missing its unlock key, so the saved fields stay sealed. Ask the
                  owner for a fresh share link.
                </p>
              )}

              {key && !decrypted && (
                <p className="mt-4 text-sm text-[var(--ob-text-muted)]">Unlocking…</p>
              )}

              {decrypted && (
                <div className="mt-4 flex flex-col gap-2">
                  {fields.length === 0 ? (
                    <p className="text-sm text-[var(--ob-text-muted)]">
                      No saved fields were found for this item.
                    </p>
                  ) : (
                    fields.map((field) => (
                      <FieldRow
                        key={`${field.label}-${field.value}`}
                        label={field.label}
                        value={field.value}
                        secret={field.secret}
                        link={field.link}
                      />
                    ))
                  )}
                  {decrypted.notes && (
                    <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                        Notes
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ob-text)]">
                        {decrypted.notes}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </article>

            <p className="mt-6 text-xs leading-5 text-[var(--ob-text-subtle)]">
              Read-only view. Anyone with this link can open it — the owner can stop sharing at any
              time.
            </p>

            <ObjectComments
              targetType="vault"
              targetId={secret.id}
              signedIn={signedIn}
              comments={comments}
            />
          </>
        )}
      </main>
    </div>
  )
}
