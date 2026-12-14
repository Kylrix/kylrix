import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarClearButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { createTotpSecret } from '../../server/vault'
import { sealFields, TOTP_FIELDS } from '../../lib/vault-crypto'
import { saveLocalTotpItem } from '../../lib/offline/totp-store'
import type { LocalTotpItem } from '../../lib/offline/totp-store'
import { useVaultSession } from './VaultSession'

function TotpComposerContent({
  api,
  offline,
  onSaved,
}: {
  api: SidebarLayerApi
  offline: boolean
  onSaved?: () => void
}) {
  const { mek } = useVaultSession()
  const [issuer, setIssuer] = useState('')
  const [accountName, setAccountName] = useState('')
  const [secret, setSecret] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearAll = () => {
    setIssuer('')
    setAccountName('')
    setSecret('')
    setAdvanced(false)
    setError(null)
  }

  const submit = async () => {
    if (busy) return
    if (!mek) {
      setError('Unlock your vault first')
      return
    }
    if (!issuer.trim()) {
      setError('Add the service name')
      return
    }
    if (!accountName.trim()) {
      setError('Add the account name')
      return
    }
    if (!secret.trim()) {
      setError('Paste the setup key')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          issuer,
          accountName,
          secretKey: secret.trim().replace(/\s+/g, ''),
        },
        TOTP_FIELDS,
        mek,
      )
      const account = issuer.trim() || accountName.trim() || 'Authenticator'
      const metadata = JSON.stringify({
        issuer: encryptedFields.issuer ?? null,
        accountName: encryptedFields.accountName ?? null,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        dek: wrappedDek,
      })
      try {
        if (offline) throw new Error('offline')
        await createTotpSecret({
          data: {
            account,
            encryptedSecret: encryptedFields.secretKey ?? '',
            metadata,
          },
        })
      } catch {
        const pending: LocalTotpItem = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          encryptedSecret: encryptedFields.secretKey ?? '',
          accountName: encryptedFields.accountName ?? null,
          issuer: encryptedFields.issuer ?? null,
          url: null,
          dek: wrappedDek,
          algorithm: 'SHA1',
          digits: 6,
          period: 30,
          localOnly: true,
          pendingKind: 'create',
          pendingAccount: account,
          pendingMetadata: metadata,
        }
        await saveLocalTotpItem(pending)
      }
      window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
      onSaved?.()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the authenticator')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent="#10B981"
      title="New Smart Code"
      subtitle={offline ? 'Saves on this device' : 'Encrypted on this device before saving'}
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
          <SidebarPrimaryButton
            accent="#6366F1"
            onClick={() => void submit()}
            disabled={busy || !mek || !issuer.trim() || !accountName.trim() || !secret.trim()}
            className="px-3.5 py-2 text-xs font-extrabold text-white"
          >
            {busy ? 'Saving…' : 'Add Smart Code'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Issuer</SidebarLabel>
          <input
            value={issuer}
            onChange={(event) => setIssuer(event.target.value)}
            placeholder="e.g. GitHub, Google"
            autoFocus
            maxLength={120}
            className={SIDEBAR_INPUT}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Account name</SidebarLabel>
          <input
            value={accountName}
            onChange={(event) => setAccountName(event.target.value)}
            placeholder="you@example.com"
            autoComplete="off"
            maxLength={200}
            className={SIDEBAR_INPUT}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Secure key</SidebarLabel>
          <input
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            placeholder="Paste the setup key"
            autoComplete="off"
            spellCheck={false}
            className={`${SIDEBAR_INPUT} font-mono tracking-wide`}
          />
          <span className="text-[11px] leading-5 text-white/35">
            Paste the setup key from the service. It is encrypted on this device before saving.
          </span>
        </label>

        <div className="rounded-2xl border border-white/[0.06] bg-[#0A0908] p-3.5">
          <button
            type="button"
            onClick={() => setAdvanced((value) => !value)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="font-mono text-[10px] font-bold tracking-widest text-white/40 uppercase">
              Advanced settings
            </span>
            <span className="text-[11px] font-bold text-white/50">
              {advanced ? 'Hide' : 'Show'}
            </span>
          </button>
          {advanced && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Digits</SidebarLabel>
                <input value="6" disabled className={`${SIDEBAR_INPUT} opacity-50`} />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Period (seconds)</SidebarLabel>
                <input value="30" disabled className={`${SIDEBAR_INPUT} opacity-50`} />
              </label>
              <p className="text-[11px] leading-5 text-white/35 sm:col-span-2">
                Standard six-digit codes refresh every 30 seconds.
              </p>
            </div>
          )}
        </div>

        {!mek && (
          <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-300">
            Unlock your vault before adding a Smart Code.
          </p>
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

export function TotpComposer({
  open,
  onClose,
  offline,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  offline: boolean
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'totp-composer',
    width: 560,
    render: (api) => (
      <TotpComposerContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        offline={offline}
        onSaved={onSaved}
      />
    ),
  })
  return null
}
