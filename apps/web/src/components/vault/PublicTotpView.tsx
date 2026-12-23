import { useEffect, useLayoutEffect, useState } from 'react'
import { Check, Clock, Copy, Globe, Shield, ShieldCheck } from 'lucide-react'
import { ObjectComments } from '../comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../share/SharedPageShell'
import { SharedWorkspaceBar } from '../share/SharedWorkspaceBar'
import type { NoteComment } from '../../server/comments'
import { consumeTotpTempShare } from '../../server/vault'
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

const TEMP_SHARE_WINDOW_MS = 90_000
const tempShareCache = new Map<string, Promise<TempParams | null>>()

function loadTempParams(token: string): Promise<TempParams | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return Promise.resolve(null)
  const cached = tempShareCache.get(token)
  if (cached) return cached
  const pending = (async (): Promise<TempParams | null> => {
    try {
      const fragment = window.location.hash.replace(/^#/, '')
      if (!fragment) return null
      const share = await consumeTotpTempShare({ data: { token } })
      if (!share) return null
      const json = await decryptWithDek(share.ciphertext, decodeDekFragment(fragment))
      if (!json) return null
      const parsed = JSON.parse(json) as Partial<TempParams>
      if (typeof parsed.seed !== 'string' || !parsed.seed) return null
      const start = typeof parsed.start === 'number' ? parsed.start : 0
      if (!start || Date.now() - start > TEMP_SHARE_WINDOW_MS) return null
      return {
        seed: parsed.seed,
        start,
        digits: typeof parsed.digits === 'number' ? parsed.digits : 6,
        step: typeof parsed.step === 'number' ? parsed.step : 30,
        algo: typeof parsed.algo === 'string' ? parsed.algo : 'SHA1',
      }
    } catch {
      return null
    }
  })()
  tempShareCache.set(token, pending)
  return pending
}

