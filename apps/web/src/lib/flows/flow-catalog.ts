/**
 * Client-safe flow vocabulary shared by the web builder, server functions, REST,
 * MCP, and the CLI. Keep this module free of server-only imports.
 */

export type FlowPrimitiveCategory =
  | 'inbox'
  | 'notify'
  | 'data'
  | 'ideas'
  | 'goals'
  | 'forms'
  | 'events'
  | 'flow'
  | 'workspace'

export type FlowParamType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'select'
  | 'tags'
  | 'json'
  | 'flow'

export type FlowParamDef = {
  key: string
  label: string
  type: FlowParamType
  required?: boolean
  placeholder?: string
  help?: string
  options?: { value: string; label: string }[]
}

export type FlowActionDef = {
  id: string
  label: string
  description: string
  category: FlowPrimitiveCategory
  params: FlowParamDef[]
  output?: string
  chainableNote?: string
}

export type FlowTriggerDef = {
  id: string
  label: string
  description: string
  category: 'manual' | 'objects'
  entityKinds?: string[]
}

export type FlowParamValue =
  | string
  | number
  | boolean
  | null
  | FlowParamValue[]
  | { [key: string]: FlowParamValue }

export type FlowParams = { [key: string]: FlowParamValue }

export type FlowDraftStep = {
  title?: string
  detail?: string
  actionId?: string
  flowId?: string
  params?: FlowParams
  condition?: string
  continueOnError?: boolean
}

export type FlowDraftTrigger = {
  title?: string
  detail?: string
  type?: string
  entityKinds?: string[]
  tags?: string[]
  condition?: string
}

export type FlowTemplate = {
  id: string
  name: string
  description: string
  category: FlowPrimitiveCategory
  kind: 'automation' | 'agent' | 'template'
  triggers: FlowDraftTrigger[]
  steps: FlowDraftStep[]
  highlights: string[]
}

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
]

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

const NOTIFICATION_TYPE_OPTIONS = [
  { value: 'flow', label: 'Flow update' },
  { value: 'reminder', label: 'Reminder' },
  { value: 'update', label: 'Workspace update' },
]

const IDEA_FORMAT_OPTIONS = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'plain', label: 'Plain text' },
]

