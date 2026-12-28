import type { LocalRecord } from '../offline/store'
import { getLocalStoreRecordSync, listLocalStoreSync } from '../offline/store'
import type { ObjectKind } from './queue'
import {
  deleteLocalAgentSession,
  getLocalAgentSession,
  listLocalAgentSessions,
  saveLocalAgentSession,
} from '../offline/agent-store'
import {
  deleteLocalFeedItem,
  getLocalFeedItem,
  listLocalFeedItems,
  saveLocalFeedItem,
} from '../offline/feed-store'
import {
  deleteLocalEvent,
  getLocalEvent,
  listLocalEvents,
  saveLocalEvent,
} from '../offline/event-store'
import {
  deleteLocalFlow,
  getLocalFlow,
  listLocalFlows,
  saveLocalFlow,
} from '../offline/flow-store'
import {
  deleteLocalForm,
  getLocalForm,
  listLocalForms,
  saveLocalForm,
} from '../offline/form-store'
import {
  deleteLocalGoal,
  getLocalGoal,
  listLocalGoals,
  saveLocalGoal,
} from '../offline/goal-store'
import {
  deleteLocalIdea,
  getLocalIdea,
  listLocalIdeas,
  saveLocalIdea,
} from '../offline/idea-store'
import {
  deleteLocalTotpItem,
  listLocalTotpItems,
  saveLocalTotpItem,
} from '../offline/totp-store'
import {
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
} from '../offline/vault-store'
import {
  deleteLocalInboxChannel,
  deleteLocalInboxConversation,
  deleteLocalInboxDraft,
  deleteLocalInboxMessage,
  deleteLocalInboxThread,
  deleteLocalInboxThreadMessage,
  getLocalInboxChannel,
  getLocalInboxConversation,
  getLocalInboxDraft,
  getLocalInboxMessage,
  getLocalInboxThread,
  getLocalInboxThreadMessage,
  listLocalInboxConversations,
  saveLocalInboxChannel,
  saveLocalInboxConversation,
  saveLocalInboxDraft,
  saveLocalInboxMessage,
  saveLocalInboxThread,
  saveLocalInboxThreadMessage,
} from '../offline/inbox-store'

export type LocalRow = { id: string; updatedAt?: string | null; createdAt?: string | null }

export const STORE_BY_KIND: Record<ObjectKind, string> = {
  goal: 'goals',
  idea: 'ideas',
  event: 'events',
  form: 'forms',
  flow: 'flows',
  vault: 'vault',
  totp: 'totp',
  agent: 'agentSessions',
  feed: 'feed',
  inbox: 'inboxConversations',
  inbox_message: 'inboxMessages',
  inbox_channel: 'inboxChannels',
  inbox_thread: 'inboxThreads',
  inbox_thread_message: 'inboxThreadMessages',
  inbox_draft: 'inboxDrafts',
}

export const CACHE_BY_KIND: Record<ObjectKind, string> = {
  goal: 'goals',
  idea: 'ideas',
  event: 'events',
  form: 'forms',
  flow: 'flows',
  vault: 'vault:secrets',
  totp: 'vault:totp',
  agent: 'agent-sessions',
  feed: 'feed',
  inbox: 'inboxConversations',
  inbox_message: 'inboxMessages',
  inbox_channel: 'inboxChannels',
  inbox_thread: 'inboxThreads',
  inbox_thread_message: 'inboxThreadMessages',
  inbox_draft: 'inboxDrafts',
}

export const KIND_BY_STORE: Record<string, ObjectKind> = Object.fromEntries(
  Object.entries(STORE_BY_KIND).map(([kind, store]) => [store, kind as ObjectKind]),
)

export function listLocalRowsSync(kind: ObjectKind): LocalRow[] {
  return listLocalStoreSync<LocalRecord>(STORE_BY_KIND[kind])
}

export function getLocalRowSync(kind: ObjectKind, id: string): LocalRow | null {
  return getLocalStoreRecordSync<LocalRecord>(STORE_BY_KIND[kind], id)
}

export async function listLocalRows(kind: ObjectKind): Promise<LocalRow[]> {
  switch (kind) {
    case 'goal':
      return listLocalGoals()
    case 'idea':
      return listLocalIdeas()
    case 'event':
      return listLocalEvents()
    case 'form':
      return listLocalForms()
    case 'flow':
      return listLocalFlows()
    case 'vault':
      return listLocalVaultItems()
    case 'totp':
      return listLocalTotpItems()
    case 'agent':
      return listLocalAgentSessions()
    case 'feed':
      return listLocalFeedItems()
    case 'inbox':
      return listLocalInboxConversations()
    case 'inbox_message':
      return listLocalStoreSync<LocalRow>('inboxMessages')
    case 'inbox_channel':
      return listLocalStoreSync<LocalRow>('inboxChannels')
    case 'inbox_thread':
      return listLocalStoreSync<LocalRow>('inboxThreads')
    case 'inbox_thread_message':
      return listLocalStoreSync<LocalRow>('inboxThreadMessages')
    case 'inbox_draft':
      return listLocalStoreSync<LocalRow>('inboxDrafts')
  }
}

