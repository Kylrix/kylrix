import type { AgentToolCall } from '../../server/agent-tool-types'
import { sanitizeToolCalls } from '../../server/agent-tool-types'
import {
  formatSessionMessagesForCopy,
  mergeSessionMessages,
  normalizeSessionMessages,
} from '../agent-session-history'
import {
  readCacheEntry,
  readCacheSync,
  subscribeLocalChanges,
  writeCache,
} from '../offline/store'

export type CrudChatMessage = {
  id?: string
  role: string
  content: string
  source?: string | null
  author?: string | null
  createdAt?: string | null
  isPublic?: boolean
  metadata?: Record<string, unknown> | null
  toolCalls?: AgentToolCall[]
  localOnly?: boolean
  pendingSend?: boolean
}

export type LocalCrudChat = {
  id: string
  kind: string
  objectId: string
  title: string
  messages: CrudChatMessage[]
  updatedAt: string
}

export function crudChatCacheKey(kind: string, id: string): string {
  return `crud-chat:${kind}:${id}`
}

export function crudChatCacheKind(kind: string, sessionKind: 'crud' | 'sidekick'): string {
  return sessionKind === 'sidekick' ? `${kind}:sidekick` : kind
}

function normalizeMessage(value: unknown): CrudChatMessage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const role = typeof record.role === 'string' ? record.role.trim() : ''
  const content = typeof record.content === 'string' ? record.content : ''
  if (!role || !content.trim()) return null
  const toolCalls = sanitizeToolCalls(record.toolCalls)
  return {
    ...(typeof record.id === 'string' && record.id.trim() ? { id: record.id.trim() } : {}),
    role,
    content,
    ...(typeof record.source === 'string' && record.source.trim() ? { source: record.source } : {}),
    ...(typeof record.author === 'string' && record.author.trim() ? { author: record.author } : {}),
    ...(typeof record.createdAt === 'string' && record.createdAt.trim()
      ? { createdAt: record.createdAt }
      : {}),
    ...(record.metadata && typeof record.metadata === 'object' && !Array.isArray(record.metadata)
      ? { metadata: record.metadata as Record<string, unknown> }
      : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
    ...(record.localOnly === true ? { localOnly: true } : {}),
    ...(record.pendingSend === true ? { pendingSend: true } : {}),
  }
}

function normalizeRecord(value: unknown): LocalCrudChat | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const kind = typeof record.kind === 'string' ? record.kind : ''
  const objectId = typeof record.objectId === 'string' ? record.objectId : ''
  if (!kind || !objectId) return null
  const messages = Array.isArray(record.messages)
    ? record.messages
        .map(normalizeMessage)
        .filter((item): item is CrudChatMessage => Boolean(item))
        .slice(-200)
    : []
  return {
    id: typeof record.id === 'string' && record.id ? record.id : `${kind}:${objectId}`,
    kind,
    objectId,
    title: typeof record.title === 'string' ? record.title : '',
    messages,
    updatedAt:
      typeof record.updatedAt === 'string' && record.updatedAt
        ? record.updatedAt
        : new Date(0).toISOString(),
  }
}

export function readLocalCrudChatSync(kind: string, id: string): LocalCrudChat | null {
  const entry = readCacheSync<LocalCrudChat>(crudChatCacheKey(kind, id))
  return normalizeRecord(entry?.items[0])
}

export async function readLocalCrudChat(kind: string, id: string): Promise<LocalCrudChat | null> {
  const entry = await readCacheEntry<LocalCrudChat>(crudChatCacheKey(kind, id))
  return normalizeRecord(entry?.items[0])
}

export async function writeLocalCrudChat(
  kind: string,
  id: string,
  input: { title?: string | null; messages: CrudChatMessage[]; updatedAt?: string },
): Promise<LocalCrudChat> {
  const previousSync = readLocalCrudChatSync(kind, id)
  const previous = previousSync ?? (input.title ? null : await readLocalCrudChat(kind, id))
  const messages = input.messages
    .map(normalizeMessage)
    .filter((item): item is CrudChatMessage => Boolean(item))
    .slice(-200)
  const next: LocalCrudChat = {
    id: `${kind}:${id}`,
    kind,
    objectId: id,
    title: (input.title ?? previous?.title ?? '').trim().slice(0, 200),
    messages,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  }
  await writeCache(crudChatCacheKey(kind, id), [next])
  return next
}

export function mergeCrudChatMessages(
  remote: unknown,
  local: unknown,
  limit = 200,
): CrudChatMessage[] {
  return mergeSessionMessages(remote, local, limit).map((message) => ({
    ...message,
  }))
}

export { normalizeSessionMessages, formatSessionMessagesForCopy }

export function subscribeLocalCrudChat(
  kind: string,
  id: string,
  listener: (record: LocalCrudChat | null) => void,
): () => void {
  const key = crudChatCacheKey(kind, id)
  return subscribeLocalChanges((change) => {
    if (change.store !== 'cache' || change.id !== key) return
    const entry = change.cacheEntry as { items?: LocalCrudChat[] } | undefined
    listener(normalizeRecord(entry?.items?.[0]))
  })
}
