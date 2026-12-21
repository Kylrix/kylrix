import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, KeyRound, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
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
  listCollaboratorTokensForObject,
  revokeCollaboratorToken,
  updateCollaboratorToken,
} from '../../server/access'
import type { CollaboratorObjectOption } from '../../server/access'
import type { TokenView } from '../../server/pats'

type KeyAccess = 'viewer' | 'editor' | 'admin'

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

function accessLabel(value?: string) {
  const key = String(value || '').toLowerCase()
  if (key === 'viewer' || key === 'read') return 'Read'
  if (key === 'editor' || key === 'write') return 'Write'
  if (key === 'admin' || key === 'manage' || key === 'owner') return 'Admin'
  return key || 'Read'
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

export function CollaboratorKeysSidebar({
  api,
  resourceType,
  resourceId,
  title,
}: {
  api: SidebarLayerApi
  resourceType: string
  resourceId: string
  title?: string
}) {
  const [tokens, setTokens] = useState<TokenView[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [access, setAccess] = useState<KeyAccess>('viewer')
  const [expiryDays, setExpiryDays] = useState(0)
  const [minting, setMinting] = useState(false)
  const [minted, setMinted] = useState<{ token: string; view: TokenView } | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)
  const [objectOptions, setObjectOptions] = useState<CollaboratorObjectOption[]>([])
  const [targets, setTargets] = useState<Array<{ resourceType: string; resourceId: string }>>([
    { resourceType, resourceId },
  ])
  const [targetQuery, setTargetQuery] = useState('')

  const load = useCallback(
    async (soft = false) => {
      if (soft) setRefreshing(true)
      else setLoading(true)
      setError(null)
      try {
        const rows = await listCollaboratorTokensForObject({ data: { resourceType, resourceId } })
        setTokens(rows)
      } catch (err: any) {
        setError(err?.message || 'Failed to load scoped keys')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [resourceType, resourceId],
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    void listCollaboratorObjects()
      .then((rows) => {
        if (active) setObjectOptions(rows)
      })
      .catch(() => {
        // object picker stays limited to the current item if the catalog fails to load
      })
    return () => {
      active = false
    }
  }, [])

  const targetKey = (type: string, id: string) => `${type}:${id}`
  const selectedKeys = new Set(targets.map((target) => targetKey(target.resourceType, target.resourceId)))
  const optionByKey = new Map(
    objectOptions.map((option) => [targetKey(option.resourceType, option.resourceId), option]),
  )
  const filteredOptions = objectOptions
    .filter((option) => !selectedKeys.has(targetKey(option.resourceType, option.resourceId)))
    .filter((option) => {
      const query = targetQuery.trim().toLowerCase()
      if (!query) return true
      return (
        option.title.toLowerCase().includes(query) ||
        option.subtitle.toLowerCase().includes(query) ||
        option.resourceType.toLowerCase().includes(query)
      )
    })
    .slice(0, 8)

  const targetLabel = (target: { resourceType: string; resourceId: string }) => {
    const option = optionByKey.get(targetKey(target.resourceType, target.resourceId))
    if (option) return option.title
    if (target.resourceType === resourceType && target.resourceId === resourceId && title) {
      return title
    }
    return target.resourceId
  }

  const addTarget = (option: CollaboratorObjectOption) => {
    const key = targetKey(option.resourceType, option.resourceId)
    if (selectedKeys.has(key)) return
    setTargets((current) => [
      ...current,
      { resourceType: option.resourceType, resourceId: option.resourceId },
    ])
    setTargetQuery('')
  }

  const removeTarget = (index: number) => {
    setTargets((current) => (current.length <= 1 ? current : current.filter((_, i) => i !== index)))
  }

  const mint = async () => {
    if (minting || targets.length === 0) return
    setMinting(true)
    setError(null)
    try {
      const created = await createCollaboratorToken({
        data: {
          name: name.trim(),
          resourceType: targets[0]?.resourceType ?? resourceType,
          resourceId: targets[0]?.resourceId ?? resourceId,
          resources: targets,
          permission: access,
          expiresInDays: expiryDays,
        },
      })
      setMinted({ token: created.token, view: created.view })
      setCopied(false)
      setName('')
      setAccess('viewer')
      setExpiryDays(0)
      await load(true)
    } catch (err: any) {
      setError(err?.message || 'Failed to create scoped key')
    } finally {
      setMinting(false)
    }
  }

  const changeAccess = async (tokenId: string, next: KeyAccess) => {
    setBusyId(tokenId)
    setError(null)
    try {
      const updated = await updateCollaboratorToken({ data: { id: tokenId, permission: next } })
      setTokens((rows) => rows.map((row) => (row.id === tokenId ? updated : row)))
    } catch (err: any) {
      setError(err?.message || 'Failed to update key permissions')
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
      await load(true)
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke scoped key')
    } finally {
      setBusyId(null)
    }
  }

  const copyMinted = async () => {
    if (!minted?.token) return
    try {
      await navigator.clipboard.writeText(minted.token)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy automatically. Select and copy the key manually.')
    }
  }

  return (
    <SidebarFrame
      icon={<KeyRound size={15} />}
      accent="#6366F1"
      title="Scoped keys"
      subtitle={`${tokens.length} key${tokens.length === 1 ? '' : 's'} for this item`}
      onClose={() => api.close()}
      headerActions={
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={loading || refreshing}
          aria-label="Refresh keys"
          title="Refresh keys"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)] hover:text-white disabled:opacity-40"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
        </button>
      }
    >
      <div className="flex flex-col gap-4 select-text">
        {error && (
          <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-white">
            {error}
          </div>
        )}

        {minted && (
          <SidebarCard className="border-emerald-500/30">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-white">
              <Check size={14} />
              <span>New scoped key created</span>
            </div>
            <div className="mb-2 text-[11px] text-white">
              Copy it now. It will not be shown again. It only works for the selected{' '}
              {targets.length === 1 ? 'object' : 'objects'} and can be used to sign in to the CLI.
            </div>
            <div className="flex items-start gap-2">
              <code className="min-w-0 flex-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-2 font-mono text-[11px] break-all text-white">
                {minted.token}
              </code>
              <SidebarGhostButton onClick={() => void copyMinted()}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </SidebarGhostButton>
            </div>
            <div className="mt-2 flex justify-end">
              <SidebarGhostButton onClick={() => setMinted(null)}>
                <span>I saved it</span>
              </SidebarGhostButton>
            </div>
          </SidebarCard>
        )}

        <SidebarCard>
          <SidebarLabel>Create a scoped key</SidebarLabel>
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-white">
                Key name
              </label>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Deploy pipeline"
                maxLength={160}
                className={SIDEBAR_INPUT}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-white">
                Objects this key can access
              </span>
              <div className="flex flex-col gap-1.5">
                {targets.map((target, index) => (
                  <div
                    key={targetKey(target.resourceType, target.resourceId)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-white">
                        {targetLabel(target)}
                      </div>
                      <div className="truncate font-mono text-[10px] text-white">
                        {target.resourceType.replace(/_/g, ' ')} · {target.resourceId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeTarget(index)}
                      disabled={targets.length <= 1}
                      aria-label="Remove object from this key"
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
              <input
                value={targetQuery}
                onChange={(event) => setTargetQuery(event.target.value)}
                placeholder="Search notes, goals, events, vault items…"
                className={`${SIDEBAR_INPUT} mt-2`}
              />
              {filteredOptions.length > 0 && (
                <div className="mt-1.5 flex max-h-40 flex-col gap-1 overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1">
                  {filteredOptions.map((option) => (
                    <button
                      key={targetKey(option.resourceType, option.resourceId)}
                      type="button"
                      onClick={() => addTarget(option)}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[var(--ob-border)] hover:bg-[var(--ob-canvas)]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-semibold text-white">
                          {option.title}
                        </span>
                        <span className="block truncate text-[10px] text-white">
                          {option.resourceType.replace(/_/g, ' ')}
                          {option.subtitle ? ` · ${option.subtitle}` : ''}
                        </span>
                      </span>
                      <Plus size={12} className="shrink-0 text-white" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-white">
                Permission
              </span>
              <div className="grid grid-cols-3 gap-2">
                {ACCESS_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setAccess(option.value)}
                    className={`cursor-pointer rounded-xl border px-2 py-2 text-left transition-all ${
                      access === option.value
                        ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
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
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <SidebarPrimaryButton
              onClick={() => void mint()}
              disabled={minting || targets.length === 0}
            >
              <Plus size={14} />
              <span>{minting ? 'Creating…' : 'Create scoped key'}</span>
            </SidebarPrimaryButton>
          </div>
        </SidebarCard>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-0.5">
            <SidebarLabel>Existing scoped keys</SidebarLabel>
            <span className="text-[10px] text-white">Unlimited keys</span>
          </div>

          {loading && tokens.length === 0 && (
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-xs text-white">
              Loading keys…
            </div>
          )}

          {!loading && tokens.length === 0 && (
            <SidebarCard>
              <div className="text-xs text-white">
                No scoped keys for this item yet. Create one above to grant read, write, or admin
                access to this object and any other objects you select.
              </div>
            </SidebarCard>
          )}

          {tokens.map((token) => {
            const status = statusOf(token)
            const active = status === 'Active'
            const currentAccess = accessValue(token.grant?.permission)
            const working = busyId === token.id
            const tokenTargets = token.grant?.resources.length
              ? token.grant.resources
              : token.grant
                ? [{ resourceType: token.grant.resourceType, resourceId: token.grant.resourceId }]
                : []
            const matchingTargets = tokenTargets.filter(
              (target) =>
                target.resourceType === resourceType && target.resourceId === resourceId,
            )
            return (
              <SidebarCard key={token.id} className="flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">
                      {token.name || 'Untitled key'}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-white">
                      {token.prefix ? `${token.prefix}…` : token.id}
                    </div>
                    <div className="mt-1 text-[10px] text-white">
                      {matchingTargets.length > 0 && tokenTargets.length === 1
                        ? 'Scoped to this object'
                        : `Scoped to ${tokenTargets.length} object${tokenTargets.length === 1 ? '' : 's'}`}
                    </div>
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

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-2">
                    <div className="text-[10px] text-white">Last used</div>
                    <div className="mt-0.5 text-white">
                      {formatExactDate(token.lastUsedAt)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-2">
                    <div className="text-[10px] text-white">Expires</div>
                    <div className="mt-0.5 text-white">
                      {token.expiresAt ? formatExactDate(token.expiresAt) : 'Never'}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-[10px] text-white">Permission</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ACCESS_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        disabled={!active || working}
                        onClick={() => void changeAccess(token.id, option.value)}
                        className={`cursor-pointer rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                          currentAccess === option.value
                            ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                            : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {confirmRevokeId === token.id ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-2.5 py-2">
                    <span className="text-[11px] text-white">Revoke this key?</span>
                    <div className="flex gap-1.5">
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
                  </div>
                ) : (
                  <SidebarGhostButton
                    onClick={() => setConfirmRevokeId(token.id)}
                    disabled={!active || working}
                    className="!border-red-500/20 !text-white hover:!bg-red-500/10"
                  >
                    <Trash2 size={13} />
                    <span>Revoke key</span>
                  </SidebarGhostButton>
                )}
              </SidebarCard>
            )
          })}
        </div>
      </div>
    </SidebarFrame>
  )
}
