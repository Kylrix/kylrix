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
  listActiveSessions,
  revokeActiveSession,
  revokeOtherSessions,
} from '../../server/security'
import { useVaultSession } from '../vault/VaultSession'
import { bytesToBase64 } from '../../lib/vault-crypto'
import {
  disableManagedConvenience,
  enableManagedConvenience,
} from '../../server/vault-security'
import type { PasskeySummary } from '../../lib/passkey-webauthn-options'
import { passkeyDeviceKind, passkeyUseLabels } from '../../lib/passkey-webauthn-options'
import { removeCachedPasskeySeed } from '../../lib/passkey-client'
import { isWebAuthnSupported } from '../../lib/webauthn-utils'
import { deletePasskey, listPasskeys, updatePasskey } from '../../server/passkeys'
import { SettingsSwitch } from './SidebarChoiceField'
import type { MfaFactors } from '../../lib/mfa'
import { listCurrentMfaFactors, refreshAuthSession } from '../../lib/mfa'
import { TwoFactorSidebar } from './TwoFactorSidebar'
import { PasskeySidebar } from './PasskeySidebar'
import type { PasskeySidebarTarget } from './PasskeySidebar'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { activateAccountLockdown } from '../../server/account-lockdown'
import { refreshShell } from '../../lib/local-first/shell-store'

const SMALL_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50'

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40'

const SECURITY_SURFACES = {
  surface: 'rounded-[26px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
  panel: 'rounded-[22px] border border-[var(--ob-border-mid)] bg-[var(--ob-surface)]',
  raised: 'rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)]',
  inset: 'rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface)]',
  featured: 'rounded-[26px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-surface)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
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
      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
    >
      <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
    </button>
  )
}

