import { NextRequest, NextResponse } from 'next/server';
import { getAuthBaseUrl } from '@/lib/auth/base-url';
import { KYLRIX_OAUTH_SCOPES } from '@/lib/auth/oauth-scopes';
import { getProductName } from '@/lib/config/product';

export const dynamic = 'force-dynamic';

function publicOrigin(req: NextRequest): string {
  const proto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    req.nextUrl.protocol.replace(':', '');
  const host =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host') ||
    req.nextUrl.host;
  return host ? `${proto}://${host}` : req.nextUrl.origin;
}

function metadataResponse(req: NextRequest, resourcePath: string) {
  const resource = `${publicOrigin(req)}${resourcePath}`;
  return NextResponse.json(
    {
      resource,
      authorization_servers: [getAuthBaseUrl()],
      scopes_supported: [...KYLRIX_OAUTH_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: `${getProductName()} MCP`,
      resource_documentation: `${getAuthBaseUrl()}/docs/mcp`,
    },
    {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}

export async function GET(req: NextRequest) {
  return metadataResponse(req, '/api/v1/mcp');
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    },
  });
}
