import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { isGoArchEnabled } from './server/go-arch'

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
})

const auditFunctionMiddleware = createMiddleware({ type: 'function' }).server(
  async (options) => {
    const startedAt = Date.now()
    let status = 'success'
    let errorMessage: string | null = null
    try {
      return await options.next()
    } catch (error) {
      status = 'error'
      errorMessage = error instanceof Error ? error.message : 'Server function failed'
      throw error
    } finally {
      try {
        const [{ getRequestHeaders }, audit] = await Promise.all([
          import('@tanstack/react-start/server'),
          import('./server/audit'),
        ])
        const data = (options as unknown as { data?: unknown }).data
        const meta = options.serverFnMeta as
          | { name?: string | null; filename?: string | null; id?: string | null }
          | undefined
        const { action, resourceType } = audit.serverFnActionAndResource(meta, options.method)
        const readOnly = options.method === 'GET' || audit.isReadOnlyAuditAction(action)
        if (!(status === 'success' && readOnly)) {
          const request = (options as unknown as { request?: Request }).request
          const headers = request?.headers ?? getRequestHeaders()
          let session:
            | {
                user?: { id?: string | null; email?: string | null } | null
                session?: { id?: string | null } | null
              }
            | null = null
          try {
            const { auth } = await import('./server/auth')
            session = await auth.api.getSession({ headers })
          } catch {
            session = null
          }
          const resourceId = audit.extractResourceId(data)
          const workspaceId =
            audit.extractWorkspaceId(data) ??
            (resourceType === 'workspaces' ? resourceId : null)
          const requestMeta = audit.auditRequestMetaFromRequest(request)
          const userId = session?.user?.id ?? null
          await audit.recordAuditEvent({
            accountUserId: userId,
            actorUserId: userId,
            actorEmail: session?.user?.email ?? null,
            actorType: userId ? 'user' : 'anonymous',
            actorId: session?.session?.id ?? null,
            onBehalfOfUserId: userId,
            workspaceId,
            action,
            resourceType,
            resourceId,
            status,
            source: 'web',
            method: options.method,
            path: requestMeta.path,
            ip: requestMeta.ip,
            userAgent: requestMeta.userAgent,
            metadata: {
              serverFn: meta?.name ?? null,
              serverFnId: meta?.id ?? null,
              durationMs: Date.now() - startedAt,
              ...(errorMessage ? { error: errorMessage.slice(0, 240) } : {}),
            },
          })
        }
      } catch {
        // Never let auditing interfere with server function results.
      }
    }
  },
)

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
  functionMiddleware: isGoArchEnabled() ? [] : [auditFunctionMiddleware],
}))
