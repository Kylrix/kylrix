import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Plus, Trash2, Workflow, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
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
import { createFlow, updateFlow } from '../../server/flows'
import {
  buildLocalFlow,
  saveLocalFlow,
} from '../../lib/offline/flow-store'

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

export function FlowComposer({
  open,
  onClose,
  signedIn,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  onSaved?: () => void
}) {
  useSidebarPanel(open, {
    key: 'flow-composer',
    width: 480,
    render: (api) => (
      <FlowComposerContent
        api={api}
        onClose={onClose}
        signedIn={signedIn}
        onSaved={onSaved}
      />
    ),
  })
  return null
}

function FlowComposerContent({
  api,
  onClose,
  signedIn,
  onSaved,
}: {
  api: SidebarLayerApi
  onClose: () => void
  signedIn: boolean
  onSaved?: () => void
}) {
  const router = useRouter()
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
      if (signedIn) {
        try {
          const { id } = await createFlow({
            data: { name: name.trim(), description, kind },
          })
          if (nextTriggers.length > 0 || nextSteps.length > 0) {
            await updateFlow({
              data: { id, triggers: nextTriggers, steps: nextSteps },
            })
          }
          await router.invalidate()
          onSaved?.()
          reset()
          close()
          return
        } catch {
          // fall back to local draft below
        }
      }
      const local = buildLocalFlow({ name, description, kind })
      const saved = {
        ...local,
        detailSteps: nextSteps,
        detailTriggers: nextTriggers,
        stepCount: nextSteps.length,
        triggerCount: nextTriggers.length,
      }
      await saveLocalFlow(saved)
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
          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0A0908] p-2.5"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-[#C084FC]">
              {index + 1}
            </span>
            <input
              value={row.title}
              onChange={(event) => updateRow(target, row.id, { title: event.target.value })}
              placeholder={placeholder}
              className={`${SIDEBAR_INPUT} min-w-0 flex-1`}
            />
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => removeRow(target, row.id)}
                aria-label={`Remove ${target} row`}
                className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-red-400"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <textarea
            value={row.detail}
            onChange={(event) => updateRow(target, row.id, { detail: event.target.value })}
            rows={2}
            placeholder="Details"
            className={`${SIDEBAR_INPUT} ml-8 resize-y text-xs leading-5`}
          />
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
          className="flex items-center gap-1.5 rounded-lg border border-red-500/20 px-2.5 py-1.5 text-xs font-bold text-red-400 transition-all hover:bg-white/5 hover:text-red-300"
        >
          <Trash2 size={12} /> Clear
        </button>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white/30">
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
        <div className="flex flex-col gap-2 rounded-[22px] border-2 border-white/20 bg-black p-4">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Untitled flow"
            maxLength={200}
            autoFocus
            className="w-full border-b border-white/10 bg-transparent pb-2 text-xl font-black tracking-tight text-white outline-none placeholder:text-white/25 focus:border-white/30 [font-family:var(--font-display)]"
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder="What does this flow take care of?"
            className="w-full resize-y bg-transparent text-sm leading-6 text-white/80 outline-none placeholder:text-white/25"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FLOW_KINDS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setKind(value)}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold capitalize transition-colors ${
                kind === value
                  ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-[#D8B4FE]'
                  : 'border-white/10 bg-white/[0.02] text-white/45 hover:text-white'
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
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-bold text-white/60 hover:bg-white/[0.06] hover:text-white"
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
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-bold text-white/60 hover:bg-white/[0.06] hover:text-white"
            >
              <Plus size={12} /> Add step
            </button>
          </div>
          {renderRows('steps', steps, 'What happens?')}
        </SidebarCard>

        {!signedIn && (
          <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs leading-5 text-white/45">
            You are not signed in. This flow is saved on this device and follows you after you
            sign in.
          </p>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
