import { ulid } from '@kylrix/protocol'
import { useEffect, useState } from 'react'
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
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { sealFields, TOTP_FIELDS } from '../../lib/vault-crypto'
import { workspaceKeyMetadataPatch, workspaceObjectAad } from '../../lib/workspace-keys'
import { buildLocalTotpItem, saveLocalTotpItem } from '../../lib/offline/totp-store'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { useVaultSession } from './VaultSession'

const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

function TotpComposerContent({
  api,
  onSaved,
}: {
  api: SidebarLayerApi
  onSaved?: () => void
}) {
  const { mek, ensureVaultReadyForUse, requireVaultUnlocked, resolveScopeKey } = useVaultSession()
  const { active } = useWorkspace()
  const [accountName, setAccountName] = useState('')
  const [secret, setSecret] = useState('')
  const {
    title: issuer,
    visible: issuerVisible,
    isManual,
    setTitle: setIssuer,
    resetTitle,
  } = useAutoTitle(accountName, TITLE_LIMITS.totp)
  const [url, setUrl] = useState('')
  const [algorithm, setAlgorithm] = useState('SHA1')
  const [digits, setDigits] = useState('6')
  const [period, setPeriod] = useState('30')
  const [advanced, setAdvanced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!mek) void ensureVaultReadyForUse().catch(() => undefined)
  }, [mek, ensureVaultReadyForUse])

  const clearAll = () => {
    resetTitle()
    setAccountName('')
    setSecret('')
    setUrl('')
    setAlgorithm('SHA1')
    setDigits('6')
    setPeriod('30')
    setAdvanced(false)
    setError(null)
  }

  const submit = () => {
    if (busy) return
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
    const digitsNum = Math.floor(Number(digits))
    const periodNum = Math.floor(Number(period))
    const algorithmNorm = algorithm.toUpperCase()
    if (!Number.isFinite(digitsNum) || digitsNum < 4 || digitsNum > 10) {
      setError('Digits must be between 4 and 10')
      return
    }
    if (!Number.isFinite(periodNum) || periodNum < 10 || periodNum > 180) {
      setError('Period must be between 10 and 180 seconds')
      return
    }
    if (!['SHA1', 'SHA256', 'SHA512'].includes(algorithmNorm)) {
      setError('Unsupported algorithm')
      return
    }
    requireVaultUnlocked('Unlock your vault to add a Smart Code', async () => {
      setBusy(true)
      setError(null)
      try {
        const workspaceId = workspaceScopeId(active)
        const keyScopeId = active?.id ?? null
        const itemId = ulid()
        const resolved = await resolveScopeKey(keyScopeId)
        const objectAad =
          resolved.scheme === 'wdek_v1' && resolved.workspaceId && resolved.keyId !== undefined && resolved.epoch !== undefined
            ? workspaceObjectAad({
                workspaceId: resolved.workspaceId,
                objectId: itemId,
                workspaceKeyId: resolved.keyId,
                epoch: resolved.epoch,
              })
            : undefined
        const { encryptedFields, wrappedDek } = await sealFields(
          {
            issuer,
            accountName,
            secretKey: secret.trim().replace(/\s+/g, ''),
            url,
          },
          TOTP_FIELDS,
          resolved.key,
          undefined,
          objectAad,
        )
        const account = issuer.trim() || accountName.trim() || 'Authenticator'
        const metadata = JSON.stringify({
          issuer: encryptedFields.issuer ?? null,
          accountName: encryptedFields.accountName ?? null,
          url: encryptedFields.url ?? null,
          algorithm: algorithmNorm,
          digits: digitsNum,
          period: periodNum,
          dek: wrappedDek,
          isPublic: false,
          isGuest: false,
          isShared: false,
          ...workspaceKeyMetadataPatch(resolved),
        })
        const pending = buildLocalTotpItem({
          id: itemId,
          issuer: encryptedFields.issuer ?? null,
          accountName: encryptedFields.accountName ?? null,
          encryptedSecret: encryptedFields.secretKey ?? '',
          dek: wrappedDek,
          metadata,
          pendingAccount: account,
          url: encryptedFields.url ?? null,
          algorithm: algorithmNorm,
          digits: digitsNum,
          period: periodNum,
          workspaceId,
        })
        await saveLocalTotpItem(pending)
        await enqueuePending('totp', pending.id, 'upsert')
        nudgeSync()
        window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
        onSaved?.()
        api.close()
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not save the authenticator')
      } finally {
        setBusy(false)
      }
    })
  }

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent="#10B981"
      title="New Smart Code"
      subtitle="Encrypted on this device before saving"
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
          <SidebarPrimaryButton
            accent="#6366F1"
            onClick={submit}
            disabled={busy || !issuer.trim() || !accountName.trim() || !secret.trim()}
            className="px-3.5 py-2 text-xs font-extrabold text-[var(--ob-on-tone-fill)]"
          >
            {busy ? 'Saving…' : 'Add Smart Code'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="flex flex-col gap-4"
      >
        {issuerVisible && (
          <SidebarTitleField
            value={issuer}
            onChange={setIssuer}
            maxLength={TITLE_LIMITS.totp}
            placeholder="e.g. GitHub, Google"
            label="Service name"
            auto={!isManual}
          />
        )}
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Account name</SidebarLabel>
          <input
            value={accountName}
            onChange={(event) => setAccountName(event.target.value)}
            placeholder="you@example.com"
            autoComplete="off"
            autoFocus
            maxLength={200}
            className={SIDEBAR_INPUT_NESTED}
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
            className={`${SIDEBAR_INPUT_NESTED} font-mono tracking-wide`}
          />
          <span className="text-[11px] leading-5 text-white">
            Paste the setup key from the service. It is encrypted on this device before saving.
          </span>
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Link</SidebarLabel>
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com"
            maxLength={300}
            className={SIDEBAR_INPUT_NESTED}
          />
        </label>

        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <button
            type="button"
            onClick={() => setAdvanced((value) => !value)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <span className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
              Advanced settings
            </span>
            <span className="text-[11px] font-bold text-white">
              {advanced ? 'Hide' : 'Show'}
            </span>
          </button>
          {advanced && (
            <div className="mt-4 grid gap-3 border-t border-[var(--ob-border)] pt-4 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Algorithm</SidebarLabel>
                <select
                  value={algorithm}
                  onChange={(event) => setAlgorithm(event.target.value)}
                  className={SIDEBAR_INPUT}
                >
                  <option value="SHA1" className="bg-[var(--ob-surface)]">SHA1</option>
                  <option value="SHA256" className="bg-[var(--ob-surface)]">SHA256</option>
                  <option value="SHA512" className="bg-[var(--ob-surface)]">SHA512</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Digits</SidebarLabel>
                <input
                  type="number"
                  min={4}
                  max={10}
                  value={digits}
                  onChange={(event) => setDigits(event.target.value)}
                  className={SIDEBAR_INPUT}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <SidebarLabel>Period (s)</SidebarLabel>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={period}
                  onChange={(event) => setPeriod(event.target.value)}
                  className={SIDEBAR_INPUT}
                />
              </label>
              <p className="text-[11px] leading-5 text-white sm:col-span-3">
                Most services use SHA1, six digits, and 30 seconds. Change these only if your
                service asks for it.
              </p>
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-white">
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
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'totp-composer',
    width: 560,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <TotpComposerContent api={api} onSaved={onSaved} />
    ),
  })
  return null
}
