import { configuredPublicOrigin } from '../lib/deployment-mode'

export const MCP_ENDPOINT_PATHS = ['/mcp', '/api/v1/mcp', '/api/mcp'] as const

function isLoopbackOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase().replace(/^\[|\]$/g, '')
    return (
      host === 'localhost' ||
      host === '::1' ||
      /^127(?:\.\d{1,3}){3}$/.test(host)
    )
  } catch {
    return false
  }
}

function isProductionRuntime(): boolean {
  try {
    return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
      ?.NODE_ENV === 'production'
  } catch {
    return false
  }
}

/**
 * Discovery metadata is cacheable and consumed by agents/automated clients, so
 * the origin must never be derived from request headers (Host or
 * X-Forwarded-*), which a caller or misconfigured proxy can control. Loopback
 * dev servers may keep their own origin so local tooling still works.
 */
export function publicOrigin(request: Request): string {
  const requestOrigin = new URL(request.url).origin
  if (!isProductionRuntime() && isLoopbackOrigin(requestOrigin)) return requestOrigin
  const configured = configuredPublicOrigin().replace(/\/+$/, '')
  try {
    return new URL(configured).origin
  } catch {
    return requestOrigin
  }
}

export function canonicalMcpPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (clean === '/mcp' || clean === '/api/v1/mcp' || clean === '/api/mcp') return clean
  if (clean.startsWith('/api/v1/mcp/')) return '/api/v1/mcp'
  if (clean.startsWith('/api/mcp/')) return '/api/mcp'
  return '/api/v1/mcp'
}

export function mcpResourceMetadataUrl(request: Request): string {
  const pathname = new URL(request.url).pathname
  return `${publicOrigin(request)}/.well-known/oauth-protected-resource${canonicalMcpPath(pathname)}`
}
