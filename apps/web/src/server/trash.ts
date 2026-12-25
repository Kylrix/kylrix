import { createServerFn } from '@tanstack/react-start'
import type { JsonObject } from '../lib/json-value'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { parseExpectedUpdatedAt } from './sync-guard'
import {
  listTrashForUser,
  purgeTrashItemForUser,
  restoreTrashItemForUser,
} from './trash.server'

export type TrashKind = 'idea' | 'goal' | 'event' | 'form' | 'flow' | 'vault' | 'totp' | 'agent'

export type TrashItem = {
  kind: TrashKind
  id: string
  title: string
  deletedAt: string
  payload?: JsonObject
}

export const TRASH_RETENTION_DAYS = 30

const TRASH_KINDS: TrashKind[] = [
  'idea',
  'goal',
  'event',
  'form',
  'flow',
  'vault',
  'totp',
  'agent',
]

export function isTrashKind(value: unknown): value is TrashKind {
  return typeof value === 'string' && (TRASH_KINDS as string[]).includes(value)
}

export type RestoreTrashResult = {
  kind: TrashKind
  id: string
  restored: true
  updatedAt?: string | null
  conflict?: 'stale' | 'trashed'
  currentUpdatedAt?: string | null
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listTrash = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TrashItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return listTrashForUser(userId)
  },
)

export const restoreTrashItem = createServerFn({ method: 'POST' })
  .validator((input: { kind: string; id: string; expectedUpdatedAt?: string | null }) => {
    if (!isTrashKind(input.kind)) throw new Error('Unknown trash item kind')
    return {
      kind: input.kind,
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
    }
  })
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to restore items')
    return restoreTrashItemForUser(userId, data.kind, data.id, data.expectedUpdatedAt)
  })

export const purgeTrashItem = createServerFn({ method: 'POST' })
  .validator((input: { kind: string; id: string }) => {
    if (!isTrashKind(input.kind)) throw new Error('Unknown trash item kind')
    return { kind: input.kind, id: String(input.id) }
  })
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete items')
    return purgeTrashItemForUser(userId, data.kind, data.id)
  })
