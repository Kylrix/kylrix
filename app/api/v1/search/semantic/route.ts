import { NextRequest, NextResponse } from 'next/server';
import { searchSemantic, upsertVectors, generateEmbedding } from '@/lib/cloudflare/vectorize';
import { resolveApiActor, requireScope } from '@/lib/api/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const preferredRegion = 'lhr1';

// Vector ids are namespaced per user so a shared index can never mix tenants.
function scopedVectorId(userId: string, id: string): string {
  return `${userId}:${id}`;
}

export async function GET(req: NextRequest) {
  try {
    const actor = await resolveApiActor(req);
    requireScope(actor, 'notes:read');

    const q = req.nextUrl.searchParams.get('q') || '';
    const topK = parseInt(req.nextUrl.searchParams.get('topK') || '5', 10);

    if (!q.trim()) {
      return NextResponse.json({ ok: false, error: 'Query parameter "q" is required' }, { status: 400 });
    }

    const matches = await searchSemantic(q, topK, { userId: { $eq: actor.userId } });
    return NextResponse.json({
      ok: true,
      query: q,
      matches: matches.filter((m) => m.id.startsWith(`${actor.userId}:`)),
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || 'Semantic search failed' },
      { status: err?.status || 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveApiActor(req);
    requireScope(actor, 'notes:write');

    const body = await req.json().catch(() => ({}));
    const { id, text, metadata } = body;

    if (!id || !text) {
      return NextResponse.json({ ok: false, error: 'Both "id" and "text" are required' }, { status: 400 });
    }

    const vector = await generateEmbedding(text);
    const result = await upsertVectors([
      {
        id: scopedVectorId(actor.userId, String(id)),
        values: vector,
        metadata: { ...(metadata || {}), userId: actor.userId },
      },
    ]);

    return NextResponse.json({ ok: true, indexed: result.count, id });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || 'Vector indexing failed' },
      { status: err?.status || 500 },
    );
  }
}
