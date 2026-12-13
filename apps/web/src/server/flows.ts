import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { desc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { workflows } from './db/schema'

export type Flow = {
  id: string
  workflowId: string
  name: string
  description: string
  kind: string
  isPublic: boolean
  reviewStatus: string | null
  stepCount: number
  triggerCount: number
  installCount: number
  version: number
  updatedAt: string | null
}

const LIST_LIMIT = 200

function listLength(raw: string | null): number {
  if (!raw) return 0
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.length : 0
  } catch {
    return 0
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listFlows = createServerFn({ method: 'GET' }).handler(async (): Promise<Flow[]> => {
  const userId = await currentUserId()
  if (!userId) return []

  const rows = await db
    .select({
      id: workflows.id,
      workflowId: workflows.workflowId,
      name: workflows.name,
      description: workflows.description,
      kind: workflows.flowKind,
      isPublic: workflows.isPublic,
      reviewStatus: workflows.reviewStatus,
      steps: workflows.steps,
      triggers: workflows.triggers,
      installCount: workflows.installCount,
      version: workflows.version,
      updatedAt: workflows.updatedAt,
    })
    .from(workflows)
    .where(eq(workflows.ownerId, userId))
    .orderBy(desc(workflows.updatedAt))
    .limit(LIST_LIMIT)

  return rows.map((row) => ({
    id: row.id,
    workflowId: row.workflowId,
    name: row.name,
    description: row.description ?? '',
    kind: row.kind ?? 'automation',
    isPublic: Boolean(row.isPublic),
    reviewStatus: row.reviewStatus,
    stepCount: listLength(row.steps),
    triggerCount: listLength(row.triggers),
    installCount: row.installCount ?? 0,
    version: row.version ?? 1,
    updatedAt: row.updatedAt,
  }))
})
