import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, Fingerprint, KeyRound, Lock, LockOpen, ShieldCheck } from 'lucide-react'
import { passkeyMatchesHostname } from '../../lib/passkey-webauthn-options'
import { isWebAuthnSupported } from '../../lib/webauthn-utils'
import {
  SIDEBAR_INPUT,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import type { SudoIntent } from './VaultSession'
import { VAULT_MIN_PASSWORD_LENGTH, useVaultSession } from './VaultSession'

const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

type Mode = 'checking' | 'unlock' | 'passkey' | 'setup' | 'change' | 'blocked'

export function SudoVaultPanel({
  intent,
  reason,
  onCancel,
  onSuccess,
}: {
  intent?: SudoIntent
  reason?: string
  onCancel: () => void
  onSuccess: () => void
}) {
  const {
    mek,
    ensureVaultReadyForUse,
    unlockWithPassword,
    unlockWithPasskey,
    usePasskeysByDefault,
    setupVault,
    changeMasterPassword,
    refreshKeychain,
    refreshStatus,
  } = useVaultSession()
  const [mode, setMode] = useState<Mode>('checking')
  const [currentPassword, setCurrentPassword] = useState('')
  const [requiresCurrent, setRequiresCurrent] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blockedMessage, setBlockedMessage] = useState('')
  const [changeAfterUnlock, setChangeAfterUnlock] = useState(false)
  const [hasPassword, setHasPassword] = useState(false)
  const [hasPasskey, setHasPasskey] = useState(false)
  const passkeyAbortRef = useRef<AbortController | null>(null)

  const beginPasskeyUnlock = async (fallbackMode: 'unlock' | 'passkey') => {
    passkeyAbortRef.current?.abort()
    const controller = new AbortController()
    passkeyAbortRef.current = controller
    setMode('passkey')
    setBusy(true)
    setError(null)
    try {
      const unlocked = await unlockWithPasskey(controller.signal)
      if (controller.signal.aborted || !unlocked) {
        if (!controller.signal.aborted) setMode(fallbackMode)
        return
      }
      if (intent === 'change-masterpass' || changeAfterUnlock) {
        setChangeAfterUnlock(false)
        setRequiresCurrent(false)
        setMode('change')
        return
      }
      onSuccess()
    } catch (caught) {
      if (controller.signal.aborted) return
      setError(caught instanceof Error ? caught.message : 'Could not unlock with your passkey')
      setMode(fallbackMode)
    } finally {
      if (passkeyAbortRef.current === controller) passkeyAbortRef.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const usePasswordInstead = () => {
    passkeyAbortRef.current?.abort()
    passkeyAbortRef.current = null
    setBusy(false)
    setError(null)
    setMode('unlock')
  }

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    const inspect = async () => {
      try {
        const [rows, current] = await Promise.all([refreshKeychain(), refreshStatus()])
        if (isCancelled()) return
        const passwordRow = rows.some((item) => item.type === 'password')
        const hostname = typeof window !== 'undefined' ? window.location.hostname : ''
        const passkeyRows = rows.filter(
          (item) =>
            item.type === 'passkey' &&
            item.prf === true &&
            Boolean(item.credentialId) &&
            passkeyMatchesHostname(item.rpId, hostname),
        )
        const canPasskey =
          passkeyRows.length > 0 &&
          typeof window !== 'undefined' &&
          isWebAuthnSupported()
        setHasPassword(passwordRow)
        setHasPasskey(canPasskey)
        if (mek) {
          if (intent === 'change-masterpass') {
            setRequiresCurrent(passwordRow)
            setMode('change')
          } else {
            onSuccess()
          }
          return
        }
        try {
          const ready = await ensureVaultReadyForUse()
          if (isCancelled()) return
          if (ready) {
            onSuccess()
            return
          }
        } catch {
          /* fall through to manual unlock */
        }
        if (isCancelled()) return
        if (passwordRow) {
          setChangeAfterUnlock(intent === 'change-masterpass')
          setRequiresCurrent(false)
          if (canPasskey && usePasskeysByDefault && intent !== 'change-masterpass') {
            setMode('passkey')
            void beginPasskeyUnlock('unlock')
            return
          }
          setMode('unlock')
          return
        }
        if (canPasskey) {
          setChangeAfterUnlock(intent === 'change-masterpass')
          setRequiresCurrent(false)
          if (usePasskeysByDefault && intent !== 'change-masterpass') {
            setMode('passkey')
            void beginPasskeyUnlock('passkey')
            return
          }
          setMode('passkey')
          return
        }
        if (current.personalKeychain) {
          setMode('blocked')
          setBlockedMessage(
            'This account has a legacy passkey that cannot safely unlock the vault. Use your master password, or add a new passkey from a device where this vault is already unlocked.',
          )
          return
        }
        if (intent === 'setup') {
          setMode('setup')
          return
        }
        setMode('setup')
      } catch {
        if (!isCancelled()) {
          setMode('unlock')
          setError('Could not check your vault status. Try again.')
        }
      }
    }
    void inspect()
    return () => {
      state.cancelled = true
      passkeyAbortRef.current?.abort()
    }
  }, [])

  const handleSubmit = async () => {
    if (busy || mode === 'checking' || mode === 'blocked') return
    if (mode === 'passkey') {
      await beginPasskeyUnlock(hasPassword ? 'unlock' : 'passkey')
      return
    }
    if (mode === 'unlock') {
      if (!password) return
      setBusy(true)
      setError(null)
      try {
        await unlockWithPassword(password)
        setPassword('')
        if (changeAfterUnlock) {
          setChangeAfterUnlock(false)
          setRequiresCurrent(false)
          setMode('change')
          return
        }
        onSuccess()
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not unlock the vault')
      } finally {
        setBusy(false)
      }
      return
    }
    if (mode === 'change' && requiresCurrent && !currentPassword) {
      setError('Enter your current master password')
      return
    }
    if (password.length < VAULT_MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${VAULT_MIN_PASSWORD_LENGTH} characters`)
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (mode === 'setup') {
        await setupVault(password)
      } else {
        if (requiresCurrent) await unlockWithPassword(currentPassword)
        await changeMasterPassword(password)
        setRequiresCurrent(false)
      }
      setCurrentPassword('')
      setPassword('')
      setConfirm('')
      onSuccess()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your vault')
    } finally {
      setBusy(false)
    }
  }

  const title =
    mode === 'setup'
      ? 'Set up your vault'
      : mode === 'change'
        ? 'Change master password'
        : 'Unlock your vault'
  const subtitle =
    mode === 'setup'
      ? 'Protect your saved items on this device'
      : mode === 'change'
        ? 'Rewrap your existing vault key'
        : mode === 'passkey'
          ? 'Use your face, fingerprint, or security key'
          : 'Confirm it is you to view encrypted items'
  const primaryDisabled =
    busy ||
    (mode === 'unlock'
      ? !password
      : mode === 'passkey'
        ? false
        : !confirm ||
          password.length < VAULT_MIN_PASSWORD_LENGTH ||
          !password ||
          (mode === 'change' && requiresCurrent && !currentPassword))
  const primaryLabel = busy
    ? mode === 'passkey'
      ? 'Waiting for your device…'
      : mode === 'unlock'
        ? 'Unlocking…'
        : 'Saving…'
    : mode === 'passkey'
      ? 'Unlock with passkey'
      : mode === 'unlock'
        ? 'Unlock'
        : mode === 'setup'
          ? 'Create vault'
          : 'Save password'
  const closePanel = () => {
    passkeyAbortRef.current?.abort()
    onCancel()
  }

  return (
    <SidebarFrame
      icon={
        mode === 'change' ? (
          <KeyRound size={15} />
        ) : mode === 'passkey' ? (
          <Fingerprint size={15} />
        ) : (
          <Lock size={15} />
        )
      }
      accent="#10B981"
      title={title}
      subtitle={subtitle}
      onClose={closePanel}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={closePanel} disabled={busy && mode !== 'passkey'}>
            Cancel
          </SidebarGhostButton>
          {mode === 'unlock' && hasPasskey && (
            <SidebarGhostButton onClick={() => void beginPasskeyUnlock('unlock')} disabled={busy}>
              <Fingerprint size={13} />
              Use passkey
            </SidebarGhostButton>
          )}
          {mode === 'passkey' && hasPassword && (
            <SidebarGhostButton onClick={usePasswordInstead} disabled={busy}>
              Use password
            </SidebarGhostButton>
          )}
          {mode !== 'blocked' && mode !== 'checking' && (
            <SidebarPrimaryButton
              accent="#10B981"
              onClick={() => void handleSubmit()}
              disabled={primaryDisabled}
            >
              {primaryLabel}
            </SidebarPrimaryButton>
          )}
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
        className="flex flex-col gap-4"
      >
        {reason && (
          <SidebarCard className="text-xs leading-5 text-white">{reason}</SidebarCard>
        )}

        {mode === 'checking' && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-sm text-white">
            <ShieldCheck size={16} className="text-white" />
            <span>Checking your vault…</span>
          </div>
        )}

        {mode === 'blocked' && (
          <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-white">
            {blockedMessage}
          </p>
        )}

        {mode === 'passkey' && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-sm text-white">
            <Fingerprint size={17} className="mt-0.5 shrink-0 text-white" />
            <span>
              {busy
                ? 'Confirm it is you with your face, fingerprint, or security key.'
                : 'Use a passkey saved on this account to unlock your vault.'}
            </span>
          </div>
        )}

        {mode === 'change' && (
          <p className="text-xs leading-5 text-white">
            Your saved items stay encrypted with the same vault key. Only the password that
            unlocks it changes.
          </p>
        )}
        {mode === 'change' && requiresCurrent && (
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Current master password</SidebarLabel>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                placeholder="Enter current master password"
                autoFocus
                autoComplete="current-password"
                className={`${SIDEBAR_INPUT_NESTED} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShow((value) => !value)}
                aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white hover:text-white"
              >
                {show ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </label>
        )}
        {((mode === 'unlock' && hasPassword) || mode === 'change') && (
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>
              {mode === 'change' ? 'New master password' : 'Master password'}
            </SidebarLabel>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'change' ? 'New master password' : 'Enter master password'}
                autoFocus={mode === 'unlock'}
                autoComplete={mode === 'change' ? 'new-password' : 'current-password'}
                className={`${SIDEBAR_INPUT_NESTED} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShow((value) => !value)}
                aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white hover:text-white"
              >
                {show ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </label>
        )}

        {mode === 'unlock' && hasPassword && (
          <p className="text-xs leading-5 text-white">
            Your password is only used on this device to unlock your vault key. It is never sent to
            the server.
          </p>
        )}

        {(mode === 'setup' || mode === 'change') && (
          <>
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>
                {mode === 'change' ? 'Confirm new password' : 'Confirm master password'}
              </SidebarLabel>
              <input
                type={show ? 'text' : 'password'}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="Type it again"
                autoComplete="new-password"
                className={SIDEBAR_INPUT_NESTED}
              />
            </label>
            <p className="text-xs leading-5 text-white">
              Use at least {VAULT_MIN_PASSWORD_LENGTH} characters. We cannot recover this password
              if you forget it.
            </p>
          </>
        )}

        {mode === 'setup' && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#10B981]/20 bg-[#10B981]/[0.06] px-3.5 py-3 text-xs leading-5 text-white">
            <LockOpen size={15} className="mt-0.5 shrink-0 text-white" />
            <span>
              Your items stay encrypted on your device. You can change this password later without
              touching your saved items.
            </span>
          </div>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
