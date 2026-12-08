import type { NextRequest } from 'next/server';
import type { OgKind } from '@/lib/og/resolve-card';
import { ogImageResponse } from '@/lib/og/render-card';

export const runtime = 'nodejs';
export const preferredRegion = 'lhr1';

const KINDS = new Set<OgKind>([
  'idea',
  'goal',
  'form',
  'event',
  'vault',
  'totp',
  'flow',
  'workspace',
  'coupon',
  'agent-session',
  'agent-chat',
  'profile',
]);

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ kind: string; id: string }> },
) {
  const { kind, id } = await ctx.params;
  if (!KINDS.has(kind as OgKind) || !id) {
    return new Response('Not found', { status: 404 });
  }
  const temp = req.nextUrl.searchParams.get('temp') === '1';
  return ogImageResponse(kind as OgKind, id, { temp });
}
