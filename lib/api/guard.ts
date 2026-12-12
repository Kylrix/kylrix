import { NextRequest, NextResponse } from 'next/server';
import { PatService } from '@/lib/services/pats';
import { enforceApiRateLimits, RateLimitError, type ApiRateLimits } from '@/lib/api/rate-limits';
import {
  assertShieldAllowed,
  EdgeShieldError,
  enforceApiAnonShield,
  enforceApiIpShield,
  enforcePatBurstShield,
} from '@/lib/api/edge-shield';
import { assertScope, type PatScope } from '@/lib/api/scopes';
import {
  toBearerCredential,
  parseAgentToken,
  validateAetEnvelope,
  base64ToBytes,
  zeroClearBytes,
  type ParsedAgentToken,
} from '@/lib/security/zero-knowledge';
import { attachEnclave, releaseEnclave } from '@/lib/security/aet-server';
import { getActor } from '@/lib/actions/secure-ops';
import { verifyOAuthAccessToken } from '@/lib/oauth2/verify-access-token';

export const MAX_API_BODY_BYTES = 256_000;

export type ApiActor = {
  userId: string;
  kind: 'pat' | 'oauth' | 'session';
  patId?: string;
  clientId?: string;
  category?: string;
  agentId?: string | null;
  isAgent?: boolean;
  workspaceId?: string | null;
  scopes: string[];
  rateLimits?: ApiRateLimits;
};

function applyRateLimitHeaders(headers: Headers, limits: ApiRateLimits) {
  headers.set('X-RateLimit-Tier', String(limits.tier || 'FREE'));
  headers.set('X-RateLimit-Limit-Minute', String(limits.perMinute));
  headers.set('X-RateLimit-Remaining-Minute', String(limits.remainingMinute));
  headers.set('X-RateLimit-Limit-Day', String(limits.perDay));
  headers.set('X-RateLimit-Remaining-Day', String(limits.remainingDay));
  headers.set('X-RateLimit-Reset-Minute', String(limits.resetMinuteEpoch));
  headers.set('X-RateLimit-Reset-Day', String(limits.resetDayEpoch));

  // IETF draft rate limit headers (minute window is primary for client backoff)
  headers.set('RateLimit-Policy', `${limits.perMinute};w=60, ${limits.perDay};w=86400`);
  headers.set('RateLimit-Limit', String(limits.perMinute));
  headers.set('RateLimit-Remaining', String(limits.remainingMinute));
  headers.set(
    'RateLimit-Reset',
    String(Math.max(1, limits.resetMinuteEpoch - Math.floor(Date.now() / 1000))),
  );
}

function extractBearer(req: NextRequest): string | null {
  const h = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!h) return null;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

function isSecureRequest(req: NextRequest): boolean {
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl?.protocol?.replace(':', '') || '';
  if (proto === 'https') return true;
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl?.hostname || '')
    .split(':')[0]
    .toLowerCase();
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
}

function httpError(status: number, code: string, message: string): never {
  const err = new Error(message);
  (err as any).status = status;
  (err as any).code = code;
  throw err;
}

