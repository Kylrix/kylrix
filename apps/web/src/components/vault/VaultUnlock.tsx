import { useState } from 'react'
import { Eye, EyeOff, KeyRound, Lock, LockOpen } from 'lucide-react'
import { deriveMekFromMasterPassword } from '../../lib/vault-crypto'
import type { VaultKeychainEntry } from '../../server/vault'

export function VaultUnlock({
  keychain,
  onUnlock,
}: {
  keychain: VaultKeychainEntry[]
  onUnlock: (mek: Uint8Array<ArrayBuffer>) => void
}) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState(false)

  const entry =
    keychain.find((item) => item.type === 'password' && !item.isPending) ??
    keychain.find((item) => item.type === 'password')

  if (!entry) {
    return (
      <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
        <KeyRound size={20} className="text-[var(--ob-text-subtle)]" />
        <h2 className="mt-3 text-sm font-semibold text-[var(--ob-text-strong)]">
          No master password on this account yet
        </h2>
        <p className="mt-1 max-w-md text-sm text-[var(--ob-text-muted)]">
          Set up your vault in a Kylrix app once. After that you can unlock and read your secrets
          here, decrypted on this device.
        </p>
      </div>
    )
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !password) return
    setBusy(true)
    setError(null)
    try {
      const mek = await deriveMekFromMasterPassword({
        password,
        salt: entry.salt,
        wrappedKey: entry.wrappedKey,
        params: entry.params,
        isArgon: entry.isArgon,
      })
      if (!mek) {
        setError('That master password did not unlock the vault.')
        return
      }
      setPassword('')
      onUnlock(mek)
    } catch {
      setError('Could not unlock the vault on this device.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6"
    >
      <div className="flex items-center gap-2">
        <Lock size={18} className="text-[var(--ob-primary)]" />
        <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Unlock your vault</h2>
      </div>
      <p className="mt-1 max-w-md text-sm text-[var(--ob-text-muted)]">
        Enter your master password. It is used on this device only to decrypt names and fields —
        it is never sent to the server.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <input
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Master password"
            autoComplete="current-password"
            className="h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] pl-3 pr-10 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <button
            type="button"
            onClick={() => setShow((value) => !value)}
            aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        <button
          type="submit"
          disabled={busy || !password}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <LockOpen size={15} />
          {busy ? 'Unlocking…' : 'Unlock'}
        </button>
      </div>
      {error && (
        <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}
    </form>
  )
}