export const FLOW_ACTIONS: FlowActionDef[] = [
  {
    id: 'notify.user',
    label: 'Notify me',
    description: 'Send yourself a notification in the app (and Telegram when connected).',
    category: 'notify',
    params: [
      { key: 'title', label: 'Title', type: 'text', placeholder: 'Daily focus' },
      {
        key: 'body',
        label: 'Message',
        type: 'textarea',
        placeholder: 'Here is your latest idea: {{object.title}}',
        help: 'Use {{object.title}}, {{steps.0.body}}, or other variables to pass data between steps.',
      },
      {
        key: 'type',
        label: 'Notification type',
        type: 'select',
        options: NOTIFICATION_TYPE_OPTIONS,
      },
      {
        key: 'ctaUrl',
        label: 'Optional link',
        type: 'text',
        placeholder: '/goals or https://…',
        help: 'Relative app paths or https links only.',
      },
    ],
    output: 'delivered',
  },
  {
    id: 'inbox.send',
    label: 'Send an inbox message',
    description: 'Message a teammate who shares a workspace with you.',
    category: 'inbox',
    params: [
      {
        key: 'recipientId',
        label: 'Recipient user id',
        type: 'text',
        required: true,
        placeholder: 'usr_…',
        help: 'Only people who share a workspace with you can receive flow messages.',
      },
      {
        key: 'content',
        label: 'Message',
        type: 'textarea',
        required: true,
        placeholder: 'New idea: {{object.title}}',
      },
      { key: 'channelId', label: 'Optional channel id', type: 'text' },
    ],
    output: 'conversationId, messageId',
  },
  {
    id: 'data.latest_digest',
    label: 'Get my latest idea + goal',
    description: 'Build a short digest of your most recent idea and goal.',
    category: 'data',
    params: [],
    output: 'title, body, ctaUrl, idea, goal',
    chainableNote: 'Chain into "Notify me" with {{steps.0.title}} and {{steps.0.body}}.',
  },
  {
    id: 'objects.idea.create',
    label: 'Create an idea',
    description: 'Save a new idea with optional content, tags, and category.',
    category: 'ideas',
    params: [
      { key: 'title', label: 'Title', type: 'text', placeholder: 'Follow up: {{object.title}}' },
      { key: 'content', label: 'Content', type: 'textarea' },
      { key: 'tags', label: 'Tags', type: 'tags', placeholder: 'follow-up, flow' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'format', label: 'Format', type: 'select', options: IDEA_FORMAT_OPTIONS },
    ],
    output: 'id',
  },
  {
    id: 'objects.idea.update',
    label: 'Update an idea',
    description: 'Patch an existing idea. Leave the id blank to update the triggering item.',
    category: 'ideas',
    params: [
      { key: 'id', label: 'Idea id', type: 'text', help: 'Defaults to the item that triggered the flow.' },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'content', label: 'Content', type: 'textarea' },
      { key: 'tags', label: 'Tags', type: 'tags' },
      { key: 'category', label: 'Category', type: 'text' },
    ],
    output: 'id',
  },
  {
    id: 'objects.goal.create',
    label: 'Create a goal',
    description: 'Add a goal with status, priority, due date, and tags.',
    category: 'goals',
    params: [
      { key: 'title', label: 'Title', type: 'text', placeholder: 'Review: {{object.title}}' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
      { key: 'priority', label: 'Priority', type: 'select', options: PRIORITY_OPTIONS },
      { key: 'dueDate', label: 'Due date', type: 'text', placeholder: '2026-01-31T17:00:00.000Z' },
      { key: 'tags', label: 'Tags', type: 'tags' },
    ],
    output: 'id',
  },
  {
    id: 'objects.goal.update',
    label: 'Update a goal',
    description: 'Change a goal status, priority, due date, or details.',
    category: 'goals',
    params: [
      { key: 'id', label: 'Goal id', type: 'text', help: 'Defaults to the item that triggered the flow.' },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
      { key: 'priority', label: 'Priority', type: 'select', options: PRIORITY_OPTIONS },
      { key: 'dueDate', label: 'Due date', type: 'text' },
      { key: 'tags', label: 'Tags', type: 'tags' },
    ],
    output: 'id',
  },
  {
    id: 'objects.form.create',
    label: 'Create a form',
    description: 'Draft a form with a JSON field list.',
    category: 'forms',
    params: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' },
      {
        key: 'fields',
        label: 'Fields (JSON)',
        type: 'json',
        placeholder: '[{"label":"Name","type":"text"}]',
        help: 'A JSON array of field objects.',
      },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { value: 'draft', label: 'Draft' },
          { value: 'published', label: 'Published' },
        ],
      },
    ],
    output: 'id',
  },
  {
    id: 'objects.event.create',
    label: 'Schedule an event',
    description: 'Put a calendar event in place from a flow.',
    category: 'events',
    params: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' },
      {
        key: 'startTime',
        label: 'Starts at',
        type: 'text',
        required: true,
        placeholder: '2026-01-31T17:00:00.000Z',
      },
      {
        key: 'endTime',
        label: 'Ends at',
        type: 'text',
        required: true,
        placeholder: '2026-01-31T18:00:00.000Z',
      },
      { key: 'location', label: 'Location', type: 'text' },
      { key: 'meetingUrl', label: 'Meeting link', type: 'text' },
      { key: 'isAllDay', label: 'All day', type: 'boolean' },
    ],
    output: 'id',
  },
  {
    id: 'workspace.notify',
    label: 'Post a workspace update',
    description: 'Notify yourself in the context of the workspace that triggered the flow.',
    category: 'workspace',
    params: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'body', label: 'Message', type: 'textarea' },
      { key: 'ctaUrl', label: 'Optional link', type: 'text' },
    ],
    output: 'delivered',
  },
  {
    id: 'flow.run',
    label: 'Run another flow',
    description: 'Chain another installed flow after this step.',
    category: 'flow',
    params: [
      {
        key: 'flowId',
        label: 'Flow',
        type: 'flow',
        required: true,
        help: 'The other flow must be installed and enabled. Chains stop after three levels deep.',
      },
    ],
    output: 'nested run',
    chainableNote: 'Great for composing small flows into a bigger routine.',
  },
]