export async function resolveApiActor(req: NextRequest): Promise<ApiActor> {
  // Coarse per-IP ceiling applies before any credential hashing.
  assertShieldAllowed(enforceApiIpShield(req));

  // Server-assisted AET unlock (opt-in): the full agent key arrives in the
  // header; the etk lives in a WeakMap for exactly one request.
  const agentHeader = req.headers.get('x-kylrix-agent-token');
  if (agentHeader) {
    const rawHeaderBearer = extractBearer(req);
    if (rawHeaderBearer && toBearerCredential(rawHeaderBearer) !== toBearerCredential(agentHeader)) {
      httpError(400, 'conflicting_credentials', 'Send either Authorization or X-Kylrix-Agent-Token, not two different keys');
    }
    if (!isSecureRequest(req)) {
      httpError(400, 'insecure_transport', 'Agent keys require https');
    }
    let parsed: ParsedAgentToken;
    try {
      parsed = parseAgentToken(agentHeader);
    } catch {
      assertShieldAllowed(enforceApiAnonShield(req));
      httpError(401, 'invalid_agent_token', 'Invalid agent key');
    }
    const verified = await PatService.verifyBearer(parsed!.bearer);
    if (!verified || verified.pat.category !== 'agent_enclave_token') {
      zeroClearBytes(parsed!.etkSecret);
      assertShieldAllowed(enforceApiAnonShield(req));
      httpError(401, 'invalid_agent_token', 'Invalid or revoked agent key');
    }
    assertShieldAllowed(enforcePatBurstShield(verified!.pat.$id));
    const { limits } = await enforceApiRateLimits({
      userId: verified!.userId,
      patId: verified!.pat.$id,
    });
    const info = await PatService.getEnclaveEnvelope(verified!.pat.$id, verified!.userId);
    const envelope = validateAetEnvelope(info.envelope);
    const actor: ApiActor = {
      userId: verified!.userId,
      kind: 'pat',
      patId: verified!.pat.$id,
      category: 'agent_enclave_token',
      agentId: (verified!.pat as any).agentId || null,
      isAgent: true,
      workspaceId: verified!.pat.workspaceId || null,
      scopes: verified!.scopes,
      rateLimits: limits,
    };
    attachEnclave(actor, {
      etkSecret: parsed!.etkSecret,
      salt: base64ToBytes(envelope.salt),
      envelope,
    });
    return actor;
  }

  const rawBearer = extractBearer(req);
  // Defensive: if a client sends a full AET in Authorization, discard the unlock
  // part before anything hashes, caches, or logs the credential.
  const bearer = rawBearer ? toBearerCredential(rawBearer) : rawBearer;
  if (!bearer) {
    assertShieldAllowed(enforceApiAnonShield(req));
    const err = new Error('Missing Authorization Bearer token');
    (err as any).status = 401;
    (err as any).code = 'unauthorized';
    throw err;
  }

  // Legacy `kyl_apk_<id>.<etk>` strings were never issued successfully and
  // collide with Agent Provisioning Key parsing. Reject them explicitly;
  // bare `kyl_aet_` bearers remain valid PAT-style credentials (unlock part
  // is discarded above, so no enclave material is touched).
  if (bearer.startsWith('kyl_apk_') && bearer.includes('.')) {
    assertShieldAllowed(enforceApiAnonShield(req));
    httpError(401, 'legacy_agent_token_format', 'This key uses an old agent format. Create a new agent key in Settings.');
  }

  if (
    bearer.startsWith('kyl_pat_') ||
    bearer.startsWith('kyl_punch_') ||
    bearer.startsWith('kyl_apat_') ||
    bearer.startsWith('kyl_apk_') ||
    bearer.startsWith('kyl_aet_') ||
    bearer.startsWith('kyl_wpat_') ||
    bearer.startsWith('pat_')
  ) {
    const verified = await PatService.verifyBearer(bearer);
    if (!verified) {
      assertShieldAllowed(enforceApiAnonShield(req));
      const err = new Error('Invalid or revoked personal access token');
      (err as any).status = 401;
      (err as any).code = 'invalid_pat';
      throw err;
    }
    assertShieldAllowed(enforcePatBurstShield(verified.pat.$id));
    const { limits } = await enforceApiRateLimits({
      userId: verified.userId,
      patId: verified.pat.$id,
    });

    const isWs = verified.pat.isWorkspace === true || String(verified.pat.isWorkspace) === 'true';
    const isAgent = (verified.pat as any).category === 'agentic_pat' || (verified.pat as any).category === 'agent_provisioning_key' || (verified.pat as any).category === 'agent_enclave_token' || !!(verified.pat as any).agentId;

    return {
      userId: verified.userId,
      kind: 'pat',
      patId: verified.pat.$id,
      category: (verified.pat as any).category || (isWs ? 'workspace_pat' : isAgent ? 'agentic_pat' : 'user_pat'),
      agentId: (verified.pat as any).agentId || null,
      isAgent,
      workspaceId: verified.pat.workspaceId || null,
      scopes: verified.scopes,
      rateLimits: limits,
    };
  }

  // OAuth2 access token (Sign in with Kylrix - Better Auth or Appwrite)
  const oauth = await verifyOAuthAccessToken(bearer).catch(() => null);
  if (oauth) {
    const oauthPatKey = `oauth_${(oauth.clientId || 'client').slice(0, 28)}`;
    assertShieldAllowed(enforcePatBurstShield(oauthPatKey));
    const { limits } = await enforceApiRateLimits({
      userId: oauth.userId,
      patId: oauthPatKey,
    });
    return {
      userId: oauth.userId,
      kind: 'oauth',
      clientId: oauth.clientId,
      scopes: oauth.scopes,
      rateLimits: limits,
    };
  }

  // Session JWT path (for future clients) — still rate-limited via synthetic pat bucket id
  const actor = await getActor(bearer).catch(() => null);
  if (!actor?.$id) {
    assertShieldAllowed(enforceApiAnonShield(req));
    const err = new Error('Invalid credentials');
    (err as any).status = 401;
    (err as any).code = 'unauthorized';
    throw err;
  }
  const sessionPatKey = `sess_${actor.$id}`.slice(0, 36);
  assertShieldAllowed(enforcePatBurstShield(sessionPatKey));
  const { limits } = await enforceApiRateLimits({
    userId: actor.$id,
    patId: sessionPatKey,
  });
  return {
    userId: actor.$id,
    kind: 'session',
    scopes: [...(await import('@/lib/api/scopes')).PAT_SCOPES],
    rateLimits: limits,
  };
}

