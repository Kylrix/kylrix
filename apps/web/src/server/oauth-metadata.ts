import { KYLRIX_OAUTH_SCOPES, authBaseURL } from './auth'
import { publicOrigin } from './public-origin'

export const metadataCorsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, accept',
} as const

const metadataCacheHeaders = {
  'content-type': 'application/json',
  'cache-control': 'public, max-age=300',
} as const

export function protectedResourceMetadata(request: Request, resourcePath: string) {
  return {
    resource: `${publicOrigin(request)}${resourcePath}`,
    authorization_servers: [authBaseURL],
    scopes_supported: [...KYLRIX_OAUTH_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Kylrix MCP',
    resource_documentation: `${authBaseURL}/docs/mcp`,
  }
}

export function protectedResourceResponse(request: Request, resourcePath: string): Response {
  return new Response(JSON.stringify(protectedResourceMetadata(request, resourcePath)), {
    headers: { ...metadataCorsHeaders, ...metadataCacheHeaders },
  })
}

export function protectedResourceHead(request: Request, resourcePath: string): Response {
  const response = protectedResourceResponse(request, resourcePath)
  return new Response(null, { status: response.status, headers: response.headers })
}

export function metadataOptions(): Response {
  return new Response(null, { status: 204, headers: metadataCorsHeaders })
}

function withMetadataCors(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(metadataCorsHeaders)) {
    headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export async function wellKnownMetadataGet(
  request: Request,
  handler: (request: Request) => Response | Promise<Response>,
): Promise<Response> {
  return withMetadataCors(await handler(request))
}

export async function wellKnownMetadataHead(
  request: Request,
  handler: (request: Request) => Response | Promise<Response>,
): Promise<Response> {
  const getRequest = new Request(request.url, { method: 'GET', headers: request.headers })
  const response = await handler(getRequest)
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(metadataCorsHeaders)) {
    headers.set(key, value)
  }
  return new Response(null, { status: response.status, headers })
}
