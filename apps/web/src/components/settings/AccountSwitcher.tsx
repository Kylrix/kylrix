import { useCallback, useEffect, useState } from 'react'
import { ArrowRightLeft, Check, ChevronDown, Loader2, Shield, Trash2, UserPlus, Users } from 'lucide-react'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { useShellSession } from '../shell/ShellSessionProvider'
import { purgeLocalAccountData } from '../../lib/offline/store'
import {
  forgetKnownAccount,
  listDeviceAccounts,
  readKnownAccounts,
  revokeDeviceAccount,
  setActiveAccountSession,
} from '../../lib/multi-account'
import type { DeviceAccountSession, DeviceAccountUser, KnownAccount } from '../../lib/multi-account'

type AccountGroup = {
  key: string
  userId: string
  user: DeviceAccountUser
  sessions: DeviceAccountSession['session'][]
  isCurrent: boolean
}

function lower(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase()
}

function findGroupKey(
  groups: Map<string, AccountGroup>,
  user: { id?: string | null; email?: string | null },
): string | null {
  const id = (user.id || '').trim()
  const email = lower(user.email)
  for (const [key, group] of groups) {
    if (id && group.userId === id) return key
    if (email && lower(group.user.email) === email) return key
  }
  return null
}

function buildAccountGroups(
  currentUser: DeviceAccountUser | null,
  deviceSessions: DeviceAccountSession[],
  knownAccounts: KnownAccount[],
): AccountGroup[] {
  const groups = new Map<string, AccountGroup>()
  const currentEmail = lower(currentUser?.email)
  const currentId = currentUser?.id || ''

  if (currentUser && (currentId || currentEmail)) {
    const key = currentId || currentEmail
    groups.set(key, {
      key,
      userId: currentId || key,
      user: currentUser,
      sessions: [],
      isCurrent: true,
    })
  }

  for (const entry of deviceSessions) {
    const matchesCurrent = Boolean(
      (currentId && entry.user.id === currentId) ||
        (currentEmail && lower(entry.user.email) === currentEmail),
    )
    const existingKey = findGroupKey(groups, entry.user)
    const key = existingKey ?? (entry.user.id || lower(entry.user.email) || entry.session.id)
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        userId: entry.user.id || entry.session.userId,
        user: entry.user,
        sessions: [entry.session],
        isCurrent: matchesCurrent,
      })
    } else {
      const group = groups.get(key)!
      group.sessions.push(entry.session)
      if (matchesCurrent) group.isCurrent = true
    }
  }

  for (const account of knownAccounts) {
    const existingKey = findGroupKey(groups, account)
    if (existingKey) continue
    const matchesCurrent = Boolean(
      (currentId && account.id === currentId) ||
        (currentEmail && lower(account.email) === currentEmail),
    )
    const key = account.id || lower(account.email)
    groups.set(key, {
      key,
      userId: account.id,
      user: {
        id: account.id,
        name: account.name,
        email: account.email,
        image: account.image,
      },
      sessions: [],
      isCurrent: matchesCurrent,
    })
  }

  const list = Array.from(groups.values())
  list.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent))
  return list
}

