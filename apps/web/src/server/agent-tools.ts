import { ulid } from '@kylrix/protocol'
import { recordAuditEvent, extractResourceId } from './audit'
import { createCheckpoint } from './agent-checkpoints'
import {
  appendObjectSessionMessage,
  buildObjectAgentContext,
} from './object-agent-sessions.server'
import { getAgentToolDescriptor, listAgentToolDescriptors, executeAgentToolAsUser } from './mcp'
import type { AgentToolCall, AgentToolDescriptor } from './agent-tool-types'
import type { JsonObject } from '../lib/json-value'

const SENSITIVE_KEY =
  /(password|secret|secretkey|mek|token|accesstoken|refreshtoken|apikey|api_key|private|sharekey|share_key|authorization|cookie|credential|envtext|env_text|unsealed|plaintext|^value$)/i

const OBJECT_ACTION_RE = /^(create|update|delete)_(idea|goal|event|form|flow|vault_item|authenticator)$/

type ObjectActionTarget = {
  action: 'create' | 'update' | 'delete'
  targetType: 'idea' | 'goal' | 'event' | 'form' | 'flow' | 'vault' | 'totp'
}

function objectActionTarget(name: string): ObjectActionTarget | null {
  const match = OBJECT_ACTION_RE.exec(name)
  if (!match) return null
  const action = match[1] as ObjectActionTarget['action']
  const kind = match[2]
  const targetType: ObjectActionTarget['targetType'] =
    kind === 'vault_item' ? 'vault' : kind === 'authenticator' ? 'totp' : (kind as ObjectActionTarget['targetType'])
  return { action, targetType }
}

async function recordObjectToolMemory(
  userId: string,
  name: string,
  args: Record<string, unknown>,
  result: unknown,
  ok: boolean,
  error: string | undefined,
  workspaceId: string | null | undefined,
): Promise<void> {
  const target = objectActionTarget(name)
  if (!target) return
  const targetId = extractResourceId(result) ?? extractResourceId(args)
  if (!targetId) return
  const title =
    typeof args.title === 'string'
      ? args.title
      : typeof args.name === 'string'
        ? args.name
        : null
  try {
    const built = await buildObjectAgentContext(userId, {
      targetType: target.targetType,
      targetId,
      kind: 'crud',
      workspaceId:
        typeof args.workspaceId === 'string' ? args.workspaceId : workspaceId ?? null,
      objectTitle: title,
    })
    const safeArgs = JSON.stringify(sanitizeAgentToolArguments(args)).slice(0, 800)
    const detail = ok
      ? `Result: ${previewToolResult(result, name)}`
      : `Error: ${truncate(error ?? 'failed', 400)}`
    const content = `${name} ${safeArgs} -> ${detail}`.slice(0, 2_000)
    const summary = `${target.action} ${target.targetType} · ${name}${ok ? '' : ' (failed)'}`
    await appendObjectSessionMessage({
      userId,
      sessionId: built.info.id,
      role: 'assistant',
      content,
      source: 'kylrix-sidekick-tool',
      metadata: { tool: name, action: target.action, ok },
    })
    await createCheckpoint({
      sessionId: built.info.id,
      userId,
      workspaceId: built.info.workspaceId ?? workspaceId ?? null,
      kind: 'progress',
      title: summary,
      summary: `${summary}\n${content}`.slice(0, 4_000),
      state: {
        status: ok ? 'done' : 'failed',
        decisions: [summary],
      },
      refs: { targetType: target.targetType, targetId },
      harness: 'kylrix',
    })
  } catch (recordError) {
    console.warn(
      '[agent-tools] failed to record object CRUD session',
      recordError instanceof Error ? recordError.message : recordError,
    )
  }
}

export type AgentToolRunContext = {
  workspaceId?: string | null
}

export type AgentToolRunResult = {
  ok: boolean
  record: AgentToolCall
  result?: unknown
  resultText: string
  error?: string
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[…]'
  if (value === null || value === undefined) return value
  if (typeof value === 'string') {
    return value.length > 240 ? `${value.slice(0, 240)}…` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((entry) => sanitizeValue(entry, depth + 1))
  }
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
      if (SENSITIVE_KEY.test(key)) {
        output[key] = '[redacted]'
      } else {
        output[key] = sanitizeValue(entry, depth + 1)
      }
    }
    return output
  }
  return String(value)
}

export function sanitizeAgentToolArguments(args: Record<string, unknown>): JsonObject {
  return sanitizeValue(args, 0) as JsonObject
}

function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text
  return `${text.slice(0, limit)}…`
}

function stringifySafe(value: unknown): string {
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 2) || String(value)
}