export const FLOW_TRIGGERS: FlowTriggerDef[] = [
  {
    id: 'manual',
    label: 'Run manually',
    description: 'Runs only when you press Run now (or call the run endpoint).',
    category: 'manual',
  },
  {
    id: 'object.created',
    label: 'Any item is created',
    description: 'Fire when an idea, goal, event, or form is created.',
    category: 'objects',
  },
  {
    id: 'object.updated',
    label: 'Any item changes',
    description: 'Fire when an idea, goal, event, or form is updated.',
    category: 'objects',
  },
  {
    id: 'object.deleted',
    label: 'Any item is deleted',
    description: 'Fire when an idea, goal, event, or form is deleted.',
    category: 'objects',
  },
  {
    id: 'note.created',
    label: 'An idea is created',
    description: 'Fire when a new idea is saved.',
    category: 'objects',
    entityKinds: ['note'],
  },
  {
    id: 'note.updated',
    label: 'An idea changes',
    description: 'Fire when an idea is edited.',
    category: 'objects',
    entityKinds: ['note'],
  },
  {
    id: 'goal.created',
    label: 'A goal is created',
    description: 'Fire when a new goal is added.',
    category: 'objects',
    entityKinds: ['goal'],
  },
  {
    id: 'goal.updated',
    label: 'A goal changes',
    description: 'Fire when a goal status, priority, or detail changes.',
    category: 'objects',
    entityKinds: ['goal'],
  },
  {
    id: 'goal.deleted',
    label: 'A goal is deleted',
    description: 'Fire when a goal is removed.',
    category: 'objects',
    entityKinds: ['goal'],
  },
  {
    id: 'event.created',
    label: 'An event is created',
    description: 'Fire when a calendar event is added.',
    category: 'objects',
    entityKinds: ['event'],
  },
  {
    id: 'event.updated',
    label: 'An event changes',
    description: 'Fire when a calendar event is moved or edited.',
    category: 'objects',
    entityKinds: ['event'],
  },
  {
    id: 'form.created',
    label: 'A form is created',
    description: 'Fire when a form is added.',
    category: 'objects',
    entityKinds: ['form'],
  },
  {
    id: 'form.updated',
    label: 'A form changes',
    description: 'Fire when a form is edited.',
    category: 'objects',
    entityKinds: ['form'],
  },
]

export const FLOW_OBJECT_KINDS = ['note', 'goal', 'event', 'form'] as const

export const FLOW_VARIABLES = [
  { token: '{{object.title}}', label: 'Triggering item title' },
  { token: '{{object.id}}', label: 'Triggering item id' },
  { token: '{{object.status}}', label: 'Goal status (when present)' },
  { token: '{{object.content}}', label: 'Idea content (when present)' },
  { token: '{{steps.0.body}}', label: 'First step output body' },
  { token: '{{steps.0.id}}', label: 'First step output id' },
  { token: '{{workspace.id}}', label: 'Workspace id' },
  { token: '{{flow.name}}', label: 'This flow name' },
] as const

