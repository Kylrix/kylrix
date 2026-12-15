export const MCP_ENDPOINT_PATHS = ['/mcp', '/api/v1/mcp', '/api/mcp'] as const

export function publicOrigin(request: Request): string {
  const url = new URL(request.url)
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const proto = forwardedProto || url.protocol.replace(':', '')
  const host = forwardedHost || request.headers.get('host') || url.host
  return host ? `${proto}://${host}` : url.origin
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
