import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Check, Copy, Lock, ShieldCheck } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { VaultUnlock } from '../components/vault/VaultUnlock'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel } from '../lib/format'
import type { UnsealedVaultItem } from '../lib/vault-crypto'
import { unsealFields } from '../lib/vault-crypto'
import { generateTotp, secondsRemaining } from '../lib/totp'
import { getCurrentSession } from '../server/session'
import type { TotpSecretRow } from '../server/vault'
import { getTotpSecrets, getVaultKeychain } from '../server/vault'

export const Route = createFileRoute('/_app/vault/totp')({
  loader: async () => {
    const user = await getCurrentSession()
    const [keychain, items] = user
      ? await Promise.all([getVaultKeychain(), getTotpSecrets()])
      : [[], []]
    return { signedIn: Boolean(user), keychain, items }
  },
  component: TotpPage,
})

const TOTP_FIELDS = ['issuer', 'accountName', 'secretKey', 'url'] as const

function TotpCard({
  item,
  fields,
  now,
}: {
  item: TotpSecretRow
  fields: UnsealedVaultItem | undefined
  now: number
}) {
  const [copied, setCopied] = useState(false)

  const secret = fields?.secretKey ?? null
  const readable = Boolean(secret) && secret !== item.encryptedSecret
  const code = readable
    ? generateTotp(secret, {
        step: item.period,
        digits: item.digits,
        algorithm: item.algorithm,
        timestamp: now,
      })
    : null
  const remaining = secondsRemaining(item.period, now)
  const progress = Math.round((remaining / item.period) * 100)

  const copy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <li className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
          <ShieldCheck size={14} className={readable ? 'text-[var(--ob-primary)]' : undefined} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
            {fields?.issuer || (readable ? 'Authenticator' : 'Encrypted authenticator')}
          </p>
          <p className="truncate text-xs text-[var(--ob-text-muted)]">
            {fields?.accountName || `Added ${formatDateLabel(item.createdAt)}`}
          </p>
        </div>
        {code ? (
          <div className="flex items-center gap-2">
            <span className="font-mono text-lg font-semibold tracking-[0.18em] text-[var(--ob-text-strong)]">
              {code.slice(0, Math.ceil(code.length / 2))} {code.slice(Math.ceil(code.length / 2))}
            </span>
            <button
              type="button"
              onClick={() => void copy()}
              aria-label="Copy code"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              {copied ? <Check size={14} className="text-[var(--ob-success)]" /> : <Copy size={14} />}
            </button>
          </div>
        ) : (
          <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
            {fields ? 'Unreadable' : 'Locked'}
          </span>
        )}
      </div>
      {code && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--ob-chip)]">
            <div
              className="h-full rounded-full bg-[var(--ob-primary)] transition-[width] duration-1000 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="w-8 shrink-0 text-right text-[10px] font-medium text-[var(--ob-text-subtle)]">
            {remaining}s
          </span>
        </div>
      )}
    </li>
  )
}

function TotpPage() {
  const { signedIn, keychain, items } = Route.useLoaderData()
  const { active } = useWorkspace()
  const [mek, setMek] = useState<Uint8Array<ArrayBuffer> | null>(null)
  const [unsealed, setUnsealed] = useState<Record<string, UnsealedVaultItem | undefined>>({})
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!mek) {
      setUnsealed({})
      return
    }
    let cancelled = false
    const run = async () => {
      const entries = await Promise.all(
        items.map(async (item) => {
          const fields = await unsealFields(
            { ...item, secretKey: item.encryptedSecret },
            TOTP_FIELDS,
            mek,
          )
          return [item.id, fields] as const
        }),
      )
      if (!cancelled) setUnsealed(Object.fromEntries(entries))
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [mek, items])

  useEffect(() => {
    if (!mek) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [mek])

  const unlocked = Boolean(mek)
  const lock = () => {
    setMek(null)
    setUnsealed({})
  }

  const codes = useMemo(
    () => items.map((item) => ({ item, fields: unsealed[item.id] })),
    [items, unsealed],
  )

  return (
    <>
      <PageHeader
        title="TOTPs"
        description={
          unlocked
            ? 'Codes are generated on this device. Lock when you are done.'
            : 'Codes are generated on this device, never on a server. Unlock to start.'
        }
        action={
          unlocked ? (
            <button
              type="button"
              onClick={lock}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Lock size={15} />
              Lock
            </button>
          ) : undefined
        }
      />

      {active && (
        <p className="mb-4 text-xs text-[var(--ob-text-subtle)]">
          Authenticators are personal and not shared into workspaces.
        </p>
      )}

      {!signedIn ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="Sign in to see your authenticators"
          description="TOTP entries belong to your account and are decrypted only on your devices."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="No authenticators yet"
          description="TOTP entries you add in a Kylrix app will appear here with live codes."
        />
      ) : (
        <>
          {!unlocked && (
            <div className="mb-4">
              <VaultUnlock keychain={keychain} onUnlock={setMek} />
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {codes.map(({ item, fields }) => (
              <TotpCard key={item.id} item={item} fields={fields} now={now} />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
