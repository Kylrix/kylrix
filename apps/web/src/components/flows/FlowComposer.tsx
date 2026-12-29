import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Plus, Sparkles, Workflow } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import {
  SidebarCard,
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import type { FlowStep } from '../../server/flows'
import {
  buildLocalFlow,
  deleteLocalFlow,
  saveLocalFlow,
} from '../../lib/offline/flow-store'
import type { LocalFlow } from '../../lib/offline/flow-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import {
  getStoredActiveWorkspaceId,
  useWorkspace,
  workspaceScopeId,
} from '../workspace/WorkspaceProvider'
import {
  cloneTemplate,
  getFlowTemplate,
  sanitizeFlowStep,
  sanitizeFlowTrigger,
  validateFlowDraft,
} from '../../lib/flows/flow-catalog'
import type {
  FlowDraftStep,
  FlowDraftTrigger,
  FlowTemplate,
} from '../../lib/flows/flow-catalog'
import { FlowBuilder, FlowTemplateGallery } from './FlowBuilder'
import { draftFlowFromPrompt } from '../../server/flow-draft'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'

const FLOW_KINDS = ['automation', 'agent', 'template'] as const

function defaultTriggers(): FlowDraftTrigger[] {
  return [{ type: 'manual' }]
}

function defaultSteps(): FlowDraftStep[] {
  return []
}

export function FlowComposer({
  open,
  onClose,
  onSaved,
  templateId,
}: {
  open: boolean
  onClose: () => void
  onSaved?: () => void
  templateId?: string | null
}) {
  useSidebarPanel(open, {
    key: 'flow-composer',
    width: 520,
    presentation: 'fullscreen',
    onClose,
    render: (api) => (
      <FlowComposerContent
        api={api}
        onClose={onClose}
        onSaved={onSaved}
        templateId={templateId}
      />
    ),
  })
  return null
}