export const FLOW_CONDITION_EXAMPLE = "object.status == 'done'"
const CONDITION_PATTERN = /^[\sA-Za-z0-9_.$'"<>=!&|()+\-*/%?:,[\]]+$/

export function getFlowAction(actionId: string | undefined | null): FlowActionDef | null {
  if (!actionId) return null
  return FLOW_ACTIONS.find((action) => action.id === actionId) ?? null
}

export function getFlowTrigger(type: string | undefined | null): FlowTriggerDef | null {
  if (!type) return null
  return FLOW_TRIGGERS.find((trigger) => trigger.id === type) ?? null
}

export function actionLabel(actionId: string | undefined | null, fallback = 'Choose an action'): string {
  return getFlowAction(actionId)?.label ?? fallback
}

export function triggerLabel(type: string | undefined | null, fallback = 'Choose a trigger'): string {
  return getFlowTrigger(type)?.label ?? fallback
}

export function conditionIssue(condition: string | undefined | null): string | null {
  const value = String(condition ?? '').trim()
  if (!value) return null
  if (value.length > 240) return 'Conditions must be 240 characters or fewer.'
  if (!CONDITION_PATTERN.test(value)) return 'Conditions support simple comparisons and && / || only.'
  return null
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : []
  return raw
    .map((entry) => String(entry ?? '').trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems)
}

function sanitizeJsonValue(value: unknown, depth = 0): FlowParamValue | undefined {
  if (depth > 4) return undefined
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') return value.slice(0, 8_000)
  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((entry) => sanitizeJsonValue(entry, depth + 1))
      .filter((entry): entry is FlowParamValue => entry !== undefined)
  }
  if (typeof value === 'object') {
    const out: FlowParams = Object.create(null) as FlowParams
    for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
      const safeKey = key.slice(0, 80)
      const safeValue = sanitizeJsonValue(entry, depth + 1)
      if (safeValue !== undefined) out[safeKey] = safeValue
    }
    return out
  }
  return undefined
}

function coerceParam(def: FlowParamDef, value: unknown): FlowParamValue | undefined {
  switch (def.type) {
    case 'text': {
      const next = typeof value === 'string' ? value.trim().slice(0, 2_000) : ''
      return next || undefined
    }
    case 'textarea': {
      const next = typeof value === 'string' ? value.trim().slice(0, 8_000) : ''
      return next || undefined
    }
    case 'number': {
      if (value === '' || value == null) return undefined
      const next = Number(value)
      return Number.isFinite(next) ? next : undefined
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : value === 'true' ? true : value === 'false' ? false : undefined
    case 'select': {
      const next = typeof value === 'string' ? value.trim() : ''
      if (!next) return undefined
      return def.options?.some((option) => option.value === next) ? next : undefined
    }
    case 'tags': {
      const list = stringList(value, 20, 60)
      return list.length > 0 ? list : undefined
    }
    case 'json': {
      if (value == null || value === '') return undefined
      if (typeof value === 'string') {
        try {
          return sanitizeJsonValue(JSON.parse(value))
        } catch {
          return undefined
        }
      }
      return sanitizeJsonValue(value)
    }
    case 'flow': {
      const next = typeof value === 'string' ? value.trim().slice(0, 64) : ''
      return next || undefined
    }
    default:
      return undefined
  }
}

export function sanitizeFlowParams(
  actionId: string,
  raw: unknown,
): { params: FlowParams; missing: string[] } {
  const action = getFlowAction(actionId)
  if (!action) return { params: {}, missing: [] }
  const record = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}
  const params: FlowParams = {}
  const missing: string[] = []
  for (const def of action.params) {
    if (def.type === 'boolean') {
      const next = coerceParam(def, record[def.key])
      if (next !== undefined) params[def.key] = next
      continue
    }
    const next = coerceParam(def, record[def.key])
    if (next === undefined) {
      if (def.required) missing.push(def.label)
      continue
    }
    params[def.key] = next
  }
  return { params, missing }
}

