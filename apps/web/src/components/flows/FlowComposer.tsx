import { useState } from 'react'
import { Plus, Trash2, Workflow, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import type { FlowStep } from '../../server/flows'
import {
  buildLocalFlow,
  saveLocalFlow,
} from '../../lib/offline/flow-store'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import {
  getStoredActiveWorkspaceId,
  useWorkspace,
  workspaceScopeId,
} from '../workspace/WorkspaceProvider'

const FLOW_KINDS = ['automation', 'agent', 'template'] as const

type DraftStep = { id: string; title: string; detail: string }

function emptyRow(): DraftStep {
  return { id: crypto.randomUUID(), title: '', detail: '' }
}

function cleanRows(rows: DraftStep[]): FlowStep[] {
  return rows
    .map((row) => ({ title: row.title.trim(), detail: row.detail.trim() }))
    .filter((row) => row.title || row.detail)
}

const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

export function FlowComposer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'flow-composer',
    width: 480,
    onClose,
    render: (api) => (
      <FlowComposerContent api={api} onClose={onClose} onSaved={onSaved} />
    ),
  })
  return null
}

function FlowComposerContent({
  api,
  onClose,
  onSaved,
}: {
  api: SidebarLayerApi
  onClose: () => void
  onSaved?: () => void
}) {
  const { active } = useWorkspace()
  const activeWorkspaceId = active ? workspaceScopeId(active) : getStoredActiveWorkspaceId()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<(typeof FLOW_KINDS)[number]>('automation')
  const [triggers, setTriggers] = useState<DraftStep[]>([emptyRow()])
  const [steps, setSteps] = useState<DraftStep[]>([emptyRow()])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    onClose()
    api.close()
  }

  const reset = () => {
    setName('')
    setDescription('')
    setKind('automation')
    setTriggers([emptyRow()])
    setSteps([emptyRow()])
    setError(null)
  }

  const updateRow = (
    target: 'triggers' | 'steps',
    rowId: string,
    patch: Partial<DraftStep>,
  ) => {
    const updater = (rows: DraftStep[]) =>
      rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row))
    if (target === 'triggers') setTriggers(updater)
    else setSteps(updater)
  }

  const removeRow = (target: 'triggers' | 'steps', rowId: string) => {
    const updater = (rows: DraftStep[]) => rows.filter((row) => row.id !== rowId)
    if (target === 'triggers') setTriggers(updater)
    else setSteps(updater)
  }

  const submit = async () => {
    if (busy) return
    if (!name.trim()) {
      setError('Give your flow a name first.')
      return
    }
    const nextTriggers = cleanRows(triggers)
    const nextSteps = cleanRows(steps)
    setBusy(true)
    setError(null)
    try {
      const local = buildLocalFlow({ name, description, kind, workspaceId: activeWorkspaceId })
      const saved = {
        ...local,
        detailSteps: nextSteps,
        detailTriggers: nextTriggers,
        stepCount: nextSteps.length,
        triggerCount: nextTriggers.length,
      }
      await saveLocalFlow(saved)
      await enqueuePending('flow', saved.id, 'upsert')
      nudgeSync()
      onSaved?.()
      reset()
      close()
    } finally {
      setBusy(false)
    }
  }

  const renderRows = (target: 'triggers' | 'steps', rows: DraftStep[], placeholder: string) => (
    <div className="flex flex-col gap-2">
      {rows.map((row, index) => (
        <div
          key={row.id}
          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[var(--ob-surface)] p-2.5"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-white">
              {index + 1}
            </span>
            <input
              value={row.title}
              onChange={(event) => updateRow(target, row.id, { title: event.target.value })}
              placeholder={placeholder}
              className={`${SIDEBAR_INPUT_NESTED} min-w-0 flex-1`}
            />
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => removeRow(target, row.id)}
                aria-label={`Remove ${target} row`}
                className="rounded-lg border border-transparent p-1.5 text-white hover:border-white/25"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="ml-8">
            <div className="rounded-xl border border-white/10 bg-[var(--ob-canvas)] px-3 py-1">
              <MarkdownEditor
                value={row.detail}
                onChange={(next) => updateRow(target, row.id, { detail: next })}
                placeholder="Details"
                minHeight={64}
                className="text-xs leading-5"
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  )

  return (
    <SidebarFrame
      icon={<Workflow size={15} />}
      accent="#A855F7"
      title="New Flow"
      subtitle="Triggers, steps, and what it should do"
      onBack={close}
      headerActions={
        <button
          type="button"
          onClick={reset}
          className="flex items-center gap-1.5 rounded-lg border border-red-500/20 bg-[var(--ob-surface)] px-2.5 py-1.5 text-xs font-bold text-white transition-all hover:border-red-500/50"
        >
          <Trash2 size={12} /> Clear
        </button>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white">
            {cleanRows(steps).length} steps · {cleanRows(triggers).length} triggers
          </span>
          <div className="flex items-center gap-2">
            <SidebarGhostButton onClick={close} disabled={busy}>
              Cancel
            </SidebarGhostButton>
            <SidebarDoneButton
              onClick={() => void submit()}
              busy={busy}
              disabled={!name.trim()}
              label="Create flow"
              accent="#A855F7"
            />
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-[22px] border-2 border-white/20 bg-[var(--ob-canvas)] p-4">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Untitled flow"
            maxLength={200}
            autoFocus
            className="w-full border-b border-white/10 bg-transparent pb-2 text-xl font-black tracking-tight text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-white/30 [font-family:var(--font-display)]"
          />
          <div className="rounded-xl border border-white/10 bg-[var(--ob-surface)] px-3 py-1">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="What does this flow take care of?"
              minHeight={90}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FLOW_KINDS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setKind(value)}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold capitalize transition-colors ${
                kind === value
                  ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-white'
                  : 'border-white/10 bg-[var(--ob-canvas)] text-white hover:border-white/25'
              }`}
            >
              {value}
            </button>
          ))}
        </div>

        <SidebarCard className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <SidebarLabel>Triggers</SidebarLabel>
            <button
              type="button"
              onClick={() => setTriggers((rows) => [...rows, emptyRow()])}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-bold text-white hover:border-white/25"
            >
              <Plus size={12} /> Add trigger
            </button>
          </div>
          {renderRows('triggers', triggers, 'When should this run?')}
        </SidebarCard>

        <SidebarCard className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <SidebarLabel>Steps</SidebarLabel>
            <button
              type="button"
              onClick={() => setSteps((rows) => [...rows, emptyRow()])}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2.5 py-1 text-[11px] font-bold text-white hover:border-white/25"
            >
              <Plus size={12} /> Add step
            </button>
          </div>
          {renderRows('steps', steps, 'What happens?')}
        </SidebarCard>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
