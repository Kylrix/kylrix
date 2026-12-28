import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import { sealFields, TOTP_FIELDS } from '../../lib/vault-crypto'
import { workspaceKeyMetadataPatch, workspaceObjectAadsForKey } from '../../lib/workspace-keys'
import { buildLocalTotpItem, deleteLocalTotpItem, saveLocalTotpItem } from '../../lib/offline/totp-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { useVaultSession } from './vault-session-context'

const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

function TotpComposerContent({
  api,
  onSaved,
}: {
  api: SidebarLayerApi
  onSaved?: () => void
}) {
  const { mek, ensureVaultReadyForUse, resolveScopeKey } = useVaultSession()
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
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const itemIdRef = useRef(ulid())
  const notifiedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const valuesRef = useRef({ issuer, accountName, secret, url, algorithm, digits, period })
  valuesRef.current = { issuer, accountName, secret, url, algorithm, digits, period }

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
    setSaved(false)
    const draftId = itemIdRef.current
    itemIdRef.current = ulid()
    void deleteLocalTotpItem(draftId).catch(() => undefined)
    void cancelPending('totp', draftId).catch(() => undefined)
  }

  const persistDraft = async (typing = true) => {
    const v = valuesRef.current
    if (!v.issuer.trim() || !v.accountName.trim() || !v.secret.trim() || savingRef.current) {
      dirtyRef.current = false
      return
    }
    const digitsNum = Math.floor(Number(v.digits))
    const periodNum = Math.floor(Number(v.period))
    const algorithmNorm = v.algorithm.toUpperCase()
    if (
      !Number.isFinite(digitsNum) ||
      digitsNum < 4 ||
      digitsNum > 10 ||
      !Number.isFinite(periodNum) ||
      periodNum < 10 ||
      periodNum > 180 ||
      !['SHA1', 'SHA256', 'SHA512'].includes(algorithmNorm)
    ) {
      dirtyRef.current = false
      return
    }
    const activeMek = mek ?? (await ensureVaultReadyForUse().catch(() => null))
    if (!activeMek) {
      dirtyRef.current = false
      setError('Unlock your vault to autosave Smart Codes')
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      const workspaceId = workspaceScopeId(active)
      const keyScopeId = active?.id ?? null
      const itemId = itemIdRef.current
      const resolved = await resolveScopeKey(keyScopeId)
      const aads = workspaceObjectAadsForKey(resolved, itemId, 2)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          issuer: v.issuer,
          accountName: v.accountName,
          secretKey: v.secret.trim().replace(/\s+/g, ''),
          url: v.url,
        },
        TOTP_FIELDS,
        resolved.key,
        undefined,
        aads?.dataAad,
        aads?.dekAad,
      )
      const account = v.issuer.trim()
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
      await enqueuePending('totp', pending.id, 'upsert', { typing })
      nudgeSync({ typing })
      if (!notifiedRef.current) {
        notifiedRef.current = true
        window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
        onSaved?.()
      }
      setError(null)
      setSaved(true)
      dirtyRef.current = false
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the authenticator')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    if (!issuer.trim() || !accountName.trim() || !secret.trim()) return
    dirtyRef.current = true
    setSaved(false)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 700)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [issuer, accountName, secret, url, algorithm, digits, period])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (dirtyRef.current) void persistRef.current(false)
    }
  }, [])

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent="#10B981"
      title="New Smart Code"
      subtitle="Encrypted on this device before saving"
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectSessionActions
            kind="totp"
            id={itemIdRef.current}
            title={issuer.trim() || 'Untitled auth code'}
            workspaceId={workspaceScopeId(active) ?? null}
          />
          <SidebarClearButton onClick={clearAll} disabled={saving} />
        </div>
      }
      footer={
        <span className="font-mono text-[10px] text-white">
          {saving ? 'Saving…' : saved ? 'Saved automatically' : 'Changes save automatically'}
        </span>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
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
