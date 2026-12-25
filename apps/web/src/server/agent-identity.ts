import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { InboxError } from './inbox-errors'
import type { JsonObject } from '../lib/json-value'
import {
  changeAgentOwnership,
  deleteAgentContext,
  deleteAgentIdentity,
  deleteAgentMemory,
  getAgentIdentity,
  grantAgentPermission,
  listAgentContexts,
  listAgentIdentities,
  listAgentMemories,
  listAgentOwnershipEvents,
  listAgentPermissions,
  mintAgentIdentity,
  revokeAgentPermission,
  rotateAgentKeychain,
  setAgentContext,
  setAgentMemory,
  unlockAgentKeychain,
  updateAgentIdentity,
  upgradeAgentToStandalone,
} from './agent-identity.server'

async function requireUserId(): Promise<string> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session?.user.id) throw new InboxError(401, 'Authentication required', 'unauthorized')
  return session.user.id
}

export const listAgentIdentitiesFn = createServerFn({ method: 'GET' })
  .validator((input: { includeDetached?: boolean; limit?: number } | undefined) => ({
    includeDetached: Boolean(input?.includeDetached),
    limit: input?.limit ? Number(input.limit) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listAgentIdentities(userId, data)
  })

export const getAgentIdentityFn = createServerFn({ method: 'GET' })
  .validator((input: { agentId: string }) => ({ agentId: String(input.agentId) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return getAgentIdentity(userId, data.agentId)
  })

export const mintAgentIdentityFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      name?: string | null
      username?: string | null
      email?: string | null
      bio?: string | null
      avatarUrl?: string | null
      agentType?: string | null
      parentId?: string | null
      isPublic?: boolean
      capabilities?: string[]
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : undefined,
      name: input.name ? String(input.name) : undefined,
      username: input.username ? String(input.username) : undefined,
      email: input.email === undefined || input.email === null ? input.email : String(input.email),
      bio: input.bio === undefined || input.bio === null ? input.bio : String(input.bio),
      avatarUrl:
        input.avatarUrl === undefined || input.avatarUrl === null
          ? input.avatarUrl
          : String(input.avatarUrl),
      agentType: input.agentType ? String(input.agentType) : undefined,
      parentId:
        input.parentId === undefined || input.parentId === null
          ? input.parentId
          : String(input.parentId),
      isPublic: Boolean(input.isPublic),
      capabilities: Array.isArray(input.capabilities)
        ? input.capabilities.map(String)
        : undefined,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    const result = await mintAgentIdentity(userId, data)
    const { keychainMekHex: _keychainMekHex, keychainKeyId: _keychainKeyId, ...identity } = result
    return identity
  })

export const updateAgentIdentityFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      agentId: string
      name?: string | null
      username?: string | null
      email?: string | null
      bio?: string | null
      avatarUrl?: string | null
      agentType?: string | null
      isPublic?: boolean
      capabilities?: string[]
    }) => ({
      agentId: String(input.agentId),
      name: input.name === undefined || input.name === null ? undefined : String(input.name),
      username:
        input.username === undefined || input.username === null
          ? undefined
          : String(input.username),
      email: input.email === undefined || input.email === null ? input.email : String(input.email),
      bio: input.bio === undefined || input.bio === null ? input.bio : String(input.bio),
      avatarUrl:
        input.avatarUrl === undefined || input.avatarUrl === null
          ? input.avatarUrl
          : String(input.avatarUrl),
      agentType:
        input.agentType === undefined || input.agentType === null
          ? undefined
          : String(input.agentType),
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      capabilities: Array.isArray(input.capabilities)
        ? input.capabilities.map(String)
        : undefined,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    const { agentId, ...input } = data
    return updateAgentIdentity(userId, agentId, input)
  })

export const deleteAgentIdentityFn = createServerFn({ method: 'POST' })
  .validator((input: { agentId: string }) => ({ agentId: String(input.agentId) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteAgentIdentity(userId, data.agentId)
  })

export const listAgentMemoriesFn = createServerFn({ method: 'GET' })
  .validator((input: { agentId: string; key?: string | null; limit?: number }) => ({
    agentId: String(input.agentId),
    key: input.key ? String(input.key) : undefined,
    limit: input.limit ? Number(input.limit) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listAgentMemories(userId, data.agentId, { key: data.key, limit: data.limit })
  })

export const setAgentMemoryFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      agentId: string
      key: string
      content: string
      metadata?: JsonObject | null
    }) => ({
      agentId: String(input.agentId),
      key: String(input.key),
      content: String(input.content),
      metadata: input.metadata ?? null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return setAgentMemory(userId, data.agentId, data)
  })

