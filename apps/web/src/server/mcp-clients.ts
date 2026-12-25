import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { listMcpClientsForUser, revokeMcpClientForUser } from './mcp-clients.server'

export type McpClientKind = 'oauth' | 'token'

export type McpClient = {
  id: string
  kind: McpClientKind
  name: string
  detail: string | null
  category: string | null
  lastClient: string | null
  scopes: string[]
  connectedAt: string | null
  lastActiveAt: string | null
}

export const listMcpClients = createServerFn({ method: 'GET' }).handler(
  async (): Promise<McpClient[]> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return []
    try {
      return await listMcpClientsForUser(userId)
    } catch (error) {
      console.error('[mcp-clients] Failed to load MCP clients', error)
      return []
    }
  },
)

export const revokeMcpClient = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const record =
      input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    return {
      kind: record.kind === 'token' ? ('token' as const) : ('oauth' as const),
      id: String(record.id ?? '').trim(),
    }
  })
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return { ok: false, error: 'Sign in first.' }
    return revokeMcpClientForUser(userId, data.kind, data.id)
  })
