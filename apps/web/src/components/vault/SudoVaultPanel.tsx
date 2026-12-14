import { useEffect, useState } from 'react'
import { Eye, EyeOff, KeyRound, Lock, LockOpen, ShieldCheck } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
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

type Mode = 'checking' | 'unlock' | 'setup' | 'change' | 'blocked'

export function SudoVaultPanel({
  api,
  intent,
  reason,
  onCancel,
  onSuccess,
}: {
  api: SidebarLayerApi
  intent?: SudoIntent
  reason?: string
  onCancel: () => void
  onSuccess: () => void
}) {
  const {
    mek,
    ensureVaultReadyForUse,
    unlockWithPassword,
    setupVault,
    changeMasterPassword,
    refreshKeychain,
    refreshStatus,
  } = useVaultSession()
  const [mode, setMode] = useState<Mode>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blockedMessage, setBlockedMessage] = useState('')
  const [changeAfterUnlock, setChangeAfterUnlock] = useState(false)

  useEffect(() => {
    let cancelled = false
    const inspect = async () => {
      try {
        const [rows, current] = await Promise.all([refreshKeychain(), refreshStatus()])
        if (cancelled) return
        const hasPassword = rows.some((item) => item.type === 'password')
        if (mek) {
          setMode(intent === 'change-masterpass' ? 'change' : 'unlock')
          if (intent !== 'change-masterpass') onSuccess()
          return
        }
        try {
          const ready = await ensureVaultReadyForUse()
          if (cancelled) return
          if (ready) {
            onSuccess()
            return
          }
        } catch {
          /* fall through to manual unlock */
        }
        if (cancelled) return
        if (hasPassword) {
          setMode('unlock')
          setChangeAfterUnlock(intent === 'change-masterpass')
          return
        }
        if (current.personalKeychain) {
          setMode('blocked')
          setBlockedMessage(
            'This account already uses another unlock method. Unlock it with your passkey or existing device first.',
          )
          return
        }
        if (intent === 'setup') {
          setMode('setup')
          return
        }
        setMode(hasPassword ? 'unlock' : 'setup')
      } catch {
        if (!cancelled) {
          setMode('unlock')
          setError('Could not check your vault status. Try again.')
        }
      }
    }
    void inspect()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSubmit = async () => {
    if (busy || mode === 'checking' || mode === 'blocked') return
    if (mode === 'unlock') {
      if (!password) return
      setBusy(true)
      setError(null)
      try {
        await unlockWithPassword(password)
        setPassword('')
        if (changeAfterUnlock) {
          setChangeAfterUnlock(false)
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
        await changeMasterPassword(password)
      }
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
        : 'Confirm it is you to view encrypted items'

  return (
    <SidebarFrame
      icon={mode === 'change' ? <KeyRound size={15} /> : <Lock size={15} />}
      accent="#10B981"
      title={title}
      subtitle={subtitle}
      onClose={onCancel}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={onCancel} disabled={busy}>
            Cancel
          </SidebarGhostButton>
          {mode !== 'blocked' && mode !== 'checking' && (
            <SidebarPrimaryButton
              accent="#10B981"
              onClick={() => void handleSubmit()}
              disabled={
                busy ||
                !password ||
                (mode !== 'unlock' && (!confirm || password.length < VAULT_MIN_PASSWORD_LENGTH))
              }
              className="text-white"
            >
              {busy
                ? mode === 'unlock'
                  ? 'Unlocking…'
                  : 'Saving…'
                : mode === 'unlock'
                  ? 'Unlock'
                  : mode === 'setup'
                    ? 'Create vault'
                    : 'Save password'}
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
          <SidebarCard className="text-xs leading-5 text-white/65">{reason}</SidebarCard>
        )}

        {mode === 'checking' && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0A0908] px-3.5 py-3 text-sm text-white/60">
            <ShieldCheck size={16} className="text-[#10B981]" />
            <span>Checking your vault…</span>
          </div>
        )}

        {mode === 'blocked' && (
          <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-300">
            {blockedMessage}
          </p>
        )}

        {(mode === 'unlock' || mode === 'change') && (
          <>
            {mode === 'change' && (
              <p className="text-xs leading-5 text-white/45">
                Your saved items stay encrypted with the same vault key. Only the password that
                unlocks it changes.
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>{mode === 'change' ? 'New master password' : 'Master password'}</SidebarLabel>
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === 'change' ? 'New master password' : 'Enter master password'}
                  autoFocus
                  autoComplete={mode === 'change' ? 'new-password' : 'current-password'}
                  className={`${SIDEBAR_INPUT} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShow((value) => !value)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white/40 hover:text-white"
                >
                  {show ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </label>
          </>
        )}

        {mode === 'unlock' && (
          <p className="text-xs leading-5 text-white/40">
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
                className={SIDEBAR_INPUT}
              />
            </label>
            <p className="text-xs leading-5 text-white/40">
              Use at least {VAULT_MIN_PASSWORD_LENGTH} characters. We cannot recover this password
              if you forget it.
            </p>
          </>
        )}

        {mode === 'setup' && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#10B981]/20 bg-[#10B981]/[0.06] px-3.5 py-3 text-xs leading-5 text-white/60">
            <LockOpen size={15} className="mt-0.5 shrink-0 text-[#10B981]" />
            <span>
              Your items stay encrypted on your device. You can change this password later without
              touching your saved items.
            </span>
          </div>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
