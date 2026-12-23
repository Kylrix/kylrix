import { ulid } from '@kylrix/protocol'
import type { JsonObject } from '../lib/json-value'

export type AgentToolField = 'read' | 'write'

export type AgentToolDescriptor = {
  name: string
  description: string
  resource: string
  field: AgentToolField
  scope?: string
  inputSchema: JsonObject
}

export type AgentToolCall = {
  id: string
  name: string
  arguments: JsonObject
  status: 'ok' | 'error'
  resultPreview: string
  error?: string
  durationMs: number
}

export type AgentTurnMetadata = {
  toolCalls?: AgentToolCall[]
  provider?: string
  steps?: number
}

export function sanitizeToolCalls(value: unknown): AgentToolCall[] {
  if (!Array.isArray(value)) return []
  const calls: AgentToolCall[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const name = typeof row.name === 'string' ? row.name : ''
    if (!name) continue
    const args =
      row.arguments && typeof row.arguments === 'object' && !Array.isArray(row.arguments)
        ? (row.arguments as JsonObject)
        : {}
    calls.push({
      id: typeof row.id === 'string' && row.id ? row.id : ulid(),
      name,
      arguments: args,
      status: row.status === 'error' ? 'error' : 'ok',
      resultPreview: typeof row.resultPreview === 'string' ? row.resultPreview : '',
      ...(typeof row.error === 'string' && row.error ? { error: row.error } : {}),
      durationMs: typeof row.durationMs === 'number' && Number.isFinite(row.durationMs)
        ? Math.max(0, Math.round(row.durationMs))
        : 0,
    })
  }
  return calls.slice(0, 40)
}
