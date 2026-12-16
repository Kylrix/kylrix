import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { readCacheSync, writeCache } from '../../lib/offline/store'
import type { ActiveSession } from '../../server/security'
import {
  changeAccountPassword,
  getAccountPasswordSyncStatus,
  listActiveSessions,
  revokeActiveSession,
  revokeOtherSessions,
} from '../../server/security'
import type { AccountPasswordSyncStatus } from '../../server/security'
import { useVaultSession } from '../vault/VaultSession'
import { bytesToBase64 } from '../../lib/vault-crypto'
import {
  disableManagedConvenience,
  enableManagedConvenience,
} from '../../server/vault-security'
import type { PasskeySummary } from '../../lib/passkey-webauthn-options'
import { passkeyDeviceKind, passkeyUseLabels } from '../../lib/passkey-webauthn-options'
import {
  performPasskeyRegistration,
  removeCachedPasskeySeed,
} from '../../lib/passkey-client'
import { isWebAuthnSupported } from '../../lib/webauthn-utils'
import {
  deletePasskey,
  getPasskeyRegisterFallbackSeed,
  listPasskeys,
  registerPasskey,
  updatePasskey,
} from '../../server/passkeys'
import { SettingsSwitch } from './SidebarChoiceField'
import type { MfaFactors } from '../../lib/mfa'
import { listCurrentMfaFactors, refreshAuthSession } from '../../lib/mfa'
import { TwoFactorSidebar } from './TwoFactorSidebar'

const INPUT_CLASS =
  'h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

const SMALL_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50'

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40'

const SECURITY_SURFACES = {
  surface: 'rounded-[26px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
  panel: 'rounded-[22px] border border-[var(--ob-border-mid)] bg-[var(--ob-panel)]',
  raised: 'rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface-raised)]',
  inset: 'rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface-alt)]',
  featured: 'rounded-[26px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-panel)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
} as const

type SecurityCardVariant = keyof typeof SECURITY_SURFACES

function SecurityCard({
  children,
  className = '',
  variant = 'surface',
}: {
  children: React.ReactNode
  className?: string
  variant?: SecurityCardVariant
}) {
  return (
    <section className={`${SECURITY_SURFACES[variant]} p-5 md:p-6 ${className}`}>{children}</section>
  )
}

const SECURITY_TONES: Record<string, string> = {
  indigo: 'var(--ob-tone-indigo)',
  emerald: 'var(--ob-tone-emerald)',
  amber: 'var(--ob-tone-amber)',
  rose: 'var(--ob-tone-rose)',
  sky: 'var(--ob-tone-sky)',
  violet: 'var(--ob-tone-violet)',
  teal: 'var(--ob-tone-teal)',
  orange: 'var(--ob-tone-orange)',
  red: 'var(--ob-tone-red)',
}

function SecurityHeading({
  icon: Icon,
  title,
  description,
  action,
  tone = 'indigo',
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  tone?: keyof typeof SECURITY_TONES
}) {
  const accent = SECURITY_TONES[tone] ?? SECURITY_TONES.indigo
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
          style={{
            color: `var(--ob-tone-${tone === 'indigo' ? 'indigo-soft' : tone})`,
            backgroundColor: `color-mix(in srgb, ${accent} 14%, var(--ob-surface))`,
            borderColor: `color-mix(in srgb, ${accent} 32%, transparent)`,
          }}
        >
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">{description}</p>
          )}
        </div>
      </div>
      {action}
    </div>
  )
}

function RefreshButton({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={refreshing}
      aria-label="Refresh"
      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
    >
      <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
    </button>
  )
}

