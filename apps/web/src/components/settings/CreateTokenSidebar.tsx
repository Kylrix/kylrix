import { useRef, useState } from 'react'
import { Check, Copy, KeyRound } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { SidebarChoiceButton, useSidebarChoice } from './SidebarChoiceField'
import type { ChoiceOption } from './SidebarChoiceField'
import { createToken } from '../../server/pats'

const ACCENT = '#6366F1'

const TOKEN_SCOPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'notes:read', label: 'Read ideas' },
  { value: 'notes:write', label: 'Write ideas' },
  { value: 'goals:read', label: 'Read goals' },
  { value: 'goals:write', label: 'Write goals' },
  { value: 'events:read', label: 'Read events' },
  { value: 'events:write', label: 'Write events' },
  { value: 'forms:read', label: 'Read forms' },
  { value: 'workspaces:read', label: 'Read workspaces' },
  { value: 'tags:read', label: 'Read tags' },
  { value: 'objects:read', label: 'Search everything' },
  { value: 'agents:read', label: 'Read agent sessions' },
  { value: 'agents:write', label: 'Write agent sessions' },
  { value: 'profile:read', label: 'Read profile' },
]

const DEFAULT_SCOPES = [
  'profile:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'events:read',
  'events:write',
  'workspaces:read',
  'tags:read',
  'objects:read',
]

const EXPIRY_OPTIONS: ChoiceOption[] = [
  { value: '0', label: 'Never', description: 'The key stays active until you revoke it.' },
  { value: '30', label: '30 days', description: 'Expires after 30 days.' },
  { value: '90', label: '90 days', description: 'Expires after 90 days.' },
  { value: '365', label: '1 year', description: 'Expires after one year.' },
]

function expiryLabel(value: string): string {
  return EXPIRY_OPTIONS.find((option) => option.value === value)?.label ?? 'Never'
}

export function CreateTokenSidebar({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void | Promise<void>
}) {
  useSidebarPanel(open, {
    key: 'create-agent-token',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 76,
    onClose,
    render: (api) => <CreateTokenContent api={api} onCreated={onCreated} />,
  })
  return null
}

function CreateTokenContent({
  api,
  onCreated,
}: {
  api: SidebarLayerApi
  onCreated: () => void | Promise<void>
}) {
  const openChoice = useSidebarChoice()
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<string[]>(DEFAULT_SCOPES)
  const [expiry, setExpiry] = useState('0')
  const [created, setCreated] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const creatingRef = useRef(false)

  const toggleScope = (scope: string) => {
    setScopes((current) =>
      current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope],
    )
  }

  const create = async () => {
    if (creatingRef.current || !name.trim() || scopes.length === 0) return
    creatingRef.current = true
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await createToken({
        data: { name: name.trim(), scopes, expiresInDays: Number(expiry) },
      })
      setCreated(result.token)
      await onCreated()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the token')
    } finally {
      creatingRef.current = false
      setBusy(false)
    }
  }

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token)
      setCopied(true)
    } catch {
      // clipboard may be unavailable
    }
  }

  if (created) {
    return (
      <SidebarFrame
        icon={<KeyRound size={15} />}
        accent={ACCENT}
        title="Agent key created"
        subtitle="Copy it now — it will not be shown again"
        onClose={() => api.close()}
        footer={
          <SidebarPrimaryButton onClick={() => api.close()} accent={ACCENT} className="w-full">
            I saved it
          </SidebarPrimaryButton>
        }
      >
        <div className="flex flex-col gap-4">
          <SidebarCard className="border-amber-500/25">
            <p className="text-xs leading-5 font-medium text-white">
              This key is shown once. Store it somewhere safe before closing this panel.
            </p>
          </SidebarCard>
          <div className="flex flex-col gap-1.5">
            <SidebarLabel>Your new key</SidebarLabel>
            <code className="block w-full break-all rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 font-mono text-xs leading-5 text-white select-all">
              {created}
            </code>
          </div>
          <SidebarGhostButton onClick={() => void copy(created)} className="w-full">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy key'}
          </SidebarGhostButton>
        </div>
      </SidebarFrame>
    )
  }

  return (
    <SidebarFrame
      icon={<KeyRound size={15} />}
      accent={ACCENT}
      title="Create agent key"
      subtitle="Scoped access for scripts, MCP clients, and agents"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void create()}
            disabled={busy || !name.trim() || scopes.length === 0}
            accent={ACCENT}
            className="flex-[1.4]"
          >
            {busy ? 'Creating…' : 'Create key'}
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
            placeholder="Claude Code on my laptop"
            maxLength={128}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <SidebarLabel>Expires</SidebarLabel>
          <SidebarChoiceButton
            value={expiryLabel(expiry)}
            onClick={() =>
              openChoice({
                title: 'Token expiry',
                subtitle: 'Choose how long this key stays valid',
                options: EXPIRY_OPTIONS,
                value: expiry,
                accent: ACCENT,
                onSelect: setExpiry,
              })
            }
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Permissions</SidebarLabel>
            <span className="font-mono text-[10px] text-white">{scopes.length} selected</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TOKEN_SCOPE_OPTIONS.map((option) => {
              const active = scopes.includes(option.value)
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleScope(option.value)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#6366F1] bg-[#6366F1]/15 text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
          <span className="text-[11px] leading-4 font-medium text-white">
            Choose only what this key needs. You can revoke it at any time.
          </span>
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