export function previewToolResult(result: unknown, name?: string): string {
  if (name === 'resolve_public_vault_secret' && typeof result === 'string') {
    return 'Resolved the shared vault item.'
  }
  const safe = sanitizeValue(result, 0)
  return truncate(stringifySafe(safe), 1200)
}

function schemaPropertyNames(descriptor: AgentToolDescriptor | null): string[] {
  const schema = descriptor?.inputSchema
  if (!schema || typeof schema !== 'object') return []
  const properties = (schema as { properties?: unknown }).properties
  if (!properties || typeof properties !== 'object') return []
  return Object.keys(properties)
}

export function compactToolCatalog(maxChars = 7000): string {
  const lines: string[] = []
  let used = 0
  for (const descriptor of listAgentToolDescriptors()) {
    const schema = descriptor.inputSchema as {
      properties?: Record<string, unknown>
      required?: unknown
    }
    const required = Array.isArray(schema.required)
      ? schema.required.filter((name): name is string => typeof name === 'string')
      : []
    const description = descriptor.description.replace(/\s+/g, ' ').trim().slice(0, 120)
    const line = `- ${descriptor.name}(${required.join(', ')}) [${descriptor.resource}:${descriptor.field}]: ${description}`
    if (used + line.length > maxChars) break
    lines.push(line)
    used += line.length + 1
  }
  return lines.join('\n')
}

export function searchAgentTools(query: string, limit = 12): AgentToolDescriptor[] {
  const needle = query.trim().toLowerCase()
  const descriptors = listAgentToolDescriptors()
  if (!needle) return descriptors.slice(0, limit)
  const terms = needle.split(/\s+/).filter(Boolean)
  const scored: Array<{ descriptor: AgentToolDescriptor; score: number }> = []
  for (const descriptor of descriptors) {
    const haystack = `${descriptor.name} ${descriptor.description} ${descriptor.resource}`.toLowerCase()
    let score = 0
    if (descriptor.name.toLowerCase() === needle) score += 100
    if (descriptor.name.toLowerCase().includes(needle)) score += 50
    for (const term of terms) {
      if (descriptor.name.toLowerCase().includes(term)) score += 16
      if (haystack.includes(term)) score += 4
    }
    if (score > 0) scored.push({ descriptor, score })
  }
  scored.sort((a, b) => b.score - a.score || a.descriptor.name.localeCompare(b.descriptor.name))
  return scored.slice(0, limit).map((entry) => entry.descriptor)
}

