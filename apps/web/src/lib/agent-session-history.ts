import { ulid } from '@kylrix/protocol'
import type { AgentToolCall } from '../server/agent-tool-types'
import { sanitizeToolCalls } from '../server/agent-tool-types'

export type SessionHistoryMessage = {
  id: string
  role: string
  content: string
  source: string | null
  author: string | null
  createdAt: string | null
  isPublic?: boolean
  metadata?: Record<string, unknown> | null
  toolCalls?: AgentToolCall[]
  localOnly?: boolean
  pendingSend?: boolean
}

export type NormalizedSessionMessage = Omit<SessionHistoryMessage, 'id'> & { id?: string }

export function normalizeSessionMessage(
  value: unknown,
  fallbackId?: string,
): SessionHistoryMessage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const role = typeof record.role === 'string' ? record.role.trim() : ''
  const content = typeof record.content === 'string' ? record.content : ''
  if (!role || !content.trim()) return null
  const id =
    typeof record.id === 'string' && record.id.trim()
      ? record.id.trim()
      : fallbackId || ulid()
  const toolCalls = sanitizeToolCalls(record.toolCalls)
  const metadata =
    record.metadata && typeof record.metadata === 'object' && !Array.isArray(record.metadata)
      ? (record.metadata as Record<string, unknown>)
      : null
  return {
    id,
    role,
    content,
    source: typeof record.source === 'string' && record.source.trim() ? record.source : null,
    author: typeof record.author === 'string' && record.author.trim() ? record.author : null,
    createdAt:
      typeof record.createdAt === 'string' && record.createdAt.trim()
        ? record.createdAt
        : null,
    ...(record.isPublic === true ? { isPublic: true } : {}),
    ...(metadata ? { metadata } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
    ...(record.localOnly === true ? { localOnly: true } : {}),
    ...(record.pendingSend === true ? { pendingSend: true } : {}),
  }
}

export function normalizeSessionMessages(value: unknown, limit = 200): SessionHistoryMessage[] {
  if (!Array.isArray(value)) return []
  const result: SessionHistoryMessage[] = []
  for (let index = 0; index < value.length; index += 1) {
    const message = normalizeSessionMessage(value[index], `history-${index}`)
    if (message) result.push(message)
  }
  return result.slice(-Math.max(1, limit))
}

function matchKey(message: { role: string; content: string }): string {
  return `${message.role}\u0000${message.content}`
}

export function mergeSessionMessages(
  remoteInput: unknown,
  localInput: unknown,
  limit = 200,
): SessionHistoryMessage[] {
  const remote = normalizeSessionMessages(remoteInput, limit)
  const local = normalizeSessionMessages(localInput, limit)
  if (remote.length === 0) return local
  if (local.length === 0) return remote

  const remoteIds = new Set(remote.map((message) => message.id))
  const remoteContent = new Map<string, number>()
  for (const message of remote) {
    const key = matchKey(message)
    remoteContent.set(key, (remoteContent.get(key) ?? 0) + 1)
  }

  const extras: SessionHistoryMessage[] = []
  for (const message of local) {
    if (remoteIds.has(message.id)) continue
    const key = matchKey(message)
    const remaining = remoteContent.get(key) ?? 0
    if (remaining > 0 && !message.pendingSend && !message.localOnly) {
      remoteContent.set(key, remaining - 1)
      continue
    }
    if (message.pendingSend || message.localOnly) {
      extras.push(message)
      continue
    }
    if (remaining === 0) extras.push(message)
    else remoteContent.set(key, remaining - 1)
  }

  return [...remote, ...extras].slice(-limit)
}

export function roleLabel(role: string): string {
  if (role === 'user') return 'User'
  if (role === 'assistant') return 'Assistant'
  if (role === 'system') return 'System'
  return role || 'Message'
}

export function formatSessionMessagesForCopy(
  messages: Array<{ role: string; content: string }>,
  limit = 19_999,
): string {
  const text = messages
    .map((message) => `${roleLabel(message.role)}:\n${message.content.trim()}`)
    .filter((block) => block.trim().length > 0)
    .join('\n\n')
  if (text.length <= limit) return text
  let tail = text.slice(text.length - limit)
  const first = tail.charCodeAt(0)
  if (first >= 0xdc00 && first <= 0xdfff) tail = tail.slice(1)
  return tail.replace(/^\s+/, '')
}
