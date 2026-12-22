import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarDays,
  Copy,
  Database,
  FileText,
  Inbox,
  Layers,
  ListChecks,
  Plus,
  Sparkles,
  Trash2,
  Workflow,
  Zap,
} from 'lucide-react'
import {
  FLOW_ACTIONS,
  FLOW_OBJECT_KINDS,
  FLOW_TEMPLATES,
  FLOW_TRIGGERS,
  FLOW_VARIABLES,
  actionLabel,
  conditionIssue,
  getFlowAction,
  getFlowTrigger,
  sanitizeFlowParams,
  summarizeFlowStep,
  summarizeFlowTrigger,
  validateFlowDraft,
} from '../../lib/flows/flow-catalog'
import type {
  FlowDraftStep,
  FlowDraftTrigger,
  FlowParamDef,
  FlowParams,
  FlowPrimitiveCategory,
  FlowTemplate,
} from '../../lib/flows/flow-catalog'

export type FlowBuilderValue = {
  steps: FlowDraftStep[]
  triggers: FlowDraftTrigger[]
}

const INPUT =
  'w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-xs text-white outline-none transition-colors placeholder:text-white/60 focus:border-[#A855F7]/60'
const LABEL = 'text-[10px] font-semibold uppercase tracking-wide text-white'

const CATEGORY_ICON: Record<FlowPrimitiveCategory, typeof Zap> = {
  inbox: Inbox,
  notify: Bell,
  data: Database,
  ideas: FileText,
  goals: ListChecks,
  forms: Layers,
  events: CalendarDays,
  flow: Workflow,
  workspace: Layers,
}

function CsvField({
  value,
  onChange,
  placeholder,
}: {
  value: string[] | undefined
  onChange: (next: string[]) => void
  placeholder?: string
}) {
  const joined = (value ?? []).join(', ')
  const [text, setText] = useState(joined)
  const lastEmitted = useRef(joined)
  useEffect(() => {
    if (joined === lastEmitted.current) return
    lastEmitted.current = joined
    setText(joined)
  }, [joined])
  return (
    <input
      value={text}
      onChange={(event) => {
        const next = event.target.value
        const list = next
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean)
        lastEmitted.current = list.join(', ')
        setText(next)
        onChange(list)
      }}
      placeholder={placeholder}
      className={INPUT}
    />
  )
}

function JsonField({
  value,
  onChange,
  placeholder,
}: {
  value: unknown
  onChange: (next: unknown) => void
  placeholder?: string
}) {
  const serialized =
    value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  const [text, setText] = useState(serialized)
  const [error, setError] = useState<string | null>(null)
  const lastEmitted = useRef(serialized)
  useEffect(() => {
    if (serialized === lastEmitted.current) return
    lastEmitted.current = serialized
    setText(serialized)
    setError(null)
  }, [serialized])
  return (
    <div className="flex flex-col gap-1">
      <textarea
        value={text}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          if (!next.trim()) {
            lastEmitted.current = ''
            setError(null)
            onChange(undefined)
            return
          }
          try {
            const parsed: unknown = JSON.parse(next)
            lastEmitted.current = JSON.stringify(parsed, null, 2)
            onChange(parsed)
            setError(null)
          } catch {
            setError('Not valid JSON yet.')
          }
        }}
        rows={3}
        placeholder={placeholder}
        className={`${INPUT} font-mono`}
      />
      {error && <span className="text-[10px] text-white">{error}</span>}
    </div>
  )
}

