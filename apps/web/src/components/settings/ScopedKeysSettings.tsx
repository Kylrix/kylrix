import { useEffect, useRef, useState } from 'react'
import { Check, Copy, KeyRound, Plus, Trash2, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import {
  createCollaboratorToken,
  listCollaboratorObjects,
  revokeCollaboratorToken,
  updateCollaboratorToken,
} from '../../server/access'
import type { CollaboratorObjectOption } from '../../server/access'
import type { TokenView } from '../../server/pats'

type KeyAccess = 'viewer' | 'editor' | 'admin'

type Target = {
  resourceType: string
  resourceId: string
  title: string
}

const ACCESS_OPTIONS: { value: KeyAccess; label: string; hint: string }[] = [
  { value: 'viewer', label: 'Read', hint: 'View only' },
  { value: 'editor', label: 'Write', hint: 'View and edit' },
  { value: 'admin', label: 'Admin', hint: 'Full control' },
]

const EXPIRY_OPTIONS: { days: number; label: string }[] = [
  { days: 0, label: 'Never' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
]

const OBJECT_TYPES: { value: string; label: string }[] = [
  { value: 'note', label: 'Ideas' },
  { value: 'goal', label: 'Goals' },
  { value: 'event', label: 'Events' },
  { value: 'form', label: 'Forms' },
  { value: 'flow', label: 'Flows' },
  { value: 'vault', label: 'Secrets' },
  { value: 'totp', label: 'Auth codes' },
  { value: 'workspace', label: 'Workspaces' },
  { value: 'agent_session', label: 'Agent sessions' },
]

function typeLabel(type: string): string {
  const canonical = String(type || '').trim().toLowerCase()
  const known = OBJECT_TYPES.find((option) => option.value === canonical)
  if (known) return known.label
  if (canonical === 'idea') return 'Ideas'
  if (canonical === 'secret' || canonical === 'credential') return 'Secrets'
  return canonical.replace(/_/g, ' ') || 'Object'
}

function accessValue(value?: string): KeyAccess {
  const key = String(value || '').toLowerCase()
  if (key === 'editor' || key === 'write') return 'editor'
  if (key === 'admin' || key === 'manage' || key === 'owner') return 'admin'
  return 'viewer'
}

function formatExactDate(value?: string | null) {
  if (!value) return 'Never used'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Never used'
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function statusOf(token: TokenView) {
  const grant = token.grant
  if (token.status === 'revoked' || grant?.revokedAt) return 'Revoked'
  if (token.expiresAt && new Date(token.expiresAt).getTime() <= Date.now()) return 'Expired'
  if (grant?.expiresAt && new Date(grant.expiresAt).getTime() <= Date.now()) return 'Expired'
  return 'Active'
}

function grantTargets(token: TokenView): Array<{ resourceType: string; resourceId: string }> {
  if (token.grant?.resources.length) return token.grant.resources
  if (token.grant) {
    return [
      {
        resourceType: token.grant.resourceType,
        resourceId: token.grant.resourceId,
      },
    ]
  }
  return []
}

export function ScopedKeysSettings({
  initialKeys,
  onKeysChange,
}: {
  initialKeys: TokenView[]
  onKeysChange?: (keys: TokenView[]) => void
}) {
  const [keys, setKeys] = useState(initialKeys)
  const keysRef = useRef(keys)
  keysRef.current = keys
  useEffect(() => {
    setKeys(initialKeys)
  }, [initialKeys])

  const [createOpen, setCreateOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)

  const commitKeys = (next: TokenView[]) => {
    keysRef.current = next
    setKeys(next)
    onKeysChange?.(next)
  }

  const changeAccess = async (tokenId: string, next: KeyAccess) => {
    setBusyId(tokenId)
    setError(null)
    try {
      const updated = await updateCollaboratorToken({ data: { id: tokenId, permission: next } })
      commitKeys(keysRef.current.map((row) => (row.id === tokenId ? updated : row)))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to update key permissions')
    } finally {
      setBusyId(null)
    }
  }

  const revoke = async (tokenId: string) => {
    setBusyId(tokenId)
    setError(null)
    try {
      await revokeCollaboratorToken({ data: { id: tokenId } })
      setConfirmRevokeId(null)
      commitKeys(
        keysRef.current.map((row) =>
          row.id === tokenId
            ? {
                ...row,
                status: 'revoked' as const,
                grant: row.grant
                  ? { ...row.grant, revokedAt: new Date().toISOString() }
                  : row.grant,
              }
            : row,
        ),
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to revoke scoped key')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-white">
            {keys.length > 0
              ? `${keys.length} scoped key${keys.length === 1 ? '' : 's'}`
              : 'No scoped keys yet'}
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null)
              setCreateOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]"
          >
            <Plus size={13} />
            Create scoped key
          </button>
        </div>

        {error && <p className="text-xs font-medium text-white">{error}</p>}

        {keys.length > 0 && (
          <ul className="flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
            {keys.map((token) => {
              const status = statusOf(token)
              const active = status === 'Active'
              const currentAccess = accessValue(token.grant?.permission)
              const targets = grantTargets(token)
              const working = busyId === token.id
              return (
                <li key={token.id} className="flex flex-col gap-2.5 px-3.5 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--ob-text-strong)]">
                        {token.name || 'Untitled key'}
                        <span className="ml-2 font-mono text-[11px] text-white">
                          {token.prefix ? `${token.prefix}…` : token.id}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-white">
                        {targets.length} object{targets.length === 1 ? '' : 's'} ·{' '}
                        {token.lastUsedAt
                          ? `used ${formatExactDate(token.lastUsedAt)}`
                          : 'never used'}
                        {token.expiresAt ? ` · expires ${formatExactDate(token.expiresAt)}` : ''}
                      </p>
                      {targets.length > 0 && (
                        <p className="mt-1 truncate font-mono text-[10px] text-white">
                          {targets
                            .map((target) => `${typeLabel(target.resourceType)} · ${target.resourceId}`)
                            .join(', ')}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        active
                          ? 'border-emerald-500/25 bg-emerald-500/10 text-white'
                          : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white'
                      }`}
                    >
                      {status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                        Access
                      </span>
                      {ACCESS_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          disabled={!active || working}
                          onClick={() => void changeAccess(token.id, option.value)}
                          className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                            currentAccess === option.value
                              ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                              : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                    {confirmRevokeId === token.id ? (
                      <div className="flex items-center gap-1.5">
                        <SidebarGhostButton
                          onClick={() => setConfirmRevokeId(null)}
                          disabled={working}
                        >
                          Cancel
                        </SidebarGhostButton>
                        <button
                          type="button"
                          disabled={working}
                          onClick={() => void revoke(token.id)}
                          className="cursor-pointer rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-2 text-xs font-bold text-white transition-all hover:bg-red-500/25 disabled:opacity-40"
                        >
                          {working ? 'Revoking…' : 'Revoke'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!active || working}
                        onClick={() => setConfirmRevokeId(token.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:border-[var(--ob-danger)]/40 disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        Revoke
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <CreateScopedKeySidebar
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(view) => {
          commitKeys([view, ...keysRef.current.filter((row) => row.id !== view.id)])
        }}
      />
    </>
  )
}

function CreateScopedKeySidebar({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (view: TokenView) => void
}) {
  useSidebarPanel(open, {
    key: 'create-scoped-key',
    width: 500,
    presentation: 'bottom',
    mobileHeight: 90,
    onClose,
    render: (api) => <CreateScopedKeyContent api={api} onCreated={onCreated} />,
  })
  return null
}

function CreateScopedKeyContent({
  api,
  onCreated,
}: {
  api: SidebarLayerApi
  onCreated: (view: TokenView) => void
}) {
  const [name, setName] = useState('')
  const [selectedType, setSelectedType] = useState(OBJECT_TYPES[0].value)
  const [options, setOptions] = useState<CollaboratorObjectOption[]>([])
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [optionsError, setOptionsError] = useState<string | null>(null)
  const [manualId, setManualId] = useState('')
  const [targets, setTargets] = useState<Target[]>([])
  const [access, setAccess] = useState<KeyAccess>('viewer')
  const [expiryDays, setExpiryDays] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ token: string; view: TokenView } | null>(null)
  const [copied, setCopied] = useState(false)
  const creatingRef = useRef(false)

  useEffect(() => {
    let active = true
    void listCollaboratorObjects()
      .then((rows) => {
        if (!active) return
        setOptions(rows)
        setOptionsLoading(false)
      })
      .catch((caught) => {
        if (!active) return
        setOptionsError(
          caught instanceof Error ? caught.message : 'Could not load your objects',
        )
        setOptionsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const targetKey = (type: string, id: string) => `${type}:${id}`
  const selectedSet = new Set(
    targets.map((target) => targetKey(target.resourceType, target.resourceId)),
  )
  const visibleOptions = options.filter((option) => option.resourceType === selectedType)

  const addTarget = (target: Target) => {
    setError(null)
    const key = targetKey(target.resourceType, target.resourceId)
    if (selectedSet.has(key)) return
    if (targets.length >= 50) {
      setError('A scoped key can include up to 50 objects')
      return
    }
    setTargets([...targets, target])
  }

  const toggleOption = (option: CollaboratorObjectOption) => {
    setError(null)
    const key = targetKey(option.resourceType, option.resourceId)
    if (selectedSet.has(key)) {
      setTargets(targets.filter((row) => targetKey(row.resourceType, row.resourceId) !== key))
      return
    }
    if (targets.length >= 50) {
      setError('A scoped key can include up to 50 objects')
      return
    }
    setTargets([
      ...targets,
      {
        resourceType: option.resourceType,
        resourceId: option.resourceId,
        title: option.title,
      },
    ])
  }

  const addManualId = () => {
    const resourceId = manualId.trim()
    if (!resourceId) return
    const match = options.find(
      (option) => option.resourceType === selectedType && option.resourceId === resourceId,
    )
    addTarget({
      resourceType: selectedType,
      resourceId,
      title: match?.title || resourceId,
    })
    setManualId('')
  }

  const removeTarget = (index: number) => {
    setTargets((current) => current.filter((_, i) => i !== index))
  }

  const create = async () => {
    if (creatingRef.current || targets.length === 0) return
    creatingRef.current = true
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await createCollaboratorToken({
        data: {
          name: name.trim(),
          resourceType: targets[0].resourceType,
          resourceId: targets[0].resourceId,
          resources: targets.map(({ resourceType, resourceId }) => ({ resourceType, resourceId })),
          permission: access,
          expiresInDays: expiryDays,
        },
      })
      setCreated({ token: result.token, view: result.view })
      onCreated(result.view)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to create scoped key')
    } finally {
      creatingRef.current = false
      setBusy(false)
    }
  }

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy automatically. Select and copy the key manually.')
    }
  }

  if (created) {
    const createdTargets = grantTargets(created.view)
    return (
      <SidebarFrame
        icon={<KeyRound size={15} />}
        accent="#6366F1"
        title="Scoped key created"
        subtitle="Copy it now — it will not be shown again"
        onClose={() => api.close()}
        footer={
          <SidebarPrimaryButton onClick={() => api.close()} accent="#6366F1" className="w-full">
            I saved it
          </SidebarPrimaryButton>
        }
      >
        <div className="flex flex-col gap-4">
          <SidebarCard className="border-emerald-500/25">
            <p className="text-xs leading-5 font-medium text-white">
              This key only works for the {createdTargets.length}{' '}
              {createdTargets.length === 1 ? 'object' : 'objects'} you selected. Store it
              somewhere safe before closing this panel.
            </p>
            {createdTargets.length > 0 && (
              <p className="mt-2 font-mono text-[10px] break-all text-white">
                {createdTargets
                  .map((target) => `${typeLabel(target.resourceType)} · ${target.resourceId}`)
                  .join(', ')}
              </p>
            )}
          </SidebarCard>
          <div className="flex flex-col gap-1.5">
            <SidebarLabel>Your new scoped key</SidebarLabel>
            <code className="block w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 font-mono text-xs leading-5 break-all text-white select-all">
              {created.token}
            </code>
          </div>
          <SidebarGhostButton onClick={() => void copyToken(created.token)} className="w-full">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy key'}
          </SidebarGhostButton>
          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
              {error}
            </p>
          )}
        </div>
      </SidebarFrame>
    )
  }

  return (
    <SidebarFrame
      icon={<KeyRound size={15} />}
      accent="#6366F1"
      title="Create scoped key"
      subtitle="Pick the exact object types and IDs this key can access"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void create()}
            disabled={busy || targets.length === 0}
            accent="#6366F1"
            className="flex-[1.4]"
          >
            {busy ? 'Creating…' : 'Create scoped key'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Key name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Deploy pipeline"
            maxLength={160}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Object type</SidebarLabel>
            <span className="font-mono text-[10px] text-white">{typeLabel(selectedType)}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {OBJECT_TYPES.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setSelectedType(option.value)}
                className={`cursor-pointer rounded-xl border px-2 py-2 text-[11px] font-bold transition-all ${
                  selectedType === option.value
                    ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Select {typeLabel(selectedType)}</SidebarLabel>
            <span className="font-mono text-[10px] text-white">
              {visibleOptions.length} available
            </span>
          </div>
          <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1">
            {optionsLoading ? (
              <p className="px-2 py-4 text-center font-mono text-[10px] text-white">
                Loading objects…
              </p>
            ) : optionsError ? (
              <p className="px-2 py-4 text-center text-[11px] leading-5 text-white">
                {optionsError}. Add an object by ID below.
              </p>
            ) : visibleOptions.length === 0 ? (
              <p className="px-2 py-4 text-center text-[11px] leading-5 text-white">
                No {typeLabel(selectedType).toLowerCase()} found. Add one by ID below.
              </p>
            ) : (
              visibleOptions.map((option) => {
                const key = targetKey(option.resourceType, option.resourceId)
                const active = selectedSet.has(key)
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleOption(option)}
                    aria-pressed={active}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-2 text-left transition-colors ${
                      active
                        ? 'border-[var(--ob-primary)] bg-[#6366F1]/15'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface-alt)]'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-semibold text-white">
                        {option.title}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-white">
                        {typeLabel(option.resourceType)} · {option.resourceId}
                      </span>
                    </span>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        active
                          ? 'border-transparent bg-[#6366F1]'
                          : 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)]'
                      }`}
                    >
                      {active ? <Check size={12} className="text-white" /> : <Plus size={11} className="text-white" />}
                    </span>
                  </button>
                )
              })
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              value={manualId}
              onChange={(event) => setManualId(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addManualId()
                }
              }}
              placeholder={`Paste ${typeLabel(selectedType).replace(/s$/, '').toLowerCase()} ID`}
              className={SIDEBAR_INPUT}
            />
            <SidebarGhostButton
              onClick={addManualId}
              disabled={!manualId.trim()}
              className="shrink-0"
            >
              Add ID
            </SidebarGhostButton>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Selected objects</SidebarLabel>
            <span className="font-mono text-[10px] text-white">{targets.length} selected</span>
          </div>
          {targets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-3 py-3">
              <p className="text-[11px] leading-5 text-white">
                Pick one or more objects above, or paste an ID. This key will only access what you
                select here.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {targets.map((target, index) => (
                <div
                  key={targetKey(target.resourceType, target.resourceId)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-white">
                      {target.title || target.resourceId}
                    </div>
                    <div className="truncate font-mono text-[10px] text-white">
                      {typeLabel(target.resourceType)} · {target.resourceId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeTarget(index)}
                    aria-label="Remove object from this key"
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-medium text-white">Permission</span>
          <div className="grid grid-cols-3 gap-2">
            {ACCESS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setAccess(option.value)}
                className={`cursor-pointer rounded-xl border px-2 py-2 text-left transition-all ${
                  access === option.value
                    ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                <span className="block text-xs font-bold">{option.label}</span>
                <span className="mt-0.5 block text-[10px] text-white">{option.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-medium text-white">Expiry</span>
          <div className="grid grid-cols-4 gap-2">
            {EXPIRY_OPTIONS.map((option) => (
              <button
                key={option.days}
                type="button"
                onClick={() => setExpiryDays(option.days)}
                className={`cursor-pointer rounded-xl border px-2 py-2 text-xs font-bold transition-all ${
                  expiryDays === option.days
                    ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
