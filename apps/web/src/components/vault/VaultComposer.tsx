import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { Lock } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarClearButton,
  SidebarFrame,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { sealFields, VAULT_ENCRYPTED_FIELDS } from '../../lib/vault-crypto'
import { workspaceKeyMetadataPatch, workspaceObjectAadsForKey } from '../../lib/workspace-keys'
import { buildLocalVaultItem, deleteLocalVaultItem, saveLocalVaultItem } from '../../lib/offline/vault-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { useVaultSession } from './vault-session-context'
import {
  VaultSecretFields,
  VaultTypePicker,
  resolveVaultTypeKey,
} from './VaultSecretFields'
import type {
  VaultDraftCustomField,
  VaultSecretFieldPatch,
  VaultSecretFieldValues,
  VaultType,
} from './VaultSecretFields'

function VaultComposerContent({
  api,
  onSaved,
}: {
  api: SidebarLayerApi
  onSaved?: () => void
}) {
  const { mek, ensureVaultReadyForUse, resolveScopeKey } = useVaultSession()
  const { active } = useWorkspace()
  const [type, setType] = useState<VaultType>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [customFields, setCustomFields] = useState<VaultDraftCustomField[]>([])
  const [cardNumber, setCardNumber] = useState('')
  const [cardholderName, setCardholderName] = useState('')
  const [cardExpiry, setCardExpiry] = useState('')
  const [cardCVV, setCardCVV] = useState('')
  const [cardPIN, setCardPIN] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const itemIdRef = useRef(ulid())
  const notifiedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const firstEnvKey =
    customFields.map((field) => field.label.trim()).find(Boolean) ??
    notes.match(/(?:^|\n)\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1] ??
    ''
  const autoSource =
    type === 'env'
      ? firstEnvKey
      : type === 'card'
        ? cardholderName.trim() || notes.trim()
        : type === 'note' || type === 'password'
          ? notes.trim()
          : username.trim() || url.trim() || notes.trim()
  const {
    title: name,
    isManual,
    setTitle: setName,
    resetTitle,
  } = useAutoTitle(autoSource, TITLE_LIMITS.vault)
  const valuesRef = useRef({
    type, name, username, password, url, notes, customFields, cardNumber, cardholderName,
    cardExpiry, cardCVV, cardPIN,
  })
  valuesRef.current = {
    type, name, username, password, url, notes, customFields, cardNumber, cardholderName,
    cardExpiry, cardCVV, cardPIN,
  }

  useEffect(() => {
    if (!mek) void ensureVaultReadyForUse().catch(() => undefined)
  }, [mek, ensureVaultReadyForUse])

  const clearAll = () => {
    setType('login')
    resetTitle()
    setUsername('')
    setPassword('')
    setUrl('')
    setNotes('')
    setCustomFields([])
    setCardNumber('')
    setCardholderName('')
    setCardExpiry('')
    setCardCVV('')
    setCardPIN('')
    setError(null)
    setSaved(false)
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    dirtyRef.current = false
    const draftId = itemIdRef.current
    itemIdRef.current = ulid()
    notifiedRef.current = false
    void deleteLocalVaultItem(draftId).catch(() => undefined)
    void cancelPending('vault', draftId).catch(() => undefined)
  }

  const selectType = (next: VaultType) => {
    setType(next)
    if (next === 'env' && customFields.length === 0) {
      setCustomFields([{ id: ulid(), label: '', value: '' }])
    }
  }

  const fieldValues: VaultSecretFieldValues = {
    username,
    password,
    url,
    notes,
    customFields,
    cardNumber,
    cardholderName,
    cardExpiry,
    cardCVV,
    cardPIN,
  }

  const updateFields = (patch: VaultSecretFieldPatch) => {
    if (patch.username !== undefined) setUsername(patch.username)
    if (patch.password !== undefined) setPassword(patch.password)
    if (patch.url !== undefined) setUrl(patch.url)
    if (patch.notes !== undefined) setNotes(patch.notes)
    if (patch.customFields !== undefined) setCustomFields(patch.customFields)
    if (patch.cardNumber !== undefined) setCardNumber(patch.cardNumber)
    if (patch.cardholderName !== undefined) setCardholderName(patch.cardholderName)
    if (patch.cardExpiry !== undefined) setCardExpiry(patch.cardExpiry)
    if (patch.cardCVV !== undefined) setCardCVV(patch.cardCVV)
    if (patch.cardPIN !== undefined) setCardPIN(patch.cardPIN)
  }

  const persistDraft = async (typing = true) => {
    const v = valuesRef.current
    const hasContent = Boolean(
      v.name.trim() ||
        v.username.trim() ||
        v.password.trim() ||
        v.url.trim() ||
        v.notes.trim() ||
        v.cardNumber.trim() ||
        v.cardholderName.trim() ||
        v.cardExpiry.trim() ||
        v.cardCVV.trim() ||
        v.cardPIN.trim() ||
        v.customFields.some((field) => field.label.trim() || field.value.trim()),
    )
    if (!hasContent || savingRef.current) {
      dirtyRef.current = false
      return
    }
    const activeMek = mek ?? (await ensureVaultReadyForUse().catch(() => null))
    if (!activeMek) {
      dirtyRef.current = false
      setError('Unlock your vault to autosave secrets')
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      const customPayload = v.customFields
        .map((field) => ({ id: field.id, label: field.label.trim(), value: field.value }))
        .filter((field) => field.label || field.value.trim())
      const typeKey = resolveVaultTypeKey(v.type)
      const credentialType = typeKey === 'login' || typeKey === 'password' || typeKey === 'api_key'
      const workspaceId = workspaceScopeId(active)
      const keyScopeId = active?.id ?? null
      const itemId = itemIdRef.current
      const resolved = await resolveScopeKey(keyScopeId)
      const aads = workspaceObjectAadsForKey(resolved, itemId, 2)
      const { encryptedFields, wrappedDek } = await sealFields(
        {
          name: v.name,
          username: typeKey === 'login' || typeKey === 'api_key' ? v.username : '',
          password: credentialType ? v.password : '',
          url: typeKey === 'login' || typeKey === 'api_key' ? v.url : '',
          notes: v.notes,
          customFields: customPayload.length > 0 ? JSON.stringify(customPayload) : '',
          cardNumber: typeKey === 'card' ? v.cardNumber : '',
          cardholderName: typeKey === 'card' ? v.cardholderName : '',
          cardExpiry: typeKey === 'card' ? v.cardExpiry : '',
          cardCVV: typeKey === 'card' ? v.cardCVV : '',
          cardPIN: typeKey === 'card' ? v.cardPIN : '',
        },
        VAULT_ENCRYPTED_FIELDS,
        resolved.key,
        undefined,
        aads?.dataAad,
        aads?.dekAad,
      )
      const metadata = JSON.stringify({
        itemType: typeKey,
        dek: wrappedDek,
        isPublic: false,
        isGuest: false,
        isShared: false,
        ...workspaceKeyMetadataPatch(resolved),
      })
      const fields = {
        username: encryptedFields.username ?? null,
        password: encryptedFields.password ?? null,
        url: encryptedFields.url ?? null,
        notes: encryptedFields.notes ?? null,
        customFields: encryptedFields.customFields ?? null,
        cardNumber: encryptedFields.cardNumber ?? null,
        cardholderName: encryptedFields.cardholderName ?? null,
        cardExpiry: encryptedFields.cardExpiry ?? null,
        cardCVV: encryptedFields.cardCVV ?? null,
        cardPIN: encryptedFields.cardPIN ?? null,
      }
      const pending = buildLocalVaultItem({
        id: itemId,
        type: typeKey,
        name: encryptedFields.name ?? v.name.trim(),
        fields,
        metadata,
        dek: wrappedDek,
        workspaceId,
      })
      await saveLocalVaultItem(pending)
      await enqueuePending('vault', pending.id, 'upsert', { typing })
      nudgeSync({ typing })
      if (!notifiedRef.current) {
        notifiedRef.current = true
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
        onSaved?.()
      }
      setError(null)
      setSaved(true)
      dirtyRef.current = false
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the item')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const hasContent = Boolean(
      name.trim() ||
        username.trim() ||
        password.trim() ||
        url.trim() ||
        notes.trim() ||
        cardNumber.trim() ||
        cardholderName.trim() ||
        cardExpiry.trim() ||
        cardCVV.trim() ||
        cardPIN.trim() ||
        customFields.some((field) => field.label.trim() || field.value.trim()),
    )
    if (!hasContent) return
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
  }, [
    type,
    name,
    username,
    password,
    url,
    notes,
    customFields,
    cardNumber,
    cardholderName,
    cardExpiry,
    cardCVV,
    cardPIN,
  ])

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
      icon={<Lock size={15} />}
      accent="#10B981"
      title="New Secret"
      subtitle="Encrypted on this device before saving"
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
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
        <SidebarTitleField
          value={name}
          onChange={setName}
          maxLength={TITLE_LIMITS.vault}
          placeholder="Item name"
          label="Item name"
          auto={!isManual}
        />

        <VaultTypePicker value={type} onChange={selectType} />

        <VaultSecretFields
          type={type}
          value={fieldValues}
          onChange={updateFields}
          autoFocus
        />

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

export function VaultComposer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'vault-composer',
    width: 520,
    presentation: 'fullscreen',
    onClose,
    render: (api) => (
      <VaultComposerContent api={api} onSaved={onSaved} />
    ),
  })
  return null
}