function ParamField({
  def,
  value,
  onChange,
  flowOptions,
  currentFlowId,
}: {
  def: FlowParamDef
  value: unknown
  onChange: (next: unknown) => void
  flowOptions: { id: string; name: string }[]
  currentFlowId?: string
}) {
  const options = flowOptions.filter((flow) => flow.id !== currentFlowId)
  return (
    <label className="flex flex-col gap-1">
      <span className={LABEL}>
        {def.label}
        {def.required ? '' : ' · optional'}
      </span>
      {def.type === 'textarea' ? (
        <textarea
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
          placeholder={def.placeholder}
          className={INPUT}
        />
      ) : def.type === 'boolean' ? (
        <button
          type="button"
          onClick={() => onChange(value !== true)}
          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            value === true
              ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-white'
              : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white'
          }`}
        >
          <span>{value === true ? 'Yes' : 'No'}</span>
          <span className="font-mono text-[10px]">{value === true ? 'ON' : 'OFF'}</span>
        </button>
      ) : def.type === 'select' ? (
        <select
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value || undefined)}
          className={INPUT}
        >
          <option value="">Default</option>
          {def.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : def.type === 'tags' ? (
        <CsvField
          value={Array.isArray(value) ? value.map(String) : []}
          onChange={(next) => onChange(next.length > 0 ? next : undefined)}
          placeholder={def.placeholder}
        />
      ) : def.type === 'json' ? (
        <JsonField value={value} onChange={onChange} placeholder={def.placeholder} />
      ) : def.type === 'flow' ? (
        options.length > 0 ? (
          <select
            value={typeof value === 'string' ? value : ''}
            onChange={(event) => onChange(event.target.value || undefined)}
            className={INPUT}
          >
            <option value="">Choose a flow…</option>
            {options.map((flow) => (
              <option key={flow.id} value={flow.id}>
                {flow.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            value={typeof value === 'string' ? value : ''}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Paste another flow id"
            className={INPUT}
          />
        )
      ) : (
        <input
          type={def.type === 'number' ? 'number' : 'text'}
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange(event.target.value || undefined)}
          placeholder={def.placeholder}
          className={INPUT}
        />
      )}
      {def.help && <span className="text-[10px] leading-4 text-white">{def.help}</span>}
    </label>
  )
}

function move<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

function RowActions({
  index,
  total,
  onMove,
  onDuplicate,
  onRemove,
  disableRemove,
}: {
  index: number
  total: number
  onMove: (direction: -1 | 1) => void
  onDuplicate: () => void
  onRemove: () => void
  disableRemove?: boolean
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onMove(-1)}
        disabled={index === 0}
        aria-label="Move up"
        className="rounded-md border border-transparent p-1 text-white hover:border-[var(--ob-border-strong)] disabled:opacity-30"
      >
        <ArrowUp size={12} />
      </button>
      <button
        type="button"
        onClick={() => onMove(1)}
        disabled={index === total - 1}
        aria-label="Move down"
        className="rounded-md border border-transparent p-1 text-white hover:border-[var(--ob-border-strong)] disabled:opacity-30"
      >
        <ArrowDown size={12} />
      </button>
      <button
        type="button"
        onClick={onDuplicate}
        aria-label="Duplicate"
        className="rounded-md border border-transparent p-1 text-white hover:border-[var(--ob-border-strong)]"
      >
        <Copy size={12} />
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove"
        disabled={disableRemove}
        className="rounded-md border border-transparent p-1 text-white hover:border-[var(--ob-border-strong)] disabled:opacity-30"
      >
        <Trash2 size={12} />
      </button>
    </div>
  )
}

export function FlowBuilder({
  value,
  onChange,
  flowOptions = [],
  currentFlowId,
  compact,
}: {
  value: FlowBuilderValue
  onChange: (next: FlowBuilderValue) => void
  flowOptions?: { id: string; name: string }[]
  currentFlowId?: string
  compact?: boolean
}) {
  const { steps, triggers } = value
  const issues = validateFlowDraft(value)
  const [showVariables, setShowVariables] = useState(false)

  const setTriggers = (next: FlowDraftTrigger[]) => onChange({ steps, triggers: next })
  const setSteps = (next: FlowDraftStep[]) => onChange({ steps: next, triggers })

  const updateTrigger = (index: number, patch: Partial<FlowDraftTrigger>) => {
    setTriggers(triggers.map((trigger, i) => (i === index ? { ...trigger, ...patch } : trigger)))
  }

  const updateStep = (index: number, patch: Partial<FlowDraftStep>) => {
    setSteps(steps.map((step, i) => (i === index ? { ...step, ...patch } : step)))
  }

  const updateParam = (index: number, key: string, next: unknown) => {
    const step = steps[index]
    if (!step.actionId) return
    const candidate: FlowParams = { ...(step.params ?? {}) }
    if (next === undefined) delete candidate[key]
    else candidate[key] = next as FlowParams[string]
    const { params } = sanitizeFlowParams(step.actionId, candidate)
    updateStep(index, { params })
  }

  return (
    <div className="flex flex-col gap-5" data-flow-builder>
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className={LABEL}>1 · Trigger</p>
            <p className="text-[11px] text-white">Pick when this flow should wake up.</p>
          </div>
          <button
            type="button"
            onClick={() => setTriggers([...triggers, { type: 'manual' }])}
            className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-[var(--ob-border-strong)]"
          >
            <Plus size={12} /> Add trigger
          </button>
        </div>

        {triggers.length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--ob-border)] px-3 py-4 text-center text-xs text-white">
            Every flow needs at least one trigger.
          </p>
        )}

        {triggers.map((trigger, index) => {
          const definition = getFlowTrigger(trigger.type)
          const generic = trigger.type?.startsWith('object.')
          const condition = conditionIssue(trigger.condition)
          return (
            <div
              key={`trigger-${index}`}
              className="flex flex-col gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-white">
                  {index + 1}
                </span>
                <select
                  value={trigger.type ?? ''}
                  onChange={(event) => {
                    const type = event.target.value
                    const nextDefinition = getFlowTrigger(type)
                    updateTrigger(index, {
                      type: type || undefined,
                      entityKinds: nextDefinition?.entityKinds,
                    })
                  }}
                  className={INPUT}
                >
                  <option value="">Choose a trigger…</option>
                  <optgroup label="Manual">
                    {FLOW_TRIGGERS.filter((entry) => entry.category === 'manual').map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Objects">
                    {FLOW_TRIGGERS.filter((entry) => entry.category === 'objects').map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <RowActions
                  index={index}
                  total={triggers.length}
                  onMove={(direction) => setTriggers(move(triggers, index, direction))}
                  onDuplicate={() => setTriggers([...triggers, { ...trigger }])}
                  onRemove={() => setTriggers(triggers.filter((_, i) => i !== index))}
                  disableRemove={triggers.length <= 1}
                />
              </div>
              {definition && <p className="pl-8 text-[11px] leading-4 text-white">{definition.description}</p>}

              {generic && (
                <div className="pl-8">
                  <span className={LABEL}>Only these kinds</span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {FLOW_OBJECT_KINDS.map((kind) => {
                      const active = trigger.entityKinds?.includes(kind) ?? false
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => {
                            const current = trigger.entityKinds ?? []
                            const next = active
                              ? current.filter((entry) => entry !== kind)
                              : [...current, kind]
                            updateTrigger(index, { entityKinds: next.length > 0 ? next : undefined })
                          }}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold capitalize ${
                            active
                              ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-white'
                              : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white'
                          }`}
                        >
                          {kind === 'note' ? 'idea' : kind}
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-white">Leave all off to react to every kind.</p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 pl-8 md:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className={LABEL}>Only tags</span>
                  <CsvField
                    value={trigger.tags}
                    onChange={(next) => updateTrigger(index, { tags: next.length > 0 ? next : undefined })}
                    placeholder="urgent, client"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className={LABEL}>Only when condition</span>
                  <input
                    value={trigger.condition ?? ''}
                    onChange={(event) => updateTrigger(index, { condition: event.target.value || undefined })}
                    placeholder="object.status == 'done'"
                    className={INPUT}
                  />
                  {condition && <span className="text-[10px] text-white">{condition}</span>}
                </label>
              </div>
            </div>
          )
        })}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className={LABEL}>2 · Steps</p>
            <p className="text-[11px] text-white">They run top to bottom. Later steps can use earlier output.</p>
          </div>
          <button
            type="button"
            onClick={() =>
              setSteps([...steps, { actionId: 'notify.user', params: { title: 'Flow update' } }])
            }
            className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-[var(--ob-border-strong)]"
          >
            <Plus size={12} /> Add step
          </button>
        </div>

        {steps.length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--ob-border)] px-3 py-4 text-center text-xs text-white">
            Add at least one action so this flow can do something.
          </p>
        )}

        {steps.map((step, index) => {
          const action = getFlowAction(step.actionId)
          const Icon = action ? CATEGORY_ICON[action.category] : Zap
          const condition = conditionIssue(step.condition)
          const legacy = !step.actionId && !step.flowId
          const missing = action ? sanitizeFlowParams(action.id, step.params).missing : []
          return (
            <div
              key={`step-${index}`}
              className="flex flex-col gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-white">
                  {index + 1}
                </span>
                <select
                  value={step.actionId ?? ''}
                  onChange={(event) => {
                    const actionId = event.target.value
                    updateStep(index, {
                      actionId: actionId || undefined,
                      flowId: undefined,
                      params: {},
                    })
                  }}
                  className={INPUT}
                >
                  <option value="">{legacy ? 'Convert this note into an action…' : 'Choose an action…'}</option>
                  {Array.from(new Set(FLOW_ACTIONS.map((entry) => entry.category))).map((category) => (
                    <optgroup key={category} label={category.charAt(0).toUpperCase() + category.slice(1)}>
                      {FLOW_ACTIONS.filter((entry) => entry.category === category).map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <RowActions
                  index={index}
                  total={steps.length}
                  onMove={(direction) => setSteps(move(steps, index, direction))}
                  onDuplicate={() =>
                    setSteps([
                      ...steps,
                      {
                        ...step,
                        params: step.params
                          ? (JSON.parse(JSON.stringify(step.params)) as FlowParams)
                          : undefined,
                      },
                    ])
                  }
                  onRemove={() => setSteps(steps.filter((_, i) => i !== index))}
                />
              </div>

              {legacy && (
                <div className="ml-8 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-white">
                  This existing note is visible but will not run. Pick an action above to make it executable.
                  {step.title ? ` (${step.title})` : ''}
                </div>
              )}

              {action && (
                <>
                  <div className="flex items-start gap-2 pl-8">
                    <Icon size={13} className="mt-0.5 shrink-0 text-white" />
                    <p className="text-[11px] leading-4 text-white">{action.description}</p>
                  </div>
                  {action.chainableNote && (
                    <p className="ml-8 rounded-lg border border-[#A855F7]/25 bg-[#A855F7]/10 px-2.5 py-1.5 text-[10px] text-white">
                      {action.chainableNote}
                    </p>
                  )}
                  {action.params.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 pl-8 md:grid-cols-2">
                      {action.params.map((def) => (
                        <ParamField
                          key={def.key}
                          def={def}
                          value={step.params?.[def.key]}
                          onChange={(next) => updateParam(index, def.key, next)}
                          flowOptions={flowOptions}
                          currentFlowId={currentFlowId}
                        />
                      ))}
                    </div>
                  )}
                  {missing.length > 0 && (
                    <p className="ml-8 text-[10px] text-white">Needs: {missing.join(', ')}</p>
                  )}
                  {action.output && (
                    <p className="ml-8 font-mono text-[10px] text-white">Output: {action.output}</p>
                  )}
                </>
              )}

              <div className="grid grid-cols-1 gap-2 pl-8 md:grid-cols-[1fr_auto]">
                <label className="flex flex-col gap-1">
                  <span className={LABEL}>Run only when condition</span>
                  <input
                    value={step.condition ?? ''}
                    onChange={(event) => updateStep(index, { condition: event.target.value || undefined })}
                    placeholder="object.status == 'done'"
                    className={INPUT}
                  />
                  {condition && <span className="text-[10px] text-white">{condition}</span>}
                </label>
                <label className="flex flex-col gap-1">
                  <span className={LABEL}>On error</span>
                  <button
                    type="button"
                    onClick={() => updateStep(index, { continueOnError: !step.continueOnError })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      step.continueOnError
                        ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-white'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white'
                    }`}
                  >
                    {step.continueOnError ? 'Continue' : 'Stop flow'}
                  </button>
                </label>
              </div>
            </div>
          )
        })}
      </section>

      <section className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
        <button
          type="button"
          onClick={() => setShowVariables((current) => !current)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-white">
            <Sparkles size={12} /> Variables you can drop into any field
          </span>
          <span className="font-mono text-[10px] text-white">{showVariables ? 'HIDE' : 'SHOW'}</span>
        </button>
        {showVariables && (
          <div className="flex flex-wrap gap-1.5 border-t border-[var(--ob-border)] px-3 py-2.5">
            {FLOW_VARIABLES.map((variable) => (
              <span
                key={variable.token}
                title={variable.label}
                className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] text-white"
              >
                {variable.token}
              </span>
            ))}
            <p className="w-full text-[10px] leading-4 text-white">
              Example: send <code>{'{{steps.0.body}}'}</code> from a previous action. Variables resolve when the flow runs.
            </p>
          </div>
        )}
      </section>

      {issues.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2">
          <p className="text-[11px] font-bold text-white">Before this flow can run</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {issues.map((issue) => (
              <li key={issue} className="text-[11px] text-white">
                • {issue}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!compact && issues.length === 0 && (
        <p className="text-[11px] text-white">Looks good — this flow has everything it needs.</p>
      )}
    </div>
  )
}

export function FlowTemplateGallery({
  onUse,
  limit = FLOW_TEMPLATES.length,
  title = 'Start from a template',
  description = 'Recipes you can run right away, then edit.',
}: {
  onUse: (template: FlowTemplate) => void
  limit?: number
  title?: string
  description?: string
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className={LABEL}>{title}</p>
          <p className="text-[11px] text-white">{description}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {FLOW_TEMPLATES.slice(0, limit).map((template) => {
          const Icon = CATEGORY_ICON[template.category]
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => onUse(template)}
              className="group flex flex-col items-start gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3 text-left transition-colors hover:border-[#A855F7]/50"
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Icon size={13} /> {template.name}
              </span>
              <span className="text-[11px] leading-4 text-white">{template.description}</span>
              <span className="mt-0.5 flex flex-wrap gap-1">
                {template.highlights.slice(0, 3).map((highlight) => (
                  <span
                    key={highlight}
                    className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-1.5 py-0.5 text-[9px] font-bold text-white"
                  >
                    {highlight}
                  </span>
                ))}
              </span>
              <span className="mt-1 font-mono text-[10px] text-white">
                {template.triggers.length} trigger{template.triggers.length === 1 ? '' : 's'} ·{' '}
                {template.steps.length} step{template.steps.length === 1 ? '' : 's'} · Use →
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function FlowRecipeSummary({
  triggers,
  steps,
}: {
  triggers: FlowDraftTrigger[]
  steps: FlowDraftStep[]
}) {
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <p className={LABEL}>Triggers</p>
        {triggers.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[var(--ob-border)] py-5 text-center text-xs text-white">
            No triggers yet.
          </p>
        ) : (
          triggers.map((trigger, index) => (
            <div
              key={`summary-trigger-${index}`}
              className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-white">
                  {index + 1}
                </span>
                <p className="text-sm font-bold text-white">
                  {trigger.type ? summarizeFlowTrigger(trigger) : trigger.title || 'Trigger'}
                </p>
              </div>
              {trigger.detail && (
                <p className="mt-1.5 pl-7 text-xs leading-5 text-white">{trigger.detail}</p>
              )}
            </div>
          ))
        )}
      </section>
      <section className="flex flex-col gap-2">
        <p className={LABEL}>Steps</p>
        {steps.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[var(--ob-border)] py-5 text-center text-xs text-white">
            No steps yet.
          </p>
        ) : (
          steps.map((step, index) => {
            const legacy = !step.actionId && !step.flowId
            return (
              <div
                key={`summary-step-${index}`}
                className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-white">
                    {index + 1}
                  </span>
                  <p className="text-sm font-bold text-white">
                    {actionLabel(step.actionId, step.flowId ? `Run flow ${step.flowId}` : 'Not runnable')}
                  </p>
                  {legacy && (
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      note only
                    </span>
                  )}
                  {step.continueOnError && (
                    <span className="rounded-full border border-[var(--ob-border)] px-1.5 py-0.5 text-[9px] font-bold text-white">
                      continues on error
                    </span>
                  )}
                </div>
                <p className="mt-1 pl-7 text-xs leading-5 text-white">{summarizeFlowStep(step)}</p>
                {step.condition && (
                  <p className="mt-1 pl-7 font-mono text-[10px] text-white">when {step.condition}</p>
                )}
                {legacy && step.detail && (
                  <p className="mt-1 pl-7 text-xs leading-5 text-white">{step.detail}</p>
                )}
              </div>
            )
          })
        )}
      </section>
    </div>
  )
}
