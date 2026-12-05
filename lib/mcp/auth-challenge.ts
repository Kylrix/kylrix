import type { NextRequest } from 'next/server';

export function mcpPublicOrigin(req: NextRequest): string {
  const proto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    req.nextUrl.protocol.replace(':', '');
  const host =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host') ||
    req.nextUrl.host;
  return host ? `${proto}://${host}` : req.nextUrl.origin;
}

export function mcpResourceMetadataUrl(req: NextRequest): string {
  return `${mcpPublicOrigin(req)}/.well-known/oauth-protected-resource/api/v1/mcp`;
}

/**
 * RFC 9728 / MCP authorization challenge. Clients such as Claude Code and
 * Cursor use this header to discover the authorization server and start the
 * OAuth flow instead of treating the server as permanently unauthorized.
 */
export function mcpAuthChallenge(req: NextRequest): string {
  return `Bearer resource_metadata="${mcpResourceMetadataUrl(req)}"`;
}

export function withMcpAuthChallenge(
  req: NextRequest,
  status: number,
  headers: Record<string, string> = {},
): Record<string, string> {
  if (status !== 401) return headers;
  return {
    ...headers,
    'WWW-Authenticate': mcpAuthChallenge(req),
    'Access-Control-Expose-Headers': 'WWW-Authenticate',
  };
}