export function sanitizeFlowStep(raw: unknown): FlowDraftStep | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const title = text(record.title ?? record.name, 140)
  const detail = text(record.detail ?? record.description, 4_000)
  const actionId = typeof record.actionId === 'string' ? record.actionId.trim().slice(0, 80) : ''
  const flowId = typeof record.flowId === 'string' ? record.flowId.trim().slice(0, 64) : ''
  const condition = typeof record.condition === 'string' ? record.condition.trim().slice(0, 240) : ''
  const continueOnError = record.continueOnError === true
  if (actionId && getFlowAction(actionId)) {
    const { params } = sanitizeFlowParams(actionId, record.params)
    return {
      actionId,
      ...(Object.keys(params).length > 0 ? { params } : {}),
      ...(condition ? { condition } : {}),
      ...(continueOnError ? { continueOnError: true } : {}),
      ...(title ? { title } : {}),
      ...(detail ? { detail } : {}),
    }
  }
  if (flowId) {
    return {
      flowId,
      ...(condition ? { condition } : {}),
      ...(continueOnError ? { continueOnError: true } : {}),
      ...(title ? { title } : {}),
      ...(detail ? { detail } : {}),
    }
  }
  // Legacy prose-only entries stay visible but are not executable.
  if (title || detail) return { ...(title ? { title } : {}), ...(detail ? { detail } : {}) }
  return null
}

export function sanitizeFlowTrigger(raw: unknown): FlowDraftTrigger | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const title = text(record.title ?? record.name, 140)
  const detail = text(record.detail ?? record.description, 4_000)
  const type = typeof record.type === 'string' ? record.type.trim().slice(0, 80) : ''
  const entityKinds = stringList(record.entityKinds ?? record.kinds, 12, 40)
  const tags = stringList(record.tags, 20, 60)
  const condition = typeof record.condition === 'string' ? record.condition.trim().slice(0, 240) : ''
  if (type && getFlowTrigger(type)) {
    return {
      type,
      ...(entityKinds.length > 0 ? { entityKinds } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      ...(condition ? { condition } : {}),
      ...(title ? { title } : {}),
      ...(detail ? { detail } : {}),
    }
  }
  if (title || detail) return { ...(title ? { title } : {}), ...(detail ? { detail } : {}) }
  return null
}

export function validateFlowDraft(input: {
  steps: FlowDraftStep[]
  triggers: FlowDraftTrigger[]
}): string[] {
  const issues: string[] = []
  if (input.triggers.length === 0) issues.push('Add at least one trigger so the flow knows when to run.')
  input.triggers.forEach((trigger, index) => {
    if (!trigger.type) issues.push(`Trigger ${index + 1} needs a type.`)
    const issue = conditionIssue(trigger.condition)
    if (issue) issues.push(`Trigger ${index + 1}: ${issue}`)
  })
  const executable = input.steps.filter((step) => step.actionId || step.flowId)
  if (executable.length === 0) issues.push('Add at least one executable step.')
  input.steps.forEach((step, index) => {
    if (!step.actionId && !step.flowId) {
      issues.push(`Step ${index + 1} is a note only. Pick an action so it can run.`)
      return
    }
    if (step.actionId) {
      const { missing } = sanitizeFlowParams(step.actionId, step.params)
      for (const label of missing) issues.push(`Step ${index + 1} needs ${label.toLowerCase()}.`)
    }
    const issue = conditionIssue(step.condition)
    if (issue) issues.push(`Step ${index + 1}: ${issue}`)
  })
  return issues
}

export function summarizeFlowStep(step: FlowDraftStep): string {
  if (step.flowId && !step.actionId) return `Run flow ${step.flowId}`
  const action = getFlowAction(step.actionId)
  if (!action) {
    return step.title ? `${step.title} (not runnable yet)` : 'No action selected'
  }
  const params = step.params ?? {}
  const parts: string[] = []
  for (const def of action.params) {
    const value = params[def.key]
    if (value == null || value === '') continue
    if (Array.isArray(value)) parts.push(value.join(', '))
    else if (typeof value === 'object') parts.push(JSON.stringify(value).slice(0, 80))
    else parts.push(String(value).slice(0, 80))
    if (parts.length >= 2) break
  }
  return parts.length > 0 ? `${action.label}: ${parts.join(' · ')}` : action.label
}