function FlowComposerContent({
  api,
  onClose,
  onSaved,
  templateId,
}: {
  api: SidebarLayerApi
  onClose: () => void
  onSaved?: () => void
  templateId?: string | null
}) {
  const { active } = useWorkspace()
  const activeWorkspaceId = active ? workspaceScopeId(active) : getStoredActiveWorkspaceId()
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<(typeof FLOW_KINDS)[number]>('automation')
  const [triggers, setTriggers] = useState<FlowDraftTrigger[]>(defaultTriggers)
  const [steps, setSteps] = useState<FlowDraftStep[]>(defaultSteps)
  const [assistPrompt, setAssistPrompt] = useState('')
  const [assistBusy, setAssistBusy] = useState(false)
  const [assistNote, setAssistNote] = useState<string | null>(null)
  const [assistIssues, setAssistIssues] = useState<string[]>([])
  const [templateNotice, setTemplateNotice] = useState<string | null>(null)
  const objectIdRef = useRef(ulid())
  const aiUsedRef = useRef(false)
  const draftRef = useRef<LocalFlow | null>(null)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const firstTrigger = triggers.map((row) => row.title ?? '').find(Boolean) ?? ''
  const autoSource = description.trim() ? description : firstTrigger
  const {
    title: name,
    visible: titleVisible,
    isManual,
    setTitle: setName,
    resetTitle,
  } = useAutoTitle(autoSource, TITLE_LIMITS.flow)

  const issues = validateFlowDraft({ steps, triggers })

  useEffect(() => {
    if (!templateId) return
    const template = getFlowTemplate(templateId)
    if (!template) return
    applyTemplate(template)
  }, [templateId])

  const discardAiSessions = () => {
    if (!aiUsedRef.current) return
    const targetId = objectIdRef.current
    aiUsedRef.current = false
    void discardObjectAgentSessions({ data: { targetType: 'flow', targetId } }).catch(
      () => undefined,
    )
  }


  const reset = () => {
    resetTitle()
    setDescription('')
    setKind('automation')
    setTriggers(defaultTriggers())
    setSteps(defaultSteps())
    setAssistPrompt('')
    setAssistNote(null)
    setAssistIssues([])
    setTemplateNotice(null)
    draftRef.current = null
    dirtyRef.current = false
    objectIdRef.current = ulid()
    aiUsedRef.current = false
  }

  const clearDraft = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const draft = draftRef.current
    draftRef.current = null
    if (draft) {
      void deleteLocalFlow(draft.id).catch(() => undefined)
      void cancelPending('flow', draft.id).catch(() => undefined)
    }
    discardAiSessions()
    reset()
  }

  function applyTemplate(template: FlowTemplate) {
    const cloned = cloneTemplate(template)
    setName(cloned.name)
    setDescription(cloned.description)
    setKind(cloned.kind)
    setTriggers(cloned.triggers)
    setSteps(cloned.steps)
    setTemplateNotice(`Loaded template: ${template.name}. Adjust anything you like.`)
    setAssistIssues([])
  }

  const draftWithAi = async () => {
    const prompt = assistPrompt.trim()
    setAssistBusy(true)
    setAssistNote(null)
    setAssistIssues([])
    aiUsedRef.current = true
    try {
      const result = await draftFlowFromPrompt({
        data: {
          prompt,
          workspaceId: activeWorkspaceId ?? null,
          objectId: objectIdRef.current,
        },
      })
      setName(result.draft.name)
      setDescription(result.draft.description)
      if (FLOW_KINDS.includes(result.draft.kind as (typeof FLOW_KINDS)[number])) {
        setKind(result.draft.kind as (typeof FLOW_KINDS)[number])
      }
      setTriggers(result.draft.triggers)
      setSteps(result.draft.steps)
      setAssistNote(result.provider === 'ai' ? result.note : null)
      setAssistIssues(result.issues)
      setTemplateNotice(null)
    } catch {
      setAssistNote(null)
      setAssistIssues([])
    } finally {
      setAssistBusy(false)
    }
  }

  const persistDraft = async (typing = true): Promise<LocalFlow | null> => {
    const nextSteps = steps
      .map((step) => sanitizeFlowStep(step))
      .filter((step): step is FlowDraftStep => Boolean(step)) as FlowStep[]
    const nextTriggers = triggers
      .map((trigger) => sanitizeFlowTrigger(trigger))
      .filter((trigger): trigger is FlowDraftTrigger => Boolean(trigger)) as FlowStep[]
    const validation = validateFlowDraft({ steps: nextSteps, triggers: nextTriggers })
    const hasContent = Boolean(name.trim() || description.trim() || nextSteps.length > 0)
    if (!hasContent) {
      dirtyRef.current = false
      return null
    }
    const base =
      draftRef.current ??
      buildLocalFlow({
        id: objectIdRef.current,
        name,
        description,
        kind,
        workspaceId: activeWorkspaceId,
      })
    const saved: LocalFlow = {
      ...base,
      name: name.trim().slice(0, 200) || base.name,
      description: String(description).slice(0, 20_000),
      kind,
      workspaceId: activeWorkspaceId,
      detailSteps: nextSteps,
      detailTriggers: nextTriggers,
      stepCount: nextSteps.length,
      triggerCount: nextTriggers.length,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = saved
    await saveLocalFlow(saved)
    if (name.trim() && validation.length === 0) {
      await enqueuePending('flow', saved.id, 'upsert', { typing })
      nudgeSync({ typing })
      onSaved?.()
    } else {
      await cancelPending('flow', saved.id)
    }
    dirtyRef.current = false
    return saved
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const hasContent = Boolean(name.trim() || description.trim() || steps.length > 0)
    if (!hasContent && !draftRef.current) return
    dirtyRef.current = true
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 180)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [name, description, kind, triggers, steps, activeWorkspaceId])

  useEffect(() => {
    return () => {
      if (dirtyRef.current) void persistRef.current(false)
    }
  }, [])

  const close = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (dirtyRef.current) void persistRef.current(false)
    onClose()
    api.close()
  }

  return (
    <SidebarFrame
      icon={<Workflow size={15} />}
      accent="#A855F7"
      title="New Flow"
      subtitle="Triggers, steps, and what it should do"
      onClose={() => close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectSessionActions
            kind="flow"
            id={objectIdRef.current}
            title={name.trim() || 'Untitled flow'}
            workspaceId={activeWorkspaceId ?? null}
          />
          <SidebarClearButton onClick={clearDraft} disabled={assistBusy} />
        </div>
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <SidebarLabel>Create with Sidekick</SidebarLabel>
                <p className="text-[11px] text-white">
                  Describe the outcome once. Review the steps before saving.
                </p>
              </div>
              <Sparkles size={15} className="shrink-0 text-white" />
            </div>
            <div className="flex items-end gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-2 transition-colors focus-within:border-[#A855F7]/60">
              <textarea
                value={assistPrompt}
                onChange={(event) => setAssistPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void draftWithAi()
                  }
                }}
                rows={1}
                maxLength={1_200}
                disabled={assistBusy}
                placeholder="When I save a new idea tagged urgent, create a high-priority goal and notify me."
                aria-label="AI flow prompt"
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void draftWithAi()}
                disabled={assistBusy || !assistPrompt.trim()}
                aria-label="Draft flow with Sidekick"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#A855F7] bg-[#A855F7] text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {assistBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            </div>
            {assistNote && <p className="text-[11px] leading-4 text-white">{assistNote}</p>}
            {assistIssues.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {assistIssues.slice(0, 4).map((issue) => (
                  <li key={issue} className="text-[10px] text-white">
                    • {issue}
                  </li>
                ))}
              </ul>
            )}
            <span className="font-mono text-[10px] text-white">
              {assistBusy
                ? 'Drafting flow…'
                : assistIssues.length > 0
                  ? `${assistIssues.length} suggestion(s) to review`
                  : 'Only flow text is sent.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">
              {steps.length} steps · {triggers.length} triggers
              {issues.length > 0 ? ` · ${issues.length} to fix` : ''}
            </span>
            <span className="font-mono text-[10px] text-white">
              {name.trim() || description.trim() || steps.length > 0
                ? 'Saved automatically'
                : 'Changes save automatically'}
            </span>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {titleVisible && (
          <SidebarTitleField
            value={name}
            onChange={setName}
            maxLength={TITLE_LIMITS.flow}
            placeholder="Untitled flow"
            auto={!isManual}
          />
        )}

        <SidebarCard className="flex flex-col gap-2">
          <SidebarLabel>What should this flow take care of?</SidebarLabel>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1 transition-colors focus-within:border-[#A855F7]/50">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="For example: every new idea gets a follow-up goal, or every Friday I get a review note."
              minHeight={80}
              autoFocus
            />
          </div>
        </SidebarCard>

        <FlowTemplateGallery onUse={applyTemplate} limit={4} />
        {templateNotice && (
          <p className="rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/10 px-3 py-2 text-[11px] text-white">
            {templateNotice}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {FLOW_KINDS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setKind(value)}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold capitalize transition-colors ${
                kind === value
                  ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {value}
            </button>
          ))}
        </div>

        <FlowBuilder
          value={{ steps, triggers }}
          onChange={(next) => {
            setSteps(next.steps)
            setTriggers(next.triggers)
          }}
          currentFlowId={undefined}
        />

        {steps.length === 0 && (
          <button
            type="button"
            onClick={() => setSteps([{ actionId: 'notify.user', params: { title: 'Flow update' } }])}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#A855F7]/40 px-3 py-3 text-xs font-bold text-white"
          >
            <Plus size={13} /> Add your first action
          </button>
        )}

        {issues.length > 0 && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-white">
            {issues[0]}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