type Unlocked = {
  secret: string | null
  issuer: string | null
  accountName: string | null
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

async function unlockSeed(secret: PublicTotpSecret, key: string | null): Promise<Unlocked> {
  const dek = key ? decodeDekFragment(key) : null
  const aad = secret.keyAad ?? undefined
  const open = async (value: string | null): Promise<string | null> => {
    if (!value) return null
    if (!looksEncrypted(value)) return value
    if (!dek) return null
    return decryptWithDek(value, dek, aad)
  }
  const [secretValue, issuer, accountName] = await Promise.all([
    open(secret.encryptedSecret),
    open(secret.issuer),
    open(secret.accountName),
  ])
  return { secret: secretValue, issuer, accountName }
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
  const isTemp = keySegments?.[0] === 'temp'
  const tempToken = isTemp ? keySegments.slice(1).join('/') : ''

  const [key, setKey] = useState<string | null>(null)
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null)
  const [tempParams, setTempParams] = useState<TempParams | null>(null)
  const [tempLoading, setTempLoading] = useState(isTemp)
  const [now, setNow] = useState(() => Date.now())
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!isTemp) return
    let cancelled = false
    setTempLoading(true)
    void loadTempParams(tempToken).then((params) => {
      if (cancelled) return
      setTempParams(params)
      setTempLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [isTemp, tempToken])

  useIsomorphicLayoutEffect(() => {
    if (!secret || isTemp) return
    let cancelled = false
    const run = async (activeKey: string | null) => {
      if (activeKey !== key) setKey(activeKey)
      const next = await unlockSeed(secret, activeKey)
      if (!cancelled) setUnlocked(next)
    }
    const initialKey =
      typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') || null : null
    void run(initialKey)
    const onHashChange = () => {
      void run(window.location.hash.replace(/^#/, '') || null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => {
      cancelled = true
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [secret, isTemp])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  const tempAlive = Boolean(tempParams && now - tempParams.start < TEMP_SHARE_WINDOW_MS)
  const tempSeconds = tempParams
    ? Math.max(0, Math.ceil((tempParams.start + TEMP_SHARE_WINDOW_MS - now) / 1000))
    : 0

  const seed = isTemp ? (tempParams?.seed ?? null) : (unlocked?.secret ?? null)
  const digits = isTemp ? (tempParams?.digits ?? 6) : (secret?.digits ?? 6)
  const step = isTemp ? (tempParams?.step ?? 30) : (secret?.period ?? 30)
  const algorithm = isTemp ? (tempParams?.algo ?? 'SHA1') : (secret?.algorithm ?? 'SHA1')
  const code = seed ? generateTotp(seed, { digits, step, algorithm }) : null
  const remaining = secondsRemaining(step, now)
  const urgent = remaining <= 5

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

  const unavailable = isTemp ? !tempLoading && (!tempParams || !tempAlive) : !secret
  const needsKey =
    !isTemp &&
    Boolean(
      secret &&
        !key &&
        (looksEncrypted(secret.encryptedSecret) ||
          looksEncrypted(secret.issuer) ||
          looksEncrypted(secret.accountName)),
    )

  if (isTemp && tempLoading) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<Clock size={22} />}
          title="Loading temporary code"
          description="Decrypting this one-time link in your browser."
        />
      </SharedPageShell>
    )
  }

  if (unavailable) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<Shield size={22} />}
          title={isTemp ? 'This code link has expired' : 'This authenticator is not public'}
          description={
            isTemp
              ? 'Temporary links only work for 90 seconds. Ask the owner for a new one.'
              : 'The link may be expired, or the owner turned sharing off.'
          }
        />
      </SharedPageShell>
    )
  }

  const radius = 20
  const circumference = 2 * Math.PI * radius
  const progress = Math.max(0, Math.min(1, remaining / step))
  const dashOffset = circumference * (1 - progress)
  const ringColor = urgent ? 'var(--ob-danger)' : 'var(--ob-primary)'

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-4 sm:px-6">
        <SharedWorkspaceBar
          objectType="smart code"
          signedIn={signedIn}
          itemData={{
            id: secret?.id,
            title,
            type: isTemp ? 'temporary' : 'totp',
            fields: subtitle ? [{ label: 'Account', value: subtitle }] : undefined,
          }}
        />

        <article className="mx-auto max-w-[400px] rounded-[20px] border border-white/[0.08] bg-[var(--ob-surface)] p-6 text-center shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)] sm:p-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-white/20 bg-[var(--ob-canvas)] text-white">
            <Shield size={22} />
          </span>
          <p className="mt-4 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
            <Globe size={10} />
            {isTemp ? 'Temporary code' : 'Shared authenticator'}
          </p>
          <h1 className="mt-1 break-words text-xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 break-words text-xs font-medium text-white">{subtitle}</p>
          )}

          {needsKey ? (
            <p className="mt-5 rounded-2xl border border-white/15 bg-[var(--ob-canvas)] px-4 py-3 text-xs leading-5 text-white">
              This link is missing its unlock key. Ask the owner for a fresh share link.
            </p>
          ) : (
            <div className="mt-6">
              <button
                type="button"
                onClick={() => void copy()}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-[var(--ob-canvas)] px-4 py-4 font-mono text-[36px] font-bold leading-none tracking-[0.12em] text-white transition-colors hover:border-[#6366F1]/60"
              >
                {code ? code.replace(/(\d{3})(?=\d)/g, '$1 ') : '--- ---'}
                {copied ? (
                  <Check size={18} className="shrink-0 text-white" />
                ) : (
                  <Copy size={18} className="shrink-0 text-white" />
                )}
              </button>

              <div className="mt-5 flex items-center justify-center gap-3">
                <span className="relative flex h-12 w-12 items-center justify-center">
                  <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90">
                    <circle
                      cx="24"
                      cy="24"
                      r={radius}
                      fill="none"
                      style={{ stroke: 'rgba(var(--ob-ink-rgb), 0.12)' }}
                      strokeWidth="3"
                    />
                    <circle
                      cx="24"
                      cy="24"
                      r={radius}
                      fill="none"
                      style={{ stroke: ringColor }}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      className="transition-[stroke-dashoffset] duration-500 ease-linear"
                    />
                  </svg>
                  <span
                    className="absolute font-mono text-xs font-bold"
                    style={{ color: ringColor }}
                  >
                    {isTemp ? tempSeconds : remaining}
                  </span>
                </span>
                <div className="text-left">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Clock size={12} />
                    {isTemp ? 'Temporary access' : 'Refreshes automatically'}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-white">
                    {isTemp
                      ? `This link expires in ${tempSeconds}s`
                      : `New code in ${remaining}s`}
                  </p>
                </div>
              </div>

              {isTemp && (
                <span className="mt-4 inline-flex items-center rounded-full border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                  Temporary link
                </span>
              )}
            </div>
          )}

          <p className="mt-5 flex items-center justify-center gap-1.5 border-t border-white/[0.08] pt-4 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
            <ShieldCheck size={12} className="text-white" />
            Secured by Kylrix Vault
          </p>
        </article>

        {!isTemp && secret && (
          <div className="mx-auto mt-4 max-w-[400px]">
            <ObjectComments
              targetType="totp"
              targetId={secret.id}
              signedIn={signedIn}
              comments={comments}
            />
          </div>
        )}
      </div>
    </SharedPageShell>
  )
}