export async function getLocalRow(kind: ObjectKind, id: string): Promise<LocalRow | null> {
  switch (kind) {
    case 'goal':
      return getLocalGoal(id)
    case 'idea':
      return getLocalIdea(id)
    case 'event':
      return getLocalEvent(id)
    case 'form':
      return getLocalForm(id)
    case 'flow':
      return getLocalFlow(id)
    case 'vault': {
      const rows = await listLocalVaultItems()
      return rows.find((row) => row.id === id) ?? null
    }
    case 'totp': {
      const rows = await listLocalTotpItems()
      return rows.find((row) => row.id === id) ?? null
    }
    case 'agent':
      return getLocalAgentSession(id)
    case 'feed':
      return getLocalFeedItem(id)
    case 'inbox':
      return getLocalInboxConversation(id)
    case 'inbox_message':
      return getLocalInboxMessage(id)
    case 'inbox_channel':
      return getLocalInboxChannel(id)
    case 'inbox_thread':
      return getLocalInboxThread(id)
    case 'inbox_thread_message':
      return getLocalInboxThreadMessage(id)
    case 'inbox_draft':
      return getLocalInboxDraft(id)
  }
}

export async function saveLocalRow(kind: ObjectKind, row: LocalRow): Promise<void> {
  switch (kind) {
    case 'goal':
      await saveLocalGoal(row as Parameters<typeof saveLocalGoal>[0])
      return
    case 'idea':
      await saveLocalIdea(row as Parameters<typeof saveLocalIdea>[0])
      return
    case 'event':
      await saveLocalEvent(row as Parameters<typeof saveLocalEvent>[0])
      return
    case 'form':
      await saveLocalForm(row as Parameters<typeof saveLocalForm>[0])
      return
    case 'flow':
      await saveLocalFlow(row as Parameters<typeof saveLocalFlow>[0])
      return
    case 'vault':
      await saveLocalVaultItem(row as Parameters<typeof saveLocalVaultItem>[0])
      return
    case 'totp':
      await saveLocalTotpItem(row as Parameters<typeof saveLocalTotpItem>[0])
      return
    case 'agent':
      await saveLocalAgentSession(row as Parameters<typeof saveLocalAgentSession>[0])
      return
    case 'feed':
      await saveLocalFeedItem(row as Parameters<typeof saveLocalFeedItem>[0])
      return
    case 'inbox':
      await saveLocalInboxConversation(row as Parameters<typeof saveLocalInboxConversation>[0])
      return
    case 'inbox_message':
      await saveLocalInboxMessage(row as Parameters<typeof saveLocalInboxMessage>[0])
      return
    case 'inbox_channel':
      await saveLocalInboxChannel(row as Parameters<typeof saveLocalInboxChannel>[0])
      return
    case 'inbox_thread':
      await saveLocalInboxThread(row as Parameters<typeof saveLocalInboxThread>[0])
      return
    case 'inbox_thread_message':
      await saveLocalInboxThreadMessage(row as Parameters<typeof saveLocalInboxThreadMessage>[0])
      return
    case 'inbox_draft':
      await saveLocalInboxDraft(row as Parameters<typeof saveLocalInboxDraft>[0])
      return
  }
}

export async function removeLocalRow(kind: ObjectKind, id: string): Promise<void> {
  switch (kind) {
    case 'goal':
      await deleteLocalGoal(id)
      return
    case 'idea':
      await deleteLocalIdea(id)
      return
    case 'event':
      await deleteLocalEvent(id)
      return
    case 'form':
      await deleteLocalForm(id)
      return
    case 'flow':
      await deleteLocalFlow(id)
      return
    case 'vault':
      await deleteLocalVaultItem(id)
      return
    case 'totp':
      await deleteLocalTotpItem(id)
      return
    case 'agent':
      await deleteLocalAgentSession(id)
      return
    case 'feed':
      await deleteLocalFeedItem(id)
      return
    case 'inbox':
      await deleteLocalInboxConversation(id)
      return
    case 'inbox_message':
      await deleteLocalInboxMessage(id)
      return
    case 'inbox_channel':
      await deleteLocalInboxChannel(id)
      return
    case 'inbox_thread':
      await deleteLocalInboxThread(id)
      return
    case 'inbox_thread_message':
      await deleteLocalInboxThreadMessage(id)
      return
    case 'inbox_draft':
      await deleteLocalInboxDraft(id)
      return
  }
}

export function isPendingRow(row: LocalRow): boolean {
  const record = row as Record<string, unknown>
  return Boolean(
    record.pendingAction ||
      record.pendingDelete ||
      record.pendingKind ||
      record.pendingSend ||
      record.pendingMove,
  )
}

export function isDeletedRow(row: LocalRow): boolean {
  const record = row as Record<string, unknown>
  return Boolean(record.pendingDelete || record.pendingKind === 'delete')
}

export function stripLocalMarkers<T extends object>(row: T): T {
  const copy = { ...row } as Record<string, unknown>
  delete copy.localOnly
  delete copy.pendingAction
  delete copy.pendingDelete
  delete copy.pendingKind
  delete copy.pendingType
  delete copy.pendingMetadata
  delete copy.pendingAccount
  delete copy.pendingBaseUpdatedAt
  delete copy.pendingPatch
  delete copy.pendingSend
  delete copy.shareChanged
  delete copy.pendingMove
  delete copy.pendingMoveSource
  delete copy.pendingMoveTarget
  return copy as T
}