export function summarizeFlowTrigger(trigger: FlowDraftTrigger): string {
  const base = getFlowTrigger(trigger.type)?.label ?? trigger.title ?? 'No trigger selected'
  const extras: string[] = []
  if (trigger.entityKinds?.length) extras.push(`only ${trigger.entityKinds.join(', ')}`)
  if (trigger.tags?.length) extras.push(`tagged ${trigger.tags.join(', ')}`)
  if (trigger.condition) extras.push(`when ${trigger.condition}`)
  return extras.length > 0 ? `${base} (${extras.join('; ')})` : base
}

export const FLOW_TEMPLATES: FlowTemplate[] = [
  {
    id: 'daily-focus',
    name: 'Daily focus nudge',
    description: 'Send yourself a compact reminder of your latest idea and goal.',
    category: 'notify',
    kind: 'automation',
    triggers: [{ type: 'manual' }],
    steps: [
      { actionId: 'data.latest_digest' },
      {
        actionId: 'notify.user',
        params: {
          title: '{{steps.0.title}}',
          body: '{{steps.0.body}}',
          ctaUrl: '{{steps.0.ctaUrl}}',
          type: 'reminder',
        },
      },
    ],
    highlights: ['Fetches live data', 'Chains step output', 'One click to run'],
  },
  {
    id: 'idea-to-goal',
    name: 'Idea → goal follow-up',
    description: 'Every new idea automatically creates a follow-up goal.',
    category: 'goals',
    kind: 'automation',
    triggers: [{ type: 'note.created' }],
    steps: [
      {
        actionId: 'objects.goal.create',
        params: {
          title: 'Follow up: {{object.title}}',
          description: '{{object.content}}',
          status: 'todo',
          priority: 'medium',
          tags: ['follow-up'],
        },
      },
    ],
    highlights: ['No manual copy-paste', 'Keeps idea context', 'Tags the new goal'],
  },
  {
    id: 'goal-complete-celebration',
    name: 'Goal completed nudge',
    description: 'Get a notification when a goal moves to done.',
    category: 'notify',
    kind: 'automation',
    triggers: [{ type: 'goal.updated', condition: "object.status == 'done'" }],
    steps: [
      {
        actionId: 'notify.user',
        params: {
          title: 'Goal complete',
          body: 'Nice work — {{object.title}} is done.',
          type: 'update',
        },
      },
    ],
    highlights: ['Condition-aware', 'Quiet unless done', 'Works from app, API, MCP'],
  },
  {
    id: 'weekly-review',
    name: 'Weekly review note',
    description: 'Capture a snapshot of your latest idea and goal as a review note.',
    category: 'ideas',
    kind: 'automation',
    triggers: [{ type: 'manual' }],
    steps: [
      { actionId: 'data.latest_digest' },
      {
        actionId: 'objects.idea.create',
        params: {
          title: 'Weekly review — {{steps.0.goal.title}}',
          content: '{{steps.0.body}}',
          tags: ['weekly-review'],
        },
      },
    ],
    highlights: ['Reusable ritual', 'Creates a searchable note', 'Shows chained variables'],
  },
  {
    id: 'event-prep',
    name: 'Event prep reminder',
    description: 'When a calendar event is added, send yourself the details.',
    category: 'events',
    kind: 'automation',
    triggers: [{ type: 'event.created' }],
    steps: [
      {
        actionId: 'notify.user',
        params: {
          title: 'New event: {{object.title}}',
          body: 'Starts {{object.startTime}}. Review the agenda before it begins.',
          type: 'reminder',
        },
      },
    ],
    highlights: ['Calendar aware', 'Context in the message', 'Zero setup beyond install'],
  },
  {
    id: 'form-triage',
    name: 'Form triage goal',
    description: 'Turn every new form into a review goal.',
    category: 'forms',
    kind: 'automation',
    triggers: [{ type: 'form.created' }],
    steps: [
      {
        actionId: 'objects.goal.create',
        params: {
          title: 'Review form: {{object.title}}',
          description: 'Decide whether this form should be published or archived.',
          status: 'todo',
          priority: 'low',
          tags: ['form-triage'],
        },
      },
    ],
    highlights: ['Never miss a form', 'Lightweight triage', 'Composable with other flows'],
  },
]

