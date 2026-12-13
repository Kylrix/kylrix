import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { totpSecrets, vaultItems } from './db/schema'

export type VaultItem = {
  id: string
  type: string
  itemType: string
  createdAt: string
  updatedAt: string
  workspaceId: string | null
}

export type TotpItem = {
  id: string
  createdAt: string
}

const LIST_LIMIT = 500

function readItemType(metadata: string | null, fallback: string): string {
  if (!metadata) return fallback
  try {
    const parsed = JSON.parse(metadata) as { itemType?: unknown; type?: unknown }
    if (typeof parsed.itemType === 'string' && parsed.itemType) return parsed.itemType
    if (typeof parsed.type === 'string' && parsed.type) return parsed.type
    return fallback
  } catch {
    return fallback
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listVaultItems = createServerFn({ method: 'GET' }).handler(
  async (): Promise<VaultItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select({
        id: vaultItems.id,
        type: vaultItems.type,
        metadata: vaultItems.metadata,
        workspaceId: vaultItems.workspaceId,
        createdAt: vaultItems.createdAt,
        updatedAt: vaultItems.updatedAt,
      })
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, false)))
      .orderBy(desc(vaultItems.updatedAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      itemType: readItemType(row.metadata, row.type),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      workspaceId: row.workspaceId,
    }))
  },
)

export const listTotpSecrets = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TotpItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select({ id: totpSecrets.id, createdAt: totpSecrets.createdAt })
      .from(totpSecrets)
      .where(eq(totpSecrets.userId, userId))
      .orderBy(desc(totpSecrets.createdAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => ({ id: row.id, createdAt: row.createdAt }))
  },
)