export function requireScope(actor: ApiActor, scope: PatScope) {
  if (actor.kind === 'session') return;
  // Agentic workspace policy: allow reading and creating tags by default so agents can discover and tag resources
  if ((scope === 'tags:read' || scope === 'tags:write') && actor.isAgent) {
    return;
  }
  assertScope(actor.scopes, scope);
}

export function jsonOk(data: unknown, init?: ResponseInit, actor?: ApiActor) {
  const headers = new Headers(init?.headers);
  if (actor?.rateLimits) {
    applyRateLimitHeaders(headers, actor.rateLimits);
  }
  return NextResponse.json({ ok: true, data }, { status: 200, ...init, headers });
}

export class PaymentRequiredError extends Error {
  status = 402;
  code = 'payment_required';
  planId: string;
  priceUsd: number;
  checkoutUrl?: string;
  apiEndpoint: string;

  constructor(params?: {
    message?: string;
    planId?: string;
    priceUsd?: number;
    checkoutUrl?: string;
  }) {
    super(params?.message || 'Payment required to access this resource or feature.');
    this.planId = params?.planId || 'PRO_MONTH';
    this.priceUsd = params?.priceUsd || 10.0;
    this.checkoutUrl = params?.checkoutUrl || 'https://kylrix.space/pricing';
    this.apiEndpoint = '/api/v1/billing/checkout';
    Object.setPrototypeOf(this, PaymentRequiredError.prototype);
  }
}

