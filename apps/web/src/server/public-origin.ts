export const MCP_ENDPOINT_PATHS = ['/mcp', '/api/v1/mcp', '/api/mcp'] as const

function sanitizeHost(raw: string | null | undefined): string {
  if (!raw) return ''
  const host = raw.trim().toLowerCase()
  if (!host || host.length > 253) return ''
  if (/[\s/@\\?#]/.test(host)) return ''
  return host
}

function sanitizeProto(raw: string | null | undefined): 'http' | 'https' | null {
  const proto = raw?.split(',')[0]?.trim().toLowerCase()
  return proto === 'http' || proto === 'https' ? proto : null
}

export function publicOrigin(request: Request): string {
  const url = new URL(request.url)
  const proto = sanitizeProto(request.headers.get('x-forwarded-proto')) ?? url.protocol.replace(':', '')
  const forwardedHost = sanitizeHost(request.headers.get('x-forwarded-host')?.split(',')[0])
  const host = sanitizeHost(forwardedHost || request.headers.get('host') || url.host)
  if (!host) return url.origin
  try {
    return new URL(`${proto}://${host}`).origin
  } catch {
    return url.origin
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