export function getFlowTemplate(id: string | undefined | null): FlowTemplate | null {
  if (!id) return null
  return FLOW_TEMPLATES.find((template) => template.id === id) ?? null
}

export function cloneTemplate(template: FlowTemplate): {
  name: string
  description: string
  kind: FlowTemplate['kind']
  triggers: FlowDraftTrigger[]
  steps: FlowDraftStep[]
} {
  return {
    name: template.name,
    description: template.description,
    kind: template.kind,
    triggers: template.triggers.map((trigger) => ({
      ...trigger,
      ...(trigger.entityKinds ? { entityKinds: [...trigger.entityKinds] } : {}),
      ...(trigger.tags ? { tags: [...trigger.tags] } : {}),
    })),
    steps: template.steps.map((step) => ({
      ...step,
      ...(step.params
        ? { params: JSON.parse(JSON.stringify(step.params)) as NonNullable<FlowDraftStep['params']> }
        : {}),
    })),
  }
}

export function catalogForPrompt(): string {
  const actions = FLOW_ACTIONS.map((action) => {
    const params = action.params
      .map((param) => `${param.key}${param.required ? '*' : ''}:${param.type}`)
      .join(', ')
    return `- ${action.id} (${action.label}) params { ${params || 'none'} }`
  }).join('\n')
  const triggers = FLOW_TRIGGERS.map(
    (trigger) =>
      `- ${trigger.id} (${trigger.label})${trigger.entityKinds?.length ? ` kinds=${trigger.entityKinds.join(',')}` : ''}`,
  ).join('\n')
  return `ACTIONS:\n${actions}\n\nTRIGGERS:\n${triggers}`
}

/** Deterministic draft used when no AI provider is configured. */
export function draftFlowFromRules(prompt: string): {
  name: string
  description: string
  triggers: FlowDraftTrigger[]
  steps: FlowDraftStep[]
  matchedTemplateId: string | null
} {
  const input = prompt.toLowerCase()
  const keywordMatches: Record<string, string[]> = {
    'daily-focus': ['daily', 'focus', 'digest', 'remind', 'morning'],
    'idea-to-goal': ['idea', 'goal', 'follow up', 'follow-up', 'convert'],
    'goal-complete-celebration': ['completed', 'done', 'celebrate', 'finish'],
    'weekly-review': ['weekly', 'review', 'retro', 'summary'],
    'event-prep': ['event', 'calendar', 'meeting', 'reminder'],
    'form-triage': ['form', 'triage', 'response'],
  }
  let best: { id: string; score: number } | null = null
  for (const [id, words] of Object.entries(keywordMatches)) {
    const score = words.reduce((total, word) => total + (input.includes(word) ? 1 : 0), 0)
    if (score > 0 && (!best || score > best.score)) best = { id, score }
  }
  const template = getFlowTemplate(best?.id)
  if (template) {
    const cloned = cloneTemplate(template)
    return { ...cloned, matchedTemplateId: template.id }
  }
  return {
    name: prompt.trim().slice(0, 60) || 'New flow',
    description: prompt.trim(),
    triggers: [{ type: 'manual' }],
    steps: [
      {
        actionId: 'notify.user',
        params: {
          title: 'Flow update',
          body: prompt.trim().slice(0, 400) || 'This flow ran.',
        },
      },
    ],
    matchedTemplateId: null,
  }
}
