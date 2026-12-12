import { NextRequest } from 'next/server';
import { withApiGuard } from '@/lib/api/guard';
import { dispatchV1 } from '@/lib/api/v1/dispatch';
import { runWithSurfaceContext } from '@/lib/runtime/surface-context';
import { enforcePublicShareShield } from '@/lib/api/edge-shield';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const preferredRegion = 'lhr1';

function publicShareRateLimited(retryAfterSec: number) {
  return Response.json(
    {
      ok: false,
      error: {
        code: 'rate_limited',
        message: 'Too many requests. Wait a few minutes and try again.',
        retry_after_sec: retryAfterSec,
      },
    },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } }
  );
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const { path: rawPath = [] } = await ctx.params;
  // Ideas is the product name; /notes remains the canonical backing route.
  const path = rawPath[0] === 'ideas'
    ? ['notes', ...rawPath.slice(1)]
    : rawPath[0] === 'public' && rawPath[1] === 'ideas'
      ? ['public', 'notes', ...rawPath.slice(2)]
      : rawPath;
  
  // CLI / REST Unauthenticated Auth (Sign up & Sign in with email/password -> PAT)
  // POST /api/v1/auth/signup, POST /api/v1/auth/signin, GET /api/v1/auth/status
  if (path[0] === 'auth' && (path[1] === 'signup' || path[1] === 'register' || path[1] === 'signin' || path[1] === 'login' || path[1] === 'status' || !path[1])) {
    const { handleAuthUnauthenticated } = await import('@/lib/api/v1/auth-handler');
    return handleAuthUnauthenticated(req, path);
  }

  // RFC 8628 Device Authorization / Punch Grant:
  // /api/v1/pairing/* (request, exchange, verify, approve) handles initiation, polling, and web approval
  if (path[0] === 'pairing') {
    const { handlePairingUnauthenticated } = await import('@/lib/api/v1/pairing-handler');
    return handlePairingUnauthenticated(req, path);
  }

  // Public / Shared Vault Secrets (Unauthenticated Zero-Auth Bootstrap)
  // GET /api/v1/vault/public/:id or GET /api/v1/public/vault/:id
  if (
    (path[0] === 'vault' && path[1] === 'public' && path[2]) ||
    (path[0] === 'public' && path[1] === 'vault' && path[2])
  ) {
    const shareShield = enforcePublicShareShield(req);
    if (!shareShield.allowed) return publicShareRateLimited(shareShield.retryAfterSec);
    const secretId = path[2];
    const shareKey =
      req.headers.get('x-share-key') ||
      req.headers.get('X-Share-Key') ||
      req.nextUrl.searchParams.get('shareKey') ||
      req.nextUrl.searchParams.get('key') ||
      (path[3] ? path[3] : null);
    const format = req.nextUrl.searchParams.get('format');
    const pure = req.nextUrl.searchParams.get('pure') === 'true';

    try {
      const { ApiResources } = await import('@/lib/api/resources');
      const result = await ApiResources.getPublicVaultItem(secretId, {
        shareKey,
        format,
        pure,
      });
      if (format === 'env' && req.headers.get('accept') === 'text/plain') {
        return new Response((result as any).envText || '', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
      const { jsonOk } = await import('@/lib/api/guard');
      return jsonOk(result);
    } catch (err: any) {
      const status = err?.status || (err?.message?.includes('not found') ? 404 : 400);
      return Response.json({ error: err?.message || 'Failed to resolve public secret' }, { status });
    }
  }

  // Public / Shared Notes (Unauthenticated Zero-Auth)
  // GET /api/v1/notes/public/:id or GET /api/v1/public/notes/:id
  if (
    (path[0] === 'notes' && path[1] === 'public' && path[2]) ||
    (path[0] === 'public' && path[1] === 'notes' && path[2])
  ) {
    const shareShield = enforcePublicShareShield(req);
    if (!shareShield.allowed) return publicShareRateLimited(shareShield.retryAfterSec);
    const noteId = path[2];
    try {
      const { ApiResources } = await import('@/lib/api/resources');
      const result = await ApiResources.getPublicNote(noteId);
      const { jsonOk } = await import('@/lib/api/guard');
      return jsonOk(result);
    } catch (err: any) {
      const status = err?.status || (err?.message?.includes('not found') ? 404 : 400);
      return Response.json({ error: err?.message || 'Failed to resolve public idea' }, { status });
    }
  }

  // Public feedback / bug reports (API, CLI, MCP webhook surfaces). Reports go
  // to the same feedback form linked from Settings → General. Anonymous is
  // allowed; a valid bearer only adds attribution.
  if (path[0] === 'feedback' && !path[1] && req.method === 'POST') {
    const shareShield = enforcePublicShareShield(req);
    if (!shareShield.allowed) return publicShareRateLimited(shareShield.retryAfterSec);

    let actorId: string | null = null;
    if (req.headers.get('authorization')) {
      const { resolveApiActor } = await import('@/lib/api/guard');
      const actor = await resolveApiActor(req).catch(() => null);
      actorId = actor?.userId || null;
    }

    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { ok: false, error: { code: 'invalid_body', message: 'Expected a JSON body' } },
        { status: 400 },
      );
    }

    try {
      const { submitFeedback } = await import('@/lib/services/feedback');
      const result = await submitFeedback({
        title: body?.title,
        details: body?.details,
        message: body?.message,
        category: body?.category,
        modules: body?.modules ?? body?.module,
        metadata: body?.metadata && typeof body.metadata === 'object' ? body.metadata : null,
        submitterId: actorId,
        source: String(body?.source || 'api').slice(0, 48),
      });
      const { jsonOk } = await import('@/lib/api/guard');
      return jsonOk(result);
    } catch (err: any) {
      return Response.json(
        { ok: false, error: { code: 'feedback_failed', message: err?.message || 'Failed to submit feedback' } },
        { status: 400 },
      );
    }
  }

  return withApiGuard(req, (actor) =>
    runWithSurfaceContext({ surface: 'api', userId: actor?.userId || null }, () => dispatchV1(req, path, actor))
  );
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