export function AccountSwitcher({ compact = false }: { compact?: boolean }) {
  const { user } = useShellSession()
  const { open: openLogin } = useLoginDrawer()
  const [deviceSessions, setDeviceSessions] = useState<DeviceAccountSession[]>([])
  const [knownAccounts, setKnownAccounts] = useState<KnownAccount[]>(() => readKnownAccounts())
  const [loading, setLoading] = useState(true)
  const [switchingToken, setSwitchingToken] = useState<string | null>(null)
  const [revokingToken, setRevokingToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showOtherAccounts, setShowOtherAccounts] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setLoading(true)
      setKnownAccounts(readKnownAccounts())
      const sessions = await listDeviceAccounts()
      setDeviceSessions(sessions)
      setKnownAccounts(readKnownAccounts())
    } catch {
      setDeviceSessions([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh, user?.id])

  const handleSwitch = async (sessionToken: string) => {
    if (switchingToken) return
    setError(null)
    setSwitchingToken(sessionToken)
    try {
      const result = await setActiveAccountSession(sessionToken)
      if (!result.ok) {
        setError(result.error ?? 'Could not switch account.')
        return
      }
      window.dispatchEvent(new Event('kylrix:auth:account-switched'))
      await purgeLocalAccountData()
      window.location.reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not switch account.')
    } finally {
      setSwitchingToken(null)
    }
  }

  const handleRevoke = async (sessionToken: string) => {
    if (revokingToken) return
    setError(null)
    setRevokingToken(sessionToken)
    try {
      const result = await revokeDeviceAccount(sessionToken)
      if (!result.ok) {
        setError(result.error ?? 'Could not remove that session.')
        return
      }
      await refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove that session.')
    } finally {
      setRevokingToken(null)
    }
  }

  const handleRemoveKnown = (account: KnownAccount) => {
    forgetKnownAccount(account)
    setKnownAccounts(readKnownAccounts())
    void refresh()
  }

  const currentUser: DeviceAccountUser | null = user
    ? {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      }
    : null
  const accountGroups = buildAccountGroups(currentUser, deviceSessions, knownAccounts)
  const currentAccount = accountGroups.find((account) => account.isCurrent) ?? null
  const otherAccounts = currentAccount
    ? accountGroups.filter((account) => !account.isCurrent)
    : accountGroups
  const showOthers = !currentAccount || showOtherAccounts

  const renderAccountCard = (account: AccountGroup) => {
    const displayName =
      account.user.name || account.user.email?.split('@')[0] || 'Kylrix User'
    const displayEmail = account.user.email || 'No email'
    const primaryToken = account.sessions[0]?.token
    const isCurrent = account.isCurrent
    const isSwitching = primaryToken ? switchingToken === primaryToken : false
    const isRevoking = primaryToken ? revokingToken === primaryToken : false
    const remembered: KnownAccount = {
      id: account.userId,
      email: account.user.email ?? '',
      name: account.user.name,
      image: account.user.image,
    }

    return (
      <div
        key={account.key}
        className={`flex flex-col rounded-2xl border p-3 transition-colors ${
          isCurrent
            ? 'border-[var(--ob-primary)]/35 bg-[var(--ob-primary)]/[0.07]'
            : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <IdentityAvatar
              src={account.user.image}
              userId={account.user.id}
              displayName={account.user.name}
              email={account.user.email}
              size={36}
              borderRadius={12}
              fallback={displayName.charAt(0).toUpperCase()}
            />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-xs leading-tight font-bold text-[var(--ob-text-strong)]">
                {displayName}
              </span>
              <span className="mt-0.5 truncate font-mono text-[11px] text-[var(--ob-text-muted)]">
                {displayEmail}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isCurrent ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[var(--ob-success)]">
                <Check size={10} strokeWidth={3} />
                Active
              </span>
            ) : primaryToken ? (
              <>
                <button
                  type="button"
                  disabled={isSwitching}
                  onClick={() => void handleSwitch(primaryToken)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-primary)] hover:bg-[var(--ob-primary)] hover:text-[var(--ob-on-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSwitching ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <ArrowRightLeft size={11} />
                  )}
                  <span>Switch</span>
                </button>
                <button
                  type="button"
                  title="Remove session from this device"
                  aria-label="Remove session from this device"
                  disabled={isRevoking}
                  onClick={() => void handleRevoke(primaryToken)}
                  className="cursor-pointer rounded-xl p-1.5 text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-danger)]/10 hover:text-[var(--ob-danger)] disabled:opacity-50"
                >
                  {isRevoking ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Trash2 size={12} />
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    openLogin({
                      email: account.user.email ?? undefined,
                      isAddAccount: true,
                      mode: 'add-account',
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-primary)] hover:bg-[var(--ob-primary)] hover:text-[var(--ob-on-primary)]"
                >
                  <ArrowRightLeft size={11} />
                  <span>Activate</span>
                </button>
                <button
                  type="button"
                  title="Remove remembered account"
                  aria-label="Remove remembered account"
                  onClick={() => handleRemoveKnown(remembered)}
                  className="cursor-pointer rounded-xl p-1.5 text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-danger)]/10 hover:text-[var(--ob-danger)]"
                >
                  <Trash2 size={12} />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between border-t border-[var(--ob-border)] px-0.5 pt-2 font-mono text-[10px] text-[var(--ob-text-subtle)]">
          <span>
            {account.sessions.length > 0
              ? `${account.sessions.length} device session${account.sessions.length === 1 ? '' : 's'}`
              : 'Remembered profile'}
          </span>
          <span>
            {isCurrent
              ? 'Current active session'
              : primaryToken
                ? 'Ready to switch'
                : 'Sign in to switch'}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-2.5 select-none">
      {!compact && (
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <Shield size={13} className="text-[var(--ob-primary)]" />
            <span className="font-mono text-[11px] font-bold tracking-wider text-[var(--ob-text-muted)] uppercase">
              Active accounts on device
            </span>
          </div>
          <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--ob-text-muted)]">
            {accountGroups.length} {accountGroups.length === 1 ? 'account' : 'accounts'}
          </span>
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      {loading && accountGroups.length === 0 && (
        <p className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-4 text-center text-xs text-[var(--ob-text-muted)]">
          Checking accounts on this device...
        </p>
      )}

      {!loading && accountGroups.length === 0 && (
        <p className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-4 text-center text-xs text-[var(--ob-text-muted)]">
          No saved accounts on this device yet.
        </p>
      )}

      {accountGroups.length > 0 && (
        <div className="flex flex-col gap-2">
          {currentAccount && renderAccountCard(currentAccount)}

          {currentAccount && otherAccounts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOtherAccounts((value) => !value)}
              aria-expanded={showOtherAccounts}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-left transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Users size={13} className="shrink-0 text-[var(--ob-primary)]" />
                <span className="truncate text-xs font-bold text-[var(--ob-text-strong)]">
                  Other accounts
                </span>
                <span className="shrink-0 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--ob-text-muted)]">
                  {otherAccounts.length}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--ob-text-muted)]">
                {showOtherAccounts ? 'Hide' : 'Show'}
                <ChevronDown
                  size={14}
                  className={`transition-transform ${showOtherAccounts ? 'rotate-180' : ''}`}
                />
              </span>
            </button>
          )}

          {showOthers && otherAccounts.length > 0 && (
            <div className="flex flex-col gap-2">
              {otherAccounts.map((account) => renderAccountCard(account))}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => openLogin({ mode: 'add-account', isAddAccount: true })}
        className="mt-1 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-xs font-bold text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-primary)] hover:bg-[var(--ob-primary)]/5 hover:text-[var(--ob-text-strong)]"
      >
        <UserPlus size={13} className="text-[var(--ob-primary)]" />
        <span>Add another account</span>
      </button>
    </div>
  )
}
