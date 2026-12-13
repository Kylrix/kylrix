import { useEffect, useMemo, useState } from 'react'
import { Check, Clock, Copy, Globe, Shield } from 'lucide-react'
import { ObjectComments } from '../comments/ObjectComments'
import { Logo } from '../brand/Logo'
import { SignInButton } from '../auth/SignInButton'
import type { NoteComment } from '../../server/comments'
import type { PublicTotpSecret } from '../../server/vault'
import { decodeDekFragment, decryptWithDek, looksEncrypted } from '../../lib/vault-crypto'
import { generateTotp, secondsRemaining } from '../../lib/totp'

type TempParams = {
  seed: string
  start: number
  digits: number
  step: number
  algo: string
}

function parseTempParams(segment: string | undefined): TempParams | null {
  if (!segment) return null
  try {
    const json = atob(decodeDekFragment(segment))
    const parsed = JSON.parse(json) as Partial<TempParams>
    if (typeof parsed.seed !== 'string' || !parsed.seed) return null
    return {
      seed: parsed.seed,
      start: typeof parsed.start === 'number' ? parsed.start : Date.now(),
      digits: typeof parsed.digits === 'number' ? parsed.digits : 6,
      step: typeof parsed.step === 'number' ? parsed.step : 30,
      algo: typeof parsed.algo === 'string' ? parsed.algo : 'SHA1',
    }
  } catch {
    return null
  }
}

type Unlocked = {
  secret: string | null
  issuer: string | null
  accountName: string | null
}

async function unlockSeed(secret: PublicTotpSecret, key: string | null): Promise<Unlocked> {
  if (!key) return { secret: null, issuer: null, accountName: null }
  const dek = decodeDekFragment(key)
  const open = async (value: string | null): Promise<string | null> => {
    if (!value) return null
    if (!looksEncrypted(value)) return value
    return decryptWithDek(value, dek)
  }
  return {
    secret: await open(secret.encryptedSecret),
    issuer: await open(secret.issuer),
    accountName: await open(secret.accountName),
  }
}

export function PublicTotpView({
  secret,
  keySegments,
  signedIn,
  comments,
}: {
  secret: PublicTotpSecret | null
  keySegments?: string[]
  signedIn: boolean
  comments: NoteComment[]
}) {
  const tempParams = useMemo(
    () => (keySegments?.[0] === 'temp' ? parseTempParams(keySegments[1]) : null),
    [keySegments],
  )
  const isTemp = keySegments?.[0] === 'temp'
  const legacyKey = !isTemp ? keySegments?.[0] : undefined

  const [key, setKey] = useState<string | null>(legacyKey ?? null)
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '')
    if (hash) setKey(hash)
  }, [])

  useEffect(() => {
    if (!secret || isTemp) return
    let cancelled = false
    void unlockSeed(secret, key).then((next) => {
      if (!cancelled) setUnlocked(next)
    })
    return () => {
      cancelled = true
    }
  }, [secret, key, isTemp])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  const tempAlive = Boolean(tempParams && now - tempParams.start < 90_000)
  const tempSeconds = tempParams ? Math.max(0, Math.ceil((tempParams.start + 90_000 - now) / 1000)) : 0

  const seed = isTemp ? (tempParams?.seed ?? null) : (unlocked?.secret ?? null)
  const digits = isTemp ? (tempParams?.digits ?? 6) : (secret?.digits ?? 6)
  const step = isTemp ? (tempParams?.step ?? 30) : (secret?.period ?? 30)
  const algorithm = isTemp ? (tempParams?.algo ?? 'SHA1') : (secret?.algorithm ?? 'SHA1')
  const code = seed ? generateTotp(seed, { digits, step, algorithm }) : null
  const remaining = secondsRemaining(step, now)

  const title =
    (isTemp ? 'Temporary code' : unlocked?.issuer) ||
    secret?.account ||
    unlocked?.accountName ||
    'Authenticator'
  const subtitle = isTemp ? null : (unlocked?.accountName ?? null)

  const copy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code.replace(/\s/g, ''))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const unavailable = isTemp ? !tempParams || !tempAlive : !secret
  const needsKey = !isTemp && Boolean(secret) && !key

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          <SignInButton className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6 md:py-12">
        {unavailable ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <Shield size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              {isTemp ? 'This code link has expired' : 'This authenticator is not public'}
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              {isTemp
                ? 'Temporary links only work for 90 seconds. Ask the owner for a new one.'
                : 'The link may be expired, or the owner turned sharing off.'}
            </p>
          </div>
        ) : (
          <>
            <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center sm:p-8">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                <Globe size={10} />
                {isTemp ? 'Temporary code' : 'Shared authenticator'}
              </span>
              <h1 className="mt-1 break-words text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 break-words text-sm text-[var(--ob-text-muted)]">{subtitle}</p>
              )}

              {needsKey ? (
                <p className="mt-6 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs leading-5 text-[var(--ob-text-muted)]">
                  This link is missing its unlock key. Ask the owner for a fresh share link.
                </p>
              ) : (
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => void copy()}
                    className="inline-flex items-center gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-6 py-4 font-mono text-3xl font-semibold tracking-[0.18em] text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)]"
                  >
                    {code ? code.replace(/(\d{3})(?=\d)/g, '$1 ') : '--- ---'}
                    {copied ? <Check size={16} className="text-[var(--ob-success)]" /> : <Copy size={16} />}
                  </button>
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--ob-text-subtle)]">
                    <Clock size={12} />
                    {isTemp
                      ? `Link expires in ${tempSeconds}s`
                      : `Refreshes in ${remaining}s`}
                  </p>
                  <p className="mt-4 text-xs leading-5 text-[var(--ob-text-subtle)]">
                    Read-only view. Anyone with this link can see the code — the owner can stop
                    sharing at any time.
                  </p>
                </div>
              )}
            </article>

            {secret && (
              <ObjectComments
                targetType="totp"
                targetId={secret.id}
                signedIn={signedIn}
                comments={comments}
              />
            )}
          </>
        )}
      </main>
    </div>
  )
}
