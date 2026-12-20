import type { AgentMessage, AgentSession } from '../../server/agents'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'

export type LocalAgentSession = AgentSession & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  shareChanged?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

export type LocalAgentMessage = AgentMessage & {
  sessionId: string
  localOnly?: boolean
  pendingSend?: boolean
}

export type LocalAgentCheckpoint = {
  id: string
  sessionId: string
  summary: string
  next?: string
  kind: string
  createdAt: string
  localOnly: true
}

const sessionStore = createLocalStore<LocalAgentSession>('agentSessions')
const messageStore = createLocalStore<LocalAgentMessage>('agentMessages')
const checkpointStore = createLocalStore<LocalAgentCheckpoint>('agentCheckpoints')

export async function listLocalAgentSessions(): Promise<LocalAgentSession[]> {
  const rows = await sessionStore.list()
  return rows.sort((a, b) => ((a.updatedAt ?? '') < (b.updatedAt ?? '') ? 1 : -1))
}

export async function getLocalAgentSession(id: string): Promise<LocalAgentSession | null> {
  const rows = await sessionStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalAgentSession(session: LocalAgentSession): Promise<void> {
  await sessionStore.save(session)
}

export async function deleteLocalAgentSession(id: string): Promise<void> {
  await sessionStore.remove(id)
}

export async function restoreLocalAgentSession(id: string): Promise<void> {
  const row = await getLocalAgentSession(id)
  if (!row?.pendingDelete) return
  if (row.pendingAction || row.localOnly) {
    await sessionStore.save({ ...row, pendingDelete: undefined })
  } else {
    await sessionStore.remove(id)
  }
}

export function buildLocalAgentSession(input: {
  title?: string
  workspaceId?: string | null
}): LocalAgentSession {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    title: input.title?.trim().slice(0, 120) || 'New session',
    harness: 'kylrix',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: input.workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
  }
}

export function buildPendingAgentUpdate(
  session: AgentSession,
  patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
): LocalAgentSession {
  const existing = session as LocalAgentSession
  return {
    ...session,
    ...patch,
    ...capturePendingPatch(existing as unknown as Record<string, unknown>, patch),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: existing.pendingAction === 'create' ? 'create' : 'update',
    shareChanged: patch.isPublic !== undefined ? true : Boolean(existing.shareChanged),
  }
}

export function buildPendingAgentDelete(session: AgentSession): LocalAgentSession {
  return {
    ...session,
    pendingBaseUpdatedAt: pendingBaseOf(session as unknown as Record<string, unknown>),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}

export async function listPendingAgentMessages(): Promise<LocalAgentMessage[]> {
  const rows = await messageStore.list()
  return rows.filter((row) => row.pendingSend)
}

export async function listPendingAgentCheckpoints(): Promise<LocalAgentCheckpoint[]> {
  return checkpointStore.list()
}

export async function listLocalAgentMessages(sessionId: string): Promise<LocalAgentMessage[]> {
  const rows = await messageStore.list()
  return rows
    .filter((row) => row.sessionId === sessionId)
    .sort((a, b) => ((a.createdAt ?? '') < (b.createdAt ?? '') ? -1 : 1))
}

export async function saveLocalAgentMessage(message: LocalAgentMessage): Promise<void> {
  await messageStore.save(message)
}

export async function deleteLocalAgentMessage(id: string): Promise<void> {
  await messageStore.remove(id)
}

export function buildLocalAgentMessage(sessionId: string, content: string): LocalAgentMessage {
  return {
    id: `local_${crypto.randomUUID()}`,
    sessionId,
    role: 'user',
    content,
    source: 'kylrix-web-offline',
    author: null,
    createdAt: new Date().toISOString(),
    localOnly: true,
    pendingSend: true,
  }
}

export async function listLocalAgentCheckpoints(
  sessionId: string,
): Promise<LocalAgentCheckpoint[]> {
  const rows = await checkpointStore.list()
  return rows
    .filter((row) => row.sessionId === sessionId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
}

export async function saveLocalAgentCheckpoint(checkpoint: LocalAgentCheckpoint): Promise<void> {
  await checkpointStore.save(checkpoint)
}

export async function deleteLocalAgentCheckpoint(id: string): Promise<void> {
  await checkpointStore.remove(id)
}

export function buildLocalAgentCheckpoint(
  sessionId: string,
  input: { summary: string; next?: string; kind: string },
): LocalAgentCheckpoint {
  return {
    id: `local_${crypto.randomUUID()}`,
    sessionId,
    summary: input.summary.trim().slice(0, 8_000),
    next: input.next?.trim().slice(0, 2_000) || undefined,
    kind: input.kind,
    createdAt: new Date().toISOString(),
    localOnly: true,
  }
}