function StatusPill({ tone, children }: { tone: 'ok' | 'muted' | 'off'; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${
        tone === 'ok'
          ? 'border-[var(--ob-success)]/25 bg-[var(--ob-success)]/10 text-[var(--ob-success)]'
          : tone === 'off'
            ? 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-subtle)]'
            : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)]'
      }`}
    >
      {children}
    </span>
  )
}

function VaultCard() {
  const {
    isUnlocked,
    lock,
    status,
    keychain,
    refreshStatus,
    refreshKeychain,
    ensureVaultReadyForUse,
    requestSudo,
  } = useVaultSession()
  const [busy, setBusy] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = async () => {
    setRefreshing(true)
    setError(null)
    try {
      await Promise.all([refreshStatus(), refreshKeychain()])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not refresh vault status')
    } finally {
      setRefreshing(false)
    }
  }

  const unlockVault = async () => {
    if (busy) return
    setBusy('unlock')
    setError(null)
    setNotice(null)
    try {
      const mek = await ensureVaultReadyForUse()
      if (mek) {
        setNotice('Vault unlocked.')
        void refreshStatus()
        return
      }
      setBusy(null)
      requestSudo({
        intent: 'unlock',
        reason: 'Unlock your vault',
        onSuccess: () => {
          setNotice('Vault unlocked.')
          void refreshStatus()
          void refreshKeychain()
        },
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not unlock your vault')
    } finally {
      setBusy(null)
    }
  }

  const openMasterPasswordFlow = (intent: 'setup' | 'change-masterpass') => {
    setError(null)
    setNotice(null)
    requestSudo({
      intent,
      reason:
        intent === 'setup' ? 'Set up your master password' : 'Change your master password',
      onSuccess: () => {
        setNotice(
          intent === 'setup' ? 'Master password set up.' : 'Master password updated.',
        )
        void refreshStatus()
        void refreshKeychain()
      },
    })
  }

  const hasPersonal = Boolean(status?.personalKeychain)
  const managedOn = Boolean(status?.enabled)
  const hasAnyUnlock = Boolean(status?.enabled || status?.personalKeychain || status?.legacy)
  const passwordMethods = keychain.filter((entry) => entry.type === 'password').length
  const passkeyMethods = keychain.filter((entry) => entry.type === 'passkey').length

  return (
    <SecurityCard variant="featured">
      <SecurityHeading
        tone="indigo"
        icon={KeyRound}
        title="Vault & master password"
        description="Your vault key is created and unlocked on this device. Encrypted items can sync, but only you can open them."
        action={<RefreshButton refreshing={refreshing} onRefresh={() => void refresh()} />}
      />

      <div className="mt-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {status === null ? (
            <StatusPill tone="muted">Checking status…</StatusPill>
          ) : (
            <>
              <StatusPill tone={isUnlocked ? 'ok' : 'muted'}>
                {isUnlocked ? 'Unlocked here' : 'Locked'}
              </StatusPill>
              <StatusPill tone={hasPersonal ? 'ok' : 'off'}>
                {hasPersonal ? 'Personal keychain' : 'No personal keychain'}
              </StatusPill>
              <StatusPill tone={managedOn ? 'ok' : 'off'}>
                {managedOn ? 'Managed unlock on' : 'Managed unlock off'}
              </StatusPill>
            </>
          )}
        </div>

        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
            {status === null
              ? 'Checking how your vault is protected…'
              : !hasAnyUnlock
                ? 'Your vault has not been set up yet. Set up a master password to start using encrypted items.'
                : isUnlocked
                  ? 'Your vault is open in this browser. Lock it when you step away from this device.'
                  : hasPersonal
                    ? 'Your vault is locked. Unlock it with your master password or a passkey.'
                    : 'Your vault is locked and currently uses managed unlock. Set up a master password or passkey to take full ownership.'}
          </p>
          {hasAnyUnlock && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--ob-text-subtle)]">
              <span>
                Master password{passwordMethods === 1 ? '' : 's'}: {passwordMethods}
              </span>
              <span>
                Passkey unlock{passkeyMethods === 1 ? '' : 's'}: {passkeyMethods}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {isUnlocked ? (
            <button
              type="button"
              onClick={() => {
                lock()
                setNotice('Vault locked on this device.')
              }}
              className={SMALL_BUTTON}
            >
              <Lock size={14} />
              Lock vault
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void unlockVault()}
              disabled={busy === 'unlock' || status === null}
              className={PRIMARY_BUTTON}
            >
              {busy === 'unlock' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Unlock size={14} />
              )}
              {busy === 'unlock' ? 'Unlocking…' : 'Unlock vault'}
            </button>
          )}

          {hasPersonal ? (
            <button
              type="button"
              onClick={() => openMasterPasswordFlow('change-masterpass')}
              className={SMALL_BUTTON}
            >
              <KeyRound size={14} />
              Change master password
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openMasterPasswordFlow('setup')}
              className={SMALL_BUTTON}
            >
              <KeyRound size={14} />
              Set up master password
            </button>
          )}

          <Link to="/vault" className={SMALL_BUTTON}>
            Open vault
          </Link>
          <Link to="/codes" className={SMALL_BUTTON}>
            Open auth codes
          </Link>
        </div>

        {notice && <p className="text-xs font-medium text-[var(--ob-success)]">{notice}</p>}
        {error && <p className="text-xs font-medium text-[var(--ob-danger)]">{error}</p>}
      </div>
    </SecurityCard>
  )
}

function ManagedUnlockCard() {
  const { status, refreshStatus, requestSudo, mek, ensureVaultReadyForUse } = useVaultSession()
  const [busy, setBusy] = useState(false)
  const [confirmDisable, setConfirmDisable] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const enabled = Boolean(status?.enabled)
  const managedOnly = enabled && !status?.personalKeychain
  const hasManagedCopy = Boolean(status?.managed || status?.legacy)

  const commitEnable = async (mekBytes: Uint8Array<ArrayBuffer>) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await enableManagedConvenience({
        data: { rawUserMekBase64: bytesToBase64(mekBytes) },
      })
      await refreshStatus()
      setNotice('Managed unlock enabled.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not enable managed unlock')
    } finally {
      setBusy(false)
    }
  }

  const enableManaged = async () => {
    if (busy) return
    setError(null)
    setNotice(null)
    let mekBytes: Uint8Array<ArrayBuffer> | null = mek
    if (!mekBytes) {
      try {
        mekBytes = await ensureVaultReadyForUse()
      } catch {
        mekBytes = null
      }
    }
    if (mekBytes) {
      await commitEnable(mekBytes)
      return
    }
    setBusy(true)
    requestSudo({
      intent: 'unlock',
      reason: 'Unlock your vault to turn on managed unlock',
      onSuccess: () => {
        void (async () => {
          let latest: Uint8Array<ArrayBuffer> | null = mek
          try {
            latest = await ensureVaultReadyForUse()
          } catch {
            latest = null
          }
          if (!latest) {
            setBusy(false)
            setError('Unlock your vault to enable managed unlock.')
            return
          }
          await commitEnable(latest)
        })()
      },
      onCancel: () => setBusy(false),
    })
  }

  const disableManaged = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await disableManagedConvenience({ data: {} })
      setConfirmDisable(false)
      await refreshStatus()
      setNotice('Managed unlock turned off.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not turn off managed unlock')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SecurityCard variant="panel">
      <SecurityHeading
        tone="emerald"
        icon={ShieldCheck}
        title="Managed unlock"
        description="Stores a sealed copy of your vault key so CLI commands, background agents, and recovery can work without password prompts."
        action={
          status === null ? (
            <StatusPill tone="muted">Checking…</StatusPill>
          ) : (
            <StatusPill tone={enabled ? 'ok' : 'off'}>
              {enabled ? 'On' : 'Off'}
            </StatusPill>
          )
        }
      />

      <div className="mt-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
              {enabled ? 'Managed unlock is active' : 'Managed unlock is off'}
            </p>
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
              {status === null
                ? 'Checking managed unlock status…'
                : managedOnly
                  ? 'This is currently your only way to open the vault. Set up a master password or passkey before turning it off.'
                  : enabled
                    ? 'Your vault data stays encrypted. Only key recovery is delegated to Kylrix. Turn this off for strict self-custody — you will enter your master password for every operation.'
                    : 'There is no managed copy of your key. Every vault, CLI, and agent operation requires your master password.'}
            </p>
          </div>
          <SettingsSwitch
            checked={enabled}
            disabled={busy || status === null || managedOnly}
            label="Managed unlock"
            onChange={(next) => {
              setError(null)
              setNotice(null)
              if (next) {
                void enableManaged()
              } else {
                setConfirmDisable(true)
              }
            }}
          />
        </div>

        {managedOnly && (
          <p className="flex items-start gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2.5 text-xs leading-5 text-[var(--ob-text-muted)]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--ob-tone-amber)]" />
            Set up a master password or add a passkey above to take ownership, then you can turn off
            managed unlock.
          </p>
        )}

        {confirmDisable && (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--ob-danger)]/25 bg-[var(--ob-canvas)] px-3.5 py-3">
            <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
              Turn off managed unlock? This deletes the managed copy of your vault key. You will
              need your master password for every vault operation — including CLI and background
              agents — and Kylrix will not be able to recover it for you.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void disableManaged()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/40 px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-40"
              >
                {busy && <Loader2 size={13} className="animate-spin" />}
                {busy ? 'Turning off…' : 'Yes, turn off managed unlock'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDisable(false)}
                disabled={busy}
                className={SMALL_BUTTON}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {enabled && hasManagedCopy && (
          <p className="text-[11px] leading-5 text-[var(--ob-text-subtle)]">
            A sealed managed copy of your key is available to this account.
          </p>
        )}
        {notice && <p className="text-xs font-medium text-[var(--ob-success)]">{notice}</p>}
        {error && <p className="text-xs font-medium text-[var(--ob-danger)]">{error}</p>}
      </div>
    </SecurityCard>
  )
}

function AccountPasswordCard() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<AccountPasswordSyncStatus | null>(null)

  const loadSyncStatus = async () => {
    try {
      const nextStatus = await getAccountPasswordSyncStatus()
      setSyncStatus(nextStatus)
    } catch {
      setSyncStatus(null)
    }
  }

  useEffect(() => {
    void loadSyncStatus()
  }, [])

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)
    if (next.length < 8) {
      setError('New password must be at least 8 characters')
      return
    }
    if (next !== confirm) {
      setError('New passwords do not match')
      return
    }
    setBusy(true)
    try {
      await changeAccountPassword({ data: { currentPassword: current, newPassword: next } })
      setCurrent('')
      setNext('')
      setConfirm('')
      setNotice('Password updated. Other devices were signed out.')
      void loadSyncStatus()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not change your password')
    } finally {
      setBusy(false)
    }
  }

  const syncMessage =
    syncStatus === null
      ? 'Checking how your sign-in password relates to your vault…'
      : !syncStatus.hasVault
        ? 'Your vault is not set up yet. Set up vault protection above to keep your secrets encrypted on this device.'
        : syncStatus.synced
          ? 'Your sign-in password and vault master password are linked.'
          : 'Your sign-in password and vault master password are managed separately.'

  return (
    <SecurityCard variant="surface">
      <SecurityHeading
        tone="amber"
        icon={Lock}
        title="Account password"
        description="The password you use to sign in to Kylrix on the web and in apps."
      />

      <div className="mt-5 flex flex-col gap-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
            <KeyRound size={14} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--ob-text-strong)]">Password & vault</p>
            <p className="mt-0.5 text-xs leading-5 text-[var(--ob-text-muted)]">{syncMessage}</p>
          </div>
        </div>

        <form onSubmit={(event) => void changePassword(event)} className="flex flex-col gap-3">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="password"
              value={current}
              onChange={(event) => {
                setCurrent(event.target.value)
                setNotice(null)
              }}
              placeholder="Current password"
              autoComplete="current-password"
              className={INPUT_CLASS}
            />
            <input
              type="password"
              value={next}
              onChange={(event) => {
                setNext(event.target.value)
                setNotice(null)
              }}
              placeholder="New password"
              autoComplete="new-password"
              className={INPUT_CLASS}
            />
            <input
              type="password"
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value)
                setNotice(null)
              }}
              placeholder="Confirm new password"
              autoComplete="new-password"
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy || !current || !next || !confirm}
              className={PRIMARY_BUTTON}
            >
              {busy && <Loader2 size={13} className="animate-spin" />}
              {busy ? 'Updating…' : 'Update password'}
            </button>
            <span className="text-[11px] text-[var(--ob-text-subtle)]">
              Changing your password signs out other devices.
            </span>
          </div>
          {notice && <p className="text-xs font-medium text-[var(--ob-success)]">{notice}</p>}
          {error && <p className="text-xs font-medium text-[var(--ob-danger)]">{error}</p>}
        </form>
      </div>
    </SecurityCard>
  )
}

function isPasskeyPromptCancelled(error: unknown): boolean {
  if (
    error instanceof DOMException &&
    (error.name === 'AbortError' || error.name === 'NotAllowedError')
  ) {
    return true
  }
  const record = error as { name?: unknown; message?: unknown } | null
  const text = [record?.name, record?.message]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .toLowerCase()
  return /cancel|not allowed|notallowed|dismiss|abort|not completed/.test(text)
}

function PasskeysCard({ userId }: { userId: string }) {
  const { ensureVaultReadyForUse, requestSudo, refreshKeychain } = useVaultSession()

  const passkeysCacheKey = `settings_passkeys_${userId}`
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(
    () => readCacheSync<PasskeySummary>(passkeysCacheKey)?.items ?? null,
  )
  const [passkeysRefresh, setPasskeysRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [passkeyFormOpen, setPasskeyFormOpen] = useState(false)
  const [passkeyName, setPasskeyName] = useState('')
  const [passkeyUseForLogin, setPasskeyUseForLogin] = useState(true)
  const [passkeyBusy, setPasskeyBusy] = useState<string | null>(null)
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const [editingPasskeyId, setEditingPasskeyId] = useState<string | null>(null)
  const [editingPasskeyName, setEditingPasskeyName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [confirmDisableLoginId, setConfirmDisableLoginId] = useState<string | null>(null)
  const [webAuthnSupported, setWebAuthnSupported] = useState(true)

  useEffect(() => {
    setWebAuthnSupported(isWebAuthnSupported())
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listPasskeys()
        if (!cancelled) {
          setPasskeys(rows)
          void writeCache(passkeysCacheKey, rows).catch(() => undefined)
        }
      } catch {
        if (!cancelled) {
          setPasskeys((previous) => previous ?? [])
          setPasskeyError('Could not load your passkeys.')
        }
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [passkeysRefresh, passkeysCacheKey])

  const ensureVaultUnlocked = async (
    reason: string,
    run: (mekBytes: Uint8Array<ArrayBuffer>) => Promise<void> | void,
  ) => {
    let activeMek: Uint8Array<ArrayBuffer> | null = null
    try {
      activeMek = await ensureVaultReadyForUse()
    } catch {
      activeMek = null
    }
    if (activeMek) {
      await run(activeMek)
      return
    }
    requestSudo({
      reason,
      onSuccess: () => {
        void (async () => {
          let latestMek: Uint8Array<ArrayBuffer> | null = null
          try {
            latestMek = await ensureVaultReadyForUse()
          } catch {
            latestMek = null
          }
          if (!latestMek) {
            setPasskeyBusy(null)
            setPasskeyError('Unlock your vault to continue.')
            return
          }
          await run(latestMek)
        })()
      },
      onCancel: () => {
        setPasskeyBusy(null)
      },
    })
  }

  const togglePasskeyForm = () => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    if (!passkeyFormOpen && !passkeyName.trim()) setPasskeyName('This device')
    setPasskeyFormOpen((open) => !open)
  }

  const submitAddPasskey = async () => {
    if (passkeyBusy) return
    const name = passkeyName.trim()
    if (!name) {
      setPasskeyError('Give your passkey a name.')
      return
    }
    if (!webAuthnSupported) {
      setPasskeyError('Passkeys are not supported in this browser.')
      return
    }
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy('add')

    const complete = async (mekBytes: Uint8Array<ArrayBuffer>) => {
      try {
        const registration = await performPasskeyRegistration({
          userId,
          name,
          useForLogin: passkeyUseForLogin,
          mek: mekBytes,
          fetchFallbackSeed: async (credentialId) => {
            const response = await getPasskeyRegisterFallbackSeed({
              data: { credentialId },
            }).catch(() => null)
            return response && response.success && typeof response.seed === 'string'
              ? response.seed
              : null
          },
        })
        await registerPasskey({
          data: {
            registrationResponse: registration.registrationResponse,
            expectedChallenge: registration.expectedChallenge,
            hostname: window.location.hostname,
            hostHeader: window.location.host,
            name,
            useForLogin: passkeyUseForLogin,
            wrappedKey: registration.wrappedKey,
            prf: registration.prfEnabled,
          },
        })
        await refreshKeychain().catch(() => [])
        setPasskeyFormOpen(false)
        setPasskeyName('')
        setPasskeyUseForLogin(true)
        setPasskeyNotice('Passkey added.')
        setPasskeysRefresh((count) => count + 1)
      } catch (caught) {
        if (isPasskeyPromptCancelled(caught)) return
        setPasskeyError(caught instanceof Error ? caught.message : 'Could not add your passkey.')
      } finally {
        setPasskeyBusy(null)
      }
    }

    await ensureVaultUnlocked('Unlock your vault to add a passkey', complete)
  }

  const startRenamePasskey = (row: PasskeySummary) => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    setConfirmDeleteId(null)
    setConfirmDisableLoginId(null)
    setEditingPasskeyId(row.credentialId)
    setEditingPasskeyName(row.name ?? '')
  }

  const cancelRenamePasskey = () => {
    setEditingPasskeyId(null)
    setEditingPasskeyName('')
  }

  const submitRenamePasskey = async (row: PasskeySummary) => {
    if (passkeyBusy) return
    const name = editingPasskeyName.trim()
    if (!name) {
      setPasskeyError('Passkey name cannot be empty.')
      return
    }
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(`rename:${row.credentialId}`)
    try {
      await updatePasskey({ data: { credentialId: row.credentialId, name } })
      setEditingPasskeyId(null)
      setEditingPasskeyName('')
      setPasskeyNotice('Passkey renamed.')
      setPasskeysRefresh((count) => count + 1)
      void refreshKeychain().catch(() => [])
    } catch (caught) {
      setPasskeyError(caught instanceof Error ? caught.message : 'Could not rename the passkey.')
    } finally {
      setPasskeyBusy(null)
    }
  }

  const submitLoginChange = async (row: PasskeySummary, enabled: boolean) => {
    if (passkeyBusy) return
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(`login:${row.credentialId}`)
    try {
      await updatePasskey({
        data: { credentialId: row.credentialId, authPasskey: enabled },
      })
      setConfirmDisableLoginId(null)
      setPasskeyNotice(
        enabled
          ? 'Sign in enabled for this passkey.'
          : 'Sign in disabled. This passkey can still unlock your vault.',
      )
      setPasskeysRefresh((count) => count + 1)
      if (row.hasVaultKey) void refreshKeychain().catch(() => [])
    } catch (caught) {
      setPasskeyError(
        caught instanceof Error ? caught.message : 'Could not update sign in for this passkey.',
      )
    } finally {
      setPasskeyBusy(null)
    }
  }

  const requestDeletePasskey = (row: PasskeySummary) => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    setEditingPasskeyId(null)
    setEditingPasskeyName('')
    setConfirmDisableLoginId(null)
    setConfirmDeleteId(row.credentialId)
  }

  const submitDeletePasskey = async (row: PasskeySummary) => {
    if (passkeyBusy) return
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(`delete:${row.credentialId}`)

    const complete = async () => {
      try {
        await deletePasskey({
          data: {
            credentialId: row.credentialId,
            ...(row.keychainId ? { keychainId: row.keychainId } : {}),
          },
        })
        await removeCachedPasskeySeed(userId, row.credentialId).catch(() => {})
        await refreshKeychain().catch(() => [])
        setConfirmDeleteId(null)
        setPasskeyNotice('Passkey removed.')
        setPasskeysRefresh((count) => count + 1)
      } catch (caught) {
        setPasskeyError(
          caught instanceof Error ? caught.message : 'Could not remove the passkey.',
        )
      } finally {
        setPasskeyBusy(null)
      }
    }

    if (row.hasVaultKey) {
      await ensureVaultUnlocked('Unlock your vault to remove this passkey', complete)
      return
    }
    await complete()
  }

  return (
    <SecurityCard variant="raised">
      <SecurityHeading
        tone="violet"
        icon={Fingerprint}
        title="Passkeys"
        description="Use your face, fingerprint, device PIN, or a security key to sign in and unlock your vault."
        action={
          <div className="flex items-center gap-2">
            {webAuthnSupported && (
              <button
                type="button"
                onClick={togglePasskeyForm}
                disabled={passkeyBusy !== null}
                className={SMALL_BUTTON}
              >
                {passkeyFormOpen ? 'Close' : 'Add a passkey'}
              </button>
            )}
            <RefreshButton
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                setPasskeysRefresh((count) => count + 1)
              }}
            />
          </div>
        }
      />

      <div className="mt-5 flex flex-col gap-3">
        {!webAuthnSupported && (
          <p className="text-xs text-[var(--ob-text-muted)]">
            Passkeys are not supported in this browser.
          </p>
        )}

        {passkeyFormOpen && webAuthnSupported && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-[var(--ob-text-muted)]">Passkey name</span>
              <input
                value={passkeyName}
                onChange={(event) => setPasskeyName(event.target.value)}
                placeholder="e.g. This laptop"
                maxLength={80}
                disabled={passkeyBusy === 'add'}
                autoFocus
                className={INPUT_CLASS}
              />
            </label>
            <div className="flex items-start gap-2.5 text-xs leading-5 text-[var(--ob-text-muted)]">
              <SettingsSwitch
                checked={passkeyUseForLogin}
                label="Also use this passkey to sign in"
                onChange={setPasskeyUseForLogin}
                disabled={passkeyBusy === 'add'}
              />
              <span>
                Also use this passkey to sign in. Turn this off to use it only for unlocking your
                vault.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void submitAddPasskey()}
                disabled={passkeyBusy !== null || !passkeyName.trim()}
                className={PRIMARY_BUTTON}
              >
                {passkeyBusy === 'add' ? 'Waiting for your device…' : 'Create passkey'}
              </button>
              <button
                type="button"
                onClick={togglePasskeyForm}
                disabled={passkeyBusy === 'add'}
                className={SMALL_BUTTON}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {passkeyNotice && <p className="text-xs font-medium text-[var(--ob-success)]">{passkeyNotice}</p>}
        {passkeyError && <p className="text-xs font-medium text-[var(--ob-danger)]">{passkeyError}</p>}

        {passkeys === null ? (
          <p className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
            <Loader2 size={13} className="animate-spin" />
            Loading passkeys…
          </p>
        ) : passkeys.length === 0 ? (
          <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs leading-5 text-[var(--ob-text-muted)]">
            No passkeys yet. Add one to sign in or unlock your vault with this device.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {passkeys.map((row) => {
              const isEditing = editingPasskeyId === row.credentialId
              const labels = passkeyUseLabels(row)
              const rowBusy = passkeyBusy !== null
              const rowRenameBusy = passkeyBusy === `rename:${row.credentialId}`
              return (
                <li
                  key={row.credentialId}
                  className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault()
                            void submitRenamePasskey(row)
                          }}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <input
                            value={editingPasskeyName}
                            onChange={(event) => setEditingPasskeyName(event.target.value)}
                            placeholder="Passkey name"
                            maxLength={80}
                            disabled={rowRenameBusy}
                            autoFocus
                            className={`${INPUT_CLASS} min-w-[180px] flex-1`}
                          />
                          <button
                            type="submit"
                            disabled={rowBusy || !editingPasskeyName.trim()}
                            className="rounded-lg bg-[var(--ob-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={cancelRenamePasskey}
                            disabled={rowBusy}
                            className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                            {row.name?.trim() || 'Passkey'}
                          </p>
                          {labels.map((label) => (
                            <span
                              key={label}
                              className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--ob-text-subtle)] uppercase"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                        {passkeyDeviceKind(row.transports)}
                        {row.createdAt ? ` · Added ${row.createdAt.slice(0, 10)}` : ''}
                      </p>
                    </div>
                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startRenamePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeletePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>

                  {row.hasVaultKey ? (
                    <div className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
                      <SettingsSwitch
                        checked={row.authPasskey}
                        disabled={rowBusy}
                        label="Use this passkey to sign in"
                        onChange={(next) => {
                          if (next) {
                            void submitLoginChange(row, true)
                          } else {
                            setConfirmDisableLoginId(row.credentialId)
                          }
                        }}
                      />
                      <span>Use this passkey to sign in</span>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--ob-text-muted)]">
                      Sign in only. This passkey cannot unlock your vault.
                    </p>
                  )}

                  {confirmDisableLoginId === row.credentialId && row.hasVaultKey && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-border)] px-3 py-2">
                      <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
                        You will not be able to sign in with this passkey anymore. It can still
                        unlock your vault.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDisableLoginId(null)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                        >
                          Keep sign in
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitLoginChange(row, false)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-danger)]/40 px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                        >
                          {passkeyBusy === `login:${row.credentialId}` ? 'Disabling…' : 'Disable sign in'}
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteId === row.credentialId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-danger)]/30 px-3 py-2">
                      <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
                        Remove this passkey?{' '}
                        {row.hasVaultKey ? 'It will no longer unlock your vault. ' : ''}
                        {row.authPasskey ? 'It will no longer sign you in.' : ''}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitDeletePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-danger)]/40 px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                        >
                          {passkeyBusy === `delete:${row.credentialId}`
                            ? 'Removing…'
                            : 'Remove passkey'}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </SecurityCard>
  )
}

function UnlockPreferencesCard() {
  const { usePasskeysByDefault, setUsePasskeysByDefault } = useVaultSession()

  return (
    <SecurityCard variant="inset">
      <SecurityHeading
        tone="sky"
        icon={Settings2}
        title="Unlock preferences"
        description="Choose how your vault asks to be unlocked on this device."
      />
      <div className="mt-5">
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          <div>
            <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
              Ask for a passkey first
            </p>
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
              When unlocking your vault, try a passkey before asking for your master password.
            </p>
          </div>
          <SettingsSwitch
            checked={usePasskeysByDefault}
            label="Ask for a passkey first when unlocking your vault"
            onChange={setUsePasskeysByDefault}
          />
        </div>
      </div>
    </SecurityCard>
  )
}

function TwoFactorCard() {
  const [factors, setFactors] = useState<MfaFactors | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const next = await listCurrentMfaFactors()
        if (!cancelled) setFactors(next)
      } catch {
        if (!cancelled) setFactors({ email: false, totp: false, passkey: false, mfaEnabled: false })
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [refresh])

  const enabled = Boolean(factors?.mfaEnabled)

  const factorRows = [
    {
      icon: <Smartphone size={15} />,
      title: 'Authenticator app',
      meta: 'Time-based 6-digit codes from apps like 1Password, Bitwarden, or Aegis.',
      on: enabled && Boolean(factors?.totp),
      badge: enabled && factors?.totp ? 'Active' : 'Setup needed',
    },
    {
      icon: <KeyRound size={15} />,
      title: 'Email codes',
      meta: 'A one-time code sent to your account email when you sign in.',
      on: enabled && Boolean(factors?.email),
      badge: enabled && factors?.email ? 'Active' : 'Setup needed',
    },
  ]

  return (
    <SecurityCard variant="panel">
      <SecurityHeading
        tone="teal"
        icon={ShieldCheck}
        title="Two-factor authentication"
        description="Add a one-time code on top of your password for an extra layer of protection."
        action={
          <div className="flex items-center gap-2">
            <StatusPill tone={factors === null ? 'muted' : enabled ? 'ok' : 'off'}>
              {factors === null ? 'Checking…' : enabled ? 'On' : 'Off'}
            </StatusPill>
            <RefreshButton
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                setRefresh((count) => count + 1)
              }}
            />
          </div>
        }
      />

      <div className="mt-5 flex flex-col gap-3">
        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
            {factors === null
              ? 'Checking your two-factor setup…'
              : enabled
                ? 'Two-factor authentication is on'
                : 'Two-factor authentication is off'}
          </p>
          <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
            {enabled
              ? 'New sign-ins and sensitive actions will ask for a one-time code or a recovery code if you lose access to your device.'
              : 'Turn it on to protect your account even if someone learns your password.'}
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {factorRows.map((row) => (
            <div
              key={row.title}
              className="flex items-start gap-2.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-3"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-tone-indigo-soft)]">
                {row.icon}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-[var(--ob-text-strong)]">{row.title}</p>
                  <StatusPill tone={row.on ? 'ok' : 'off'}>{row.badge}</StatusPill>
                </div>
                <p className="mt-1 text-[11px] leading-5 text-[var(--ob-text-muted)]">{row.meta}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className={PRIMARY_BUTTON}
          >
            <ShieldCheck size={14} />
            {enabled ? 'Manage two-factor' : 'Set up two-factor'}
          </button>
          <span className="text-[11px] text-[var(--ob-text-subtle)]">
            Recovery codes and authenticator setup open in a side panel.
          </span>
        </div>
      </div>

      <TwoFactorSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onChanged={() => {
          void refreshAuthSession().then(() => setRefresh((count) => count + 1))
        }}
      />
    </SecurityCard>
  )
}

function SignedInDevicesCard({ userId }: { userId: string }) {
  const sessionsCacheKey = `settings_sessions_${userId}`
  const [sessions, setSessions] = useState<ActiveSession[] | null>(
    () => readCacheSync<ActiveSession>(sessionsCacheKey)?.items ?? null,
  )
  const [sessionsRefresh, setSessionsRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [revoking, setRevoking] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listActiveSessions()
        if (!cancelled) {
          setSessions(rows)
          void writeCache(sessionsCacheKey, rows).catch(() => undefined)
        }
      } catch {
        if (!cancelled) setSessions((previous) => previous ?? [])
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [sessionsRefresh, sessionsCacheKey])

  const revoke = async (session: ActiveSession) => {
    setError(null)
    setRevoking(session.id)
    try {
      await revokeActiveSession({ data: { sessionId: session.token } })
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out that device')
    } finally {
      setRevoking(null)
    }
  }

  const revokeAll = async () => {
    setError(null)
    try {
      await revokeOtherSessions()
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out other devices')
    }
  }

  const otherCount = sessions?.filter((session) => !session.isCurrent).length ?? 0

  return (
    <SecurityCard variant="raised">
      <SecurityHeading
        tone="rose"
        icon={Monitor}
        title="Signed-in devices"
        description="Browsers and devices that are currently signed in to your account."
        action={
          <div className="flex items-center gap-2">
            {otherCount > 0 && (
              <button
                type="button"
                onClick={() => void revokeAll()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10"
              >
                <LogOut size={13} />
                Sign out others
              </button>
            )}
            <RefreshButton
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                setSessionsRefresh((count) => count + 1)
              }}
            />
          </div>
        }
      />

      <div className="mt-5 flex flex-col gap-2">
        {sessions === null ? (
          <p className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
            <Loader2 size={13} className="animate-spin" />
            Loading signed-in devices…
          </p>
        ) : sessions.length === 0 ? (
          <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs text-[var(--ob-text-muted)]">
            No active sessions were found.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                  <Monitor size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                    {session.userAgent?.split(' ').slice(0, 3).join(' ') || 'Unknown device'}
                    {session.isCurrent ? ' · this device' : ''}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[var(--ob-text-muted)]">
                    Started {session.createdAt.slice(0, 10)}
                    {session.ipAddress ? ` · ${session.ipAddress}` : ''}
                  </p>
                </div>
                {session.isCurrent ? (
                  <StatusPill tone="ok">Current</StatusPill>
                ) : (
                  <button
                    type="button"
                    onClick={() => void revoke(session)}
                    disabled={revoking === session.id}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
                  >
                    {revoking === session.id ? 'Signing out…' : 'Sign out'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="text-xs font-medium text-[var(--ob-danger)]">{error}</p>}
      </div>
    </SecurityCard>
  )
}

function SecurityInsightsCard({
  hasTeamsAccess,
  onOpenSecurityManager,
}: {
  hasTeamsAccess: boolean
  onOpenSecurityManager: () => void
}) {
  const insights = [
    {
      title: 'Leaked key detection',
      meta: 'Spot agent and collaborator keys that may have leaked.',
    },
    {
      title: 'Scope restriction',
      meta: 'Trim a key down to the minimum access it needs.',
    },
    {
      title: 'Instant remote revocation',
      meta: 'Turn off a compromised key everywhere at once.',
    },
  ]

  return (
    <SecurityCard variant="featured">
      <SecurityHeading
        tone="orange"
        icon={ShieldAlert}
        title="Security insights"
        description="Monitor key health across your team, catch risky access, and act before a leak spreads."
        action={
          <StatusPill tone={hasTeamsAccess ? 'ok' : 'muted'}>
            {hasTeamsAccess ? 'Teams unlocked' : 'Teams'}
          </StatusPill>
        }
      />

      <div className="mt-5 grid gap-2 sm:grid-cols-3">
        {insights.map((insight) => (
          <div
            key={insight.title}
            className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ob-text-strong)]">
              <Check size={13} className="shrink-0 text-[var(--ob-success)]" />
              {insight.title}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-[var(--ob-text-muted)]">
              {insight.meta}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onOpenSecurityManager} className={PRIMARY_BUTTON}>
          Open Security Manager
          <ChevronRight size={14} />
        </button>
        <span className="text-[11px] leading-5 text-[var(--ob-text-subtle)]">
          {hasTeamsAccess
            ? 'Included in your plan.'
            : 'Security insights are available on the Teams plan.'}
        </span>
      </div>
    </SecurityCard>
  )
}

export function SecuritySettings({
  userId,
  hasTeamsAccess,
  onOpenSecurityManager,
}: {
  userId: string
  hasTeamsAccess: boolean
  onOpenSecurityManager: () => void
}) {
  const { refreshStatus, refreshKeychain } = useVaultSession()

  useEffect(() => {
    void refreshStatus().catch(() => null)
    void refreshKeychain().catch(() => [])
  }, [refreshStatus, refreshKeychain])

  return (
    <div className="flex flex-col gap-5 pb-12">
      <VaultCard />
      <ManagedUnlockCard />
      <AccountPasswordCard />
      <PasskeysCard userId={userId} />
      <UnlockPreferencesCard />
      <TwoFactorCard />
      <SignedInDevicesCard userId={userId} />
      <SecurityInsightsCard
        hasTeamsAccess={hasTeamsAccess}
        onOpenSecurityManager={onOpenSecurityManager}
      />
    </div>
  )
}