export const deleteAgentMemoryFn = createServerFn({ method: 'POST' })
  .validator((input: { agentId: string; id?: string | null; key?: string | null }) => ({
    agentId: String(input.agentId),
    id: input.id ? String(input.id) : undefined,
    key: input.key ? String(input.key) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteAgentMemory(userId, data.agentId, { id: data.id, key: data.key })
  })

export const listAgentContextsFn = createServerFn({ method: 'GET' })
  .validator((input: { agentId: string; key?: string | null; limit?: number }) => ({
    agentId: String(input.agentId),
    key: input.key ? String(input.key) : undefined,
    limit: input.limit ? Number(input.limit) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listAgentContexts(userId, data.agentId, { key: data.key, limit: data.limit })
  })

export const setAgentContextFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      agentId: string
      key: string
      content: string
      metadata?: JsonObject | null
    }) => ({
      agentId: String(input.agentId),
      key: String(input.key),
      content: String(input.content),
      metadata: input.metadata ?? null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return setAgentContext(userId, data.agentId, data)
  })

export const deleteAgentContextFn = createServerFn({ method: 'POST' })
  .validator((input: { agentId: string; id?: string | null; key?: string | null }) => ({
    agentId: String(input.agentId),
    id: input.id ? String(input.id) : undefined,
    key: input.key ? String(input.key) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteAgentContext(userId, data.agentId, { id: data.id, key: data.key })
  })

export const listAgentPermissionsFn = createServerFn({ method: 'GET' })
  .validator((input: { agentId: string }) => ({ agentId: String(input.agentId) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listAgentPermissions(userId, data.agentId)
  })

export const grantAgentPermissionFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      agentId: string
      principalId: string
      principalKind?: 'user' | 'agent'
      permission?: 'read' | 'write' | 'admin'
    }) => ({
      agentId: String(input.agentId),
      principalId: String(input.principalId),
      principalKind: input.principalKind === 'agent' ? ('agent' as const) : ('user' as const),
      permission:
        input.permission === 'write' || input.permission === 'admin'
          ? input.permission
          : ('read' as const),
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return grantAgentPermission(userId, data.agentId, data)
  })

export const revokeAgentPermissionFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      agentId: string
      id?: string | null
      principalId?: string | null
      principalKind?: 'user' | 'agent'
    }) => ({
      agentId: String(input.agentId),
      id: input.id ? String(input.id) : undefined,
      principalId: input.principalId ? String(input.principalId) : undefined,
      principalKind: input.principalKind === 'agent' ? ('agent' as const) : ('user' as const),
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return revokeAgentPermission(userId, data.agentId, data)
  })

export const listAgentOwnershipEventsFn = createServerFn({ method: 'GET' })
  .validator((input: { agentId: string }) => ({ agentId: String(input.agentId) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listAgentOwnershipEvents(userId, data.agentId)
  })

export const changeAgentOwnershipFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      agentId: string
      action: 'detach' | 'attach'
      consentAs: 'owner' | 'agent'
      targetOwnerId?: string | null
      asAgentId?: string | null
    }) => ({
      agentId: String(input.agentId),
      action: input.action === 'attach' ? ('attach' as const) : ('detach' as const),
      consentAs: input.consentAs === 'agent' ? ('agent' as const) : ('owner' as const),
      targetOwnerId: input.targetOwnerId ? String(input.targetOwnerId) : null,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    const { agentId, ...input } = data
    return changeAgentOwnership(userId, agentId, input)
  })

export const unlockAgentKeychainFn = createServerFn({ method: 'POST' })
  .validator((input: { agentId: string }) => ({ agentId: String(input.agentId) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return unlockAgentKeychain(userId, data.agentId)
  })

export const rotateAgentKeychainFn = createServerFn({ method: 'POST' })
  .validator((input: { agentId: string }) => ({ agentId: String(input.agentId) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    const result = await rotateAgentKeychain(userId, data.agentId)
    const { keychainMekHex: _keychainMekHex, keychainKeyId: _keychainKeyId, ...identity } = result
    return identity
  })

export const upgradeAgentToStandaloneFn = createServerFn({ method: 'POST' })
  .validator(
    (input: { agentId: string; email?: string | null; username?: string | null; name?: string | null }) => ({
      agentId: String(input.agentId),
      email: input.email ? String(input.email) : null,
      username: input.username ? String(input.username) : null,
      name: input.name ? String(input.name) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    const { agentId, ...input } = data
    return upgradeAgentToStandalone(userId, agentId, input)
  })
