import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import {
  deleteObjectAgentSessions,
  ensureObjectAgentSession,
  readObjectCrudChat,
} from './object-agent-sessions.server'
import type { ObjectAgentSessionInfo, ObjectSessionMessage } from './object-agent-sessions.server'
import { canWriteToWorkspace } from './workspaces.server'

export type { ObjectAgentSessionInfo, ObjectSessionMessage } from './object-agent-sessions.server'

async function requireUserId(): Promise<string> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session?.user.id) throw new Error('Sign in to use object agent sessions')
  return session.user.id
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export const ensureObjectAgentSessionRpc = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      targetType?: string
      targetId?: string
      kind?: string
      workspaceId?: string | null
      objectTitle?: string | null
    }) => ({
      targetType: cleanText(input.targetType, 40),
      targetId: cleanText(input.targetId, 120),
      kind: cleanText(input.kind, 20),
      workspaceId: cleanText(input.workspaceId, 64) || null,
      objectTitle: cleanText(input.objectTitle, 200) || null,
    }),
  )
  .handler(async ({ data }): Promise<ObjectAgentSessionInfo> => {
    const userId = await requireUserId()
    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }
    return ensureObjectAgentSession(userId, {
      targetType: data.targetType,
      targetId: data.targetId,
      kind: data.kind,
      workspaceId: data.workspaceId,
      objectTitle: data.objectTitle,
    })
  })

export const loadObjectCrudChatRpc = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      targetType?: string
      targetId?: string
      kind?: string
      workspaceId?: string | null
      objectTitle?: string | null
    }) => ({
      targetType: cleanText(input.targetType, 40),
      targetId: cleanText(input.targetId, 120),
      kind: cleanText(input.kind, 20) || 'crud',
      workspaceId: cleanText(input.workspaceId, 64) || null,
      objectTitle: cleanText(input.objectTitle, 200) || null,
    }),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      session: ObjectAgentSessionInfo
      messages: ObjectSessionMessage[]
    }> => {
      const userId = await requireUserId()
      if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
        throw new Error('You do not have access to that workspace')
      }
      return readObjectCrudChat(userId, {
        targetType: data.targetType,
        targetId: data.targetId,
        kind: data.kind,
        workspaceId: data.workspaceId,
        objectTitle: data.objectTitle,
      })
    },
  )

export const discardObjectAgentSessions = createServerFn({ method: 'POST' })
  .validator((input: { targetType?: string; targetId?: string }) => ({
    targetType: cleanText(input.targetType, 40),
    targetId: cleanText(input.targetId, 120),
  }))
  .handler(async ({ data }): Promise<{ deleted: number }> => {
    const userId = await requireUserId()
    return deleteObjectAgentSessions(userId, data)
  })