export function jsonErr(err: unknown) {
  const e = err as any;
  const status = typeof e?.status === 'number' ? e.status : 500;
  const headers: Record<string, string> = {};
  if (e instanceof RateLimitError || e?.code === 'rate_limit_exceeded') {
    const retryAfter = String(e.retryAfterSec || 60);
    const tier = String(e?.tier || 'FREE');
    const limit = Number(e?.limit || 0);
    const window = e?.type === 'per_day' ? 'day' : 'minute';
    const resetAt = e?.resetAt || Math.floor((Date.now() + 60000) / 1000);
    headers['Retry-After'] = retryAfter;
    headers['RateLimit-Remaining'] = '0';
    headers['RateLimit-Reset'] = retryAfter;
    if (limit > 0) headers['X-RateLimit-Limit'] = String(limit);
    headers['X-RateLimit-Tier'] = tier;
    return NextResponse.json(
      {
        error: e?.code || 'rate_limit_exceeded',
        message: e?.message || 'Rate limit exceeded.',
        type: e?.type || 'per_minute',
        tier,
        // Machine-usable context so a 429 reads as a quota, not a bug.
        limit: limit || undefined,
        window,
        remaining: 0,
        scope: e?.scope || 'pat',
        reset_at: resetAt,
        reset_at_iso: new Date(resetAt * 1000).toISOString(),
        retry_after_sec: Number(retryAfter),
        upgrade_url: 'https://kylrix.space/pricing',
        hint:
          tier === 'FREE'
            ? 'Free includes 30 requests/min. Pro raises this to 600/min and 50,000/day.'
            : 'Back off until reset_at, or contact support for an enterprise volume.',
      },
      { status: 429, headers }
    );
  }
  if (e instanceof EdgeShieldError || e?.code === 'edge_rate_limited') {
    headers['Retry-After'] = String(e.retryAfterSec || 60);
    return NextResponse.json(
      {
        error: 'edge_rate_limited',
        message: e?.message || 'Too many requests.',
        reason: e?.reason || 'burst',
        tier: e?.tier || 'edge',
      },
      { status: 429, headers },
    );
  }
  if (
    e instanceof PaymentRequiredError ||
    status === 402 ||
    e?.code === 'payment_required' ||
    e?.code === 'x402'
  ) {
    headers['X-Payment-Required'] = 'true';
    headers['X-402-Plan'] = String(e?.planId || 'PRO_MONTH');
    headers['X-402-Price-USD'] = String(e?.priceUsd || '10.00');
    if (e?.checkoutUrl) headers['X-402-Checkout-Url'] = String(e.checkoutUrl);
    headers['X-402-Api-Endpoint'] = '/api/v1/billing/checkout';

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'payment_required',
          message: e?.message || 'Payment required to access this feature.',
          plan: e?.planId || 'PRO_MONTH',
          priceUsd: e?.priceUsd ?? 10.0,
          checkoutUrl: e?.checkoutUrl || 'https://kylrix.space/pricing',
          apiCheckoutEndpoint: '/api/v1/billing/checkout',
          hint: 'Call POST /api/v1/billing/checkout with your desired plan to generate a payment session or direct crypto address.',
        },
      },
      { status: 402, headers }
    );
  }
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: e?.code || 'internal_error',
        message: e?.message || 'Request failed',
      },
    },
    { status, headers }
  );
}

export async function withApiGuard(
  req: NextRequest,
  handler: (actor: ApiActor) => Promise<NextResponse>
) {
  try {
    // Hard method / size gates
    const cl = Number(req.headers.get('content-length') || 0);
    if (cl > MAX_API_BODY_BYTES) {
      const err = new Error('Payload too large (maximum 256 KB)');
      (err as any).status = 413;
      throw err;
    }
    const actor = await resolveApiActor(req);
    try {
      const res = await handler(actor);
      if (actor.rateLimits) {
        applyRateLimitHeaders(res.headers, actor.rateLimits);
      }
      // Header-mode responses may contain enclave-decrypted plaintext.
      if (agentHeaderAttached(actor)) {
        res.headers.set('Cache-Control', 'no-store');
        res.headers.set('Pragma', 'no-cache');
      }
      return res;
    } finally {
      releaseEnclave(actor);
    }
  } catch (err) {
    return jsonErr(err);
  }
}

function agentHeaderAttached(actor: ApiActor): boolean {
  return actor.kind === 'pat' && actor.category === 'agent_enclave_token';
}