function StatusPill({
  tone,
  surface = 'canvas',
  children,
}: {
  tone: 'ok' | 'muted' | 'off'
  surface?: 'canvas' | 'surface'
  children: React.ReactNode
}) {
  const fill = surface === 'surface' ? 'bg-[var(--ob-surface)]' : 'bg-[var(--ob-canvas)]'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${
        tone === 'ok'
          ? 'border-[var(--ob-success)]/25 bg-[var(--ob-success)]/10 text-[var(--ob-success)]'
          : tone === 'off'
            ? `border-[var(--ob-border)] ${fill} text-[var(--ob-text-subtle)]`
            : `border-[var(--ob-border)] ${fill} text-[var(--ob-text-muted)]`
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
        description="Create a personal keychain to wrap your vault key on this device so only you can open synced items. Without one, managed unlock can open the vault server-side; setting a master password or passkey adopts the existing vault."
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
            surface="surface"
            checked={enabled}
            disabled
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
          <p className="flex items-start gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-xs leading-5 text-[var(--ob-text-muted)]">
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-40"
              >
                {busy && <Loader2 size={13} className="animate-spin" />}
                {busy ? 'Turning off…' : 'Yes, turn off managed unlock'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDisable(false)}
                disabled={busy}
                className={`${SMALL_BUTTON} !bg-[var(--ob-surface)]`}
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

function PasskeysCard({ userId }: { userId: string }) {
  const { ensureVaultReadyForUse, requestSudo, refreshKeychain } = useVaultSession()

  const passkeysCacheKey = `settings_passkeys_${userId}`
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(
    () => readCacheSync<PasskeySummary>(passkeysCacheKey)?.items ?? null,
  )
  const [passkeysRefresh, setPasskeysRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [passkeyBusy, setPasskeyBusy] = useState<string | null>(null)
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarTarget, setSidebarTarget] = useState<PasskeySidebarTarget | null>(null)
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
          const cached = readCacheSync<PasskeySummary>(passkeysCacheKey)?.items ?? null
          if (cached) {
            setPasskeys(cached)
          } else {
            setPasskeys((previous) => previous ?? [])
            setPasskeyError('Could not load your passkeys.')
          }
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

  const openAddPasskey = () => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    setConfirmDeleteId(null)
    setConfirmDisableLoginId(null)
    setSidebarTarget({ mode: 'add' })
    setSidebarOpen(true)
  }

  const openRenamePasskey = (row: PasskeySummary) => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    setConfirmDeleteId(null)
    setConfirmDisableLoginId(null)
    setSidebarTarget({
      mode: 'rename',
      credentialId: row.credentialId,
      currentName: row.name ?? '',
    })
    setSidebarOpen(true)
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
                onClick={openAddPasskey}
                disabled={passkeyBusy !== null}
                className={SMALL_BUTTON}
              >
                Add a passkey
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
              const labels = passkeyUseLabels(row)
              const rowBusy = passkeyBusy !== null
              return (
                <li
                  key={row.credentialId}
                  className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                          {row.name?.trim() || 'Passkey'}
                        </p>
                        {labels.map((label) => (
                          <span
                            key={label}
                            className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--ob-text-subtle)] uppercase"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                        {passkeyDeviceKind(row.transports)}
                        {row.createdAt ? ` · Added ${row.createdAt.slice(0, 10)}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openRenamePasskey(row)}
                        disabled={rowBusy}
                        className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text)] disabled:opacity-50"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDeletePasskey(row)}
                        disabled={rowBusy}
                        className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {row.hasVaultKey ? (
                    <div className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
                      <SettingsSwitch
                        surface="surface"
                        checked={row.authPasskey}
                        disabled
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
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2">
                      <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
                        You will not be able to sign in with this passkey anymore. It can still
                        unlock your vault.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDisableLoginId(null)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                        >
                          Keep sign in
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitLoginChange(row, false)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-danger)]/40 bg-[var(--ob-canvas)] px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                        >
                          {passkeyBusy === `login:${row.credentialId}` ? 'Disabling…' : 'Disable sign in'}
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteId === row.credentialId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-danger)]/30 bg-[var(--ob-surface)] px-3 py-2">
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
                          className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitDeletePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-danger)]/40 bg-[var(--ob-canvas)] px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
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
      <PasskeySidebar
        open={sidebarOpen}
        target={sidebarTarget}
        userId={userId}
        onClose={() => {
          setSidebarOpen(false)
          setSidebarTarget(null)
        }}
        onSaved={(notice) => {
          setSidebarOpen(false)
          setSidebarTarget(null)
          setPasskeyNotice(notice)
          setPasskeysRefresh((count) => count + 1)
        }}
      />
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
            surface="surface"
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
              className="flex items-start gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-tone-indigo-soft)]">
                {row.icon}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-[var(--ob-text-strong)]">{row.title}</p>
                  <StatusPill tone={row.on ? 'ok' : 'off'} surface="surface">
                    {row.badge}
                  </StatusPill>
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
      await revokeActiveSession({ data: { sessionId: session.id } })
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10"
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
                  <StatusPill tone="ok" surface="surface">
                    Current
                  </StatusPill>
                ) : (
                  <button
                    type="button"
                    onClick={() => void revoke(session)}
                    disabled={revoking === session.id}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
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

function LockdownCard() {
  const [open, setOpen] = useState(false)

  useSidebarPanel(open, {
    key: 'account-lockdown',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 66,
    onClose: () => setOpen(false),
    render: (api) => <LockdownConfirmContent api={api} onClose={() => setOpen(false)} />,
  })

  return (
    <SecurityCard variant="raised">
      <SecurityHeading
        tone="red"
        icon={ShieldAlert}
        title="Lockdown"
        description="Immediately pause activity on your account and sign out every other device and connected key."
        action={
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/35 bg-[var(--ob-danger)]/10 px-3.5 py-2 text-xs font-bold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/20"
          >
            <Lock size={13} />
            Turn on lockdown
          </button>
        }
      />
      <ul className="mt-4 grid gap-2 text-[11px] leading-5 text-[var(--ob-text-muted)] sm:grid-cols-3">
        <li className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          Signs out other browsers, devices, CLI keys, API tokens, integrations and pairing grants.
        </li>
        <li className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          Blocks reads, writes, flows, scheduled jobs and API access until you unlock.
        </li>
        <li className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          Keeps this browser signed in so you can unlock with 2FA, a passkey, your master password or an email code.
        </li>
      </ul>
    </SecurityCard>
  )
}

function LockdownConfirmContent({
  api,
  onClose,
}: {
  api: SidebarLayerApi
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await activateAccountLockdown()
      await refreshShell({ force: true }).catch(() => undefined)
      api.close()
      window.location.assign('/app')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not lock down your account.')
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<ShieldAlert size={15} />}
      accent="#F43F5E"
      title="Turn on lockdown?"
      subtitle="This takes effect immediately"
      onClose={onClose}
      footer={
        <>
          <div className="flex items-center gap-2">
            <SidebarPrimaryButton
              onClick={() => void confirm()}
              disabled={busy}
              accent="#F43F5E"
              className="flex-1"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
              {busy ? 'Locking down…' : 'Turn on lockdown'}
            </SidebarPrimaryButton>
            <SidebarGhostButton onClick={() => api.close()} disabled={busy}>
              Cancel
            </SidebarGhostButton>
          </div>
          {error && <p className="text-[11px] font-medium text-rose-400">{error}</p>}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <SidebarCard>
          <SidebarLabel>What happens</SidebarLabel>
          <ul className="mt-2.5 flex flex-col gap-2 text-xs leading-5 text-white/70">
            <li className="flex gap-2">
              <LogOut size={13} className="mt-0.5 shrink-0 text-rose-400" />
              Every other browser session and device is signed out.
            </li>
            <li className="flex gap-2">
              <KeyRound size={13} className="mt-0.5 shrink-0 text-rose-400" />
              CLI, API, agent, OAuth tokens and integrations are revoked.
            </li>
            <li className="flex gap-2">
              <Lock size={13} className="mt-0.5 shrink-0 text-rose-400" />
              Your workspace activity, flows and scheduled jobs pause.
            </li>
            <li className="flex gap-2">
              <Unlock size={13} className="mt-0.5 shrink-0 text-emerald-400" />
              This browser stays signed in so you can unlock right away.
            </li>
          </ul>
        </SidebarCard>
        <p className="px-1 text-[11px] leading-5 text-white/45">
          You will need 2FA, a passkey, your master password, or a verification code sent to your
          email or Telegram to turn lockdown off.
        </p>
      </div>
    </SidebarFrame>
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
      meta: 'Spot agent and scoped keys that may have leaked.',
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
      <PasskeysCard userId={userId} />
      <UnlockPreferencesCard />
      <TwoFactorCard />
      <SignedInDevicesCard userId={userId} />
      <LockdownCard />
      <SecurityInsightsCard
        hasTeamsAccess={hasTeamsAccess}
        onOpenSecurityManager={onOpenSecurityManager}
      />
    </div>
  )
}