export function describeToolResult(
  name: string,
  ok: boolean,
  result: unknown,
  error?: string,
): string {
  if (!ok) {
    return `I couldn't run **${name}**: ${error || 'the tool returned an error.'}`
  }
  const value = result as Record<string, unknown> | unknown[] | string | null | undefined

  if (name === 'search' && value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as {
      ideas?: Array<Record<string, unknown>>
      goals?: Array<Record<string, unknown>>
      events?: Array<Record<string, unknown>>
    }
    const sections: string[] = []
    const ideas = Array.isArray(record.ideas) ? record.ideas : []
    const goals = Array.isArray(record.goals) ? record.goals : []
    const events = Array.isArray(record.events) ? record.events : []
    if (ideas.length > 0) {
      sections.push(
        `**Ideas (${ideas.length})**\n${ideas
          .slice(0, 8)
          .map((row) => `- ${String(row.title || 'Untitled idea')} (\`${String(row.id)}\`)`)
          .join('\n')}`,
      )
    }
    if (goals.length > 0) {
      sections.push(
        `**Goals (${goals.length})**\n${goals
          .slice(0, 8)
          .map(
            (row) =>
              `- ${String(row.title || 'Untitled goal')}${row.status ? ` — ${String(row.status)}` : ''} (\`${String(row.id)}\`)`,
          )
          .join('\n')}`,
      )
    }
    if (events.length > 0) {
      sections.push(
        `**Events (${events.length})**\n${events
          .slice(0, 8)
          .map(
            (row) =>
              `- ${String(row.title || 'Untitled event')}${row.startTime ? ` — ${String(row.startTime)}` : ''} (\`${String(row.id)}\`)`,
          )
          .join('\n')}`,
      )
    }
    return sections.length > 0 ? sections.join('\n\n') : 'No matches found.'
  }

  if (typeof value === 'string') {
    if (name === 'resolve_public_vault_secret') {
      return 'Resolved the shared vault item. Secret values stay out of chat metadata.'
    }
    return truncate(value.trim() || 'Done.', 1600)
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return 'No items found.'
    const lines = value.slice(0, 20).map((entry) => {
      if (!entry || typeof entry !== 'object') return `- ${String(entry)}`
      const row = entry as Record<string, unknown>
      const title = String(
        row.title ?? row.name ?? row.label ?? row.sessionTitle ?? row.account ?? row.id ?? 'Item',
      )
      const id = row.id ? ` (\`${String(row.id)}\`)` : ''
      const extras: string[] = []
      if (typeof row.status === 'string' && row.status) extras.push(row.status)
      if (typeof row.dueDate === 'string' && row.dueDate) extras.push(`due ${row.dueDate}`)
      if (typeof row.startTime === 'string' && row.startTime) extras.push(String(row.startTime))
      if (typeof row.updatedAt === 'string' && row.updatedAt) extras.push(`updated ${row.updatedAt}`)
      return `- ${title}${extras.length ? ` — ${extras.join(' · ')}` : ''}${id}`
    })
    const more = value.length > 20 ? `\n…and ${value.length - 20} more.` : ''
    return `Found ${value.length} item${value.length === 1 ? '' : 's'}:\n${lines.join('\n')}${more}`
  }

  if (value && typeof value === 'object') {
    const record: Record<string, unknown> = value
    const title = record.title ?? record.name ?? record.label
    const id = typeof record.id === 'string' ? record.id : null
    if (title) {
      return `Done: **${String(title)}**${id ? ` (\`${id}\`)` : ''}.`
    }
    const safe = sanitizeValue(record, 0)
    return truncate(stringifySafe(safe), 1600)
  }

  return 'Done.'
}

export async function runAgentToolCall(
  userId: string,
  name: string,
  args: Record<string, unknown>,
  ctx: AgentToolRunContext = {},
): Promise<AgentToolRunResult> {
  const started = Date.now()
  const descriptor = getAgentToolDescriptor(name)
  if (!descriptor) {
    const error = `Unknown tool: ${name}`
    return {
      ok: false,
      record: {
        id: ulid(),
        name,
        arguments: sanitizeAgentToolArguments(args),
        status: 'error',
        resultPreview: '',
        error,
        durationMs: 0,
      },
      resultText: error,
      error,
    }
  }

  const finalArgs: Record<string, unknown> = { ...args }
  if (
    ctx.workspaceId !== undefined &&
    finalArgs.workspaceId === undefined &&
    schemaPropertyNames(descriptor).includes('workspaceId')
  ) {
    finalArgs.workspaceId = ctx.workspaceId
  }

  try {
    const result = await executeAgentToolAsUser(userId, name, finalArgs)
    const durationMs = Math.max(0, Date.now() - started)
    const record: AgentToolCall = {
      id: ulid(),
      name,
      arguments: sanitizeAgentToolArguments(finalArgs),
      status: 'ok',
      resultPreview: previewToolResult(result, name),
      durationMs,
    }
    await recordAuditEvent({
      accountUserId: userId,
      actorUserId: userId,
      actorEmail: null,
      actorType: 'agent',
      actorId: 'kylrix-sidekick',
      onBehalfOfUserId: userId,
      workspaceId: ctx.workspaceId ?? null,
      action: `agent.${name}`,
      resourceType: descriptor.resource,
      resourceId:
        extractResourceId(finalArgs) ??
        (result && typeof result === 'object' ? extractResourceId(result) : null),
      status: 'success',
      source: 'web',
      metadata: { tool: name, durationMs },
    })
    await recordObjectToolMemory(
      userId,
      name,
      finalArgs,
      result,
      true,
      undefined,
      ctx.workspaceId ?? null,
    )
    return {
      ok: true,
      record,
      result,
      resultText: describeToolResult(name, true, result),
    }
  } catch (error) {
    const durationMs = Math.max(0, Date.now() - started)
    const message = error instanceof Error ? error.message : String(error)
    const record: AgentToolCall = {
      id: ulid(),
      name,
      arguments: sanitizeAgentToolArguments(finalArgs),
      status: 'error',
      resultPreview: '',
      error: truncate(message, 400),
      durationMs,
    }
    await recordAuditEvent({
      accountUserId: userId,
      actorUserId: userId,
      actorEmail: null,
      actorType: 'agent',
      actorId: 'kylrix-sidekick',
      onBehalfOfUserId: userId,
      workspaceId: ctx.workspaceId ?? null,
      action: `agent.${name}`,
      resourceType: descriptor.resource,
      resourceId: extractResourceId(finalArgs),
      status: 'error',
      source: 'web',
      metadata: { tool: name, durationMs, error: truncate(message, 240) },
    })
    await recordObjectToolMemory(
      userId,
      name,
      finalArgs,
      null,
      false,
      message,
      ctx.workspaceId ?? null,
    )
    return {
      ok: false,
      record,
      resultText: `Tool ${name} failed: ${message}`,
      error: message,
    }
  }
}
