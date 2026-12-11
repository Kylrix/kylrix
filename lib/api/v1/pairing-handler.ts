import { NextRequest, NextResponse } from 'next/server';
import { PairingService } from '@/lib/services/pairing';
import { pairingRequestInputZod } from '@/sdk/contracts/pairing';
import { enforceAuthAttemptShield, enforcePublicShareShield } from '@/lib/api/edge-shield';

function rateLimited(retryAfterSec: number) {
  return NextResponse.json(
    {
      ok: false,
      error: { code: 'rate_limited', message: 'Too many attempts. Wait a few minutes and try again.' },
    },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } }
  );
}

export async function handlePairingUnauthenticated(req: NextRequest, parts: string[]) {
  const method = req.method.toUpperCase();
  const subsegment = parts[1];

  // Polling-safe ceiling for verify/exchange; tighter limits on user actions.
  const pollingShield = enforcePublicShareShield(req);
  if (!pollingShield.allowed) return rateLimited(pollingShield.retryAfterSec);

  // POST /api/v1/pairing/request
  if (method === 'POST' && subsegment === 'request') {
    const actionShield = enforceAuthAttemptShield(req);
    if (!actionShield.allowed) return rateLimited(actionShield.retryAfterSec);
    try {
      const rawBody = await req.json().catch(() => ({}));
      const parsed = pairingRequestInputZod.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { ok: false, error: { code: 'bad_request', message: parsed.error.issues[0]?.message || 'Invalid input' } },
          { status: 400 }
        );
      }

      const baseUrl = `${req.nextUrl.protocol}//${req.nextUrl.host}`;
      const session = await PairingService.requestPairing(parsed.data, baseUrl);
      return NextResponse.json({ ok: true, data: session });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, error: { code: 'server_error', message: err.message || 'Failed to request pairing' } },
        { status: 500 }
      );
    }
  }

  // GET /api/v1/pairing/verify?code=...
  if (method === 'GET' && subsegment === 'verify') {
    try {
      const code = req.nextUrl.searchParams.get('code') || '';
      if (!code) {
        return NextResponse.json(
          { ok: false, error: { code: 'bad_request', message: 'Pairing code is required' } },
          { status: 400 }
        );
      }
      const session = await PairingService.lookupByUserCode(code);
      if (!session) {
        return NextResponse.json({ ok: true, data: { found: false } });
      }
      // The device code is a bearer secret for token exchange; anyone who can
      // see the human code must not also receive it from this probe.
      const { deviceCode: _deviceCode, ...publicSession } = session as Record<string, any>;
      return NextResponse.json({ ok: true, data: { found: true, session: publicSession } });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, error: { code: 'server_error', message: err.message || 'Verification failed' } },
        { status: 500 }
      );
    }
  }

  // POST /api/v1/pairing/approve
  if (method === 'POST' && subsegment === 'approve') {
    const approveShield = enforceAuthAttemptShield(req);
    if (!approveShield.allowed) return rateLimited(approveShield.retryAfterSec);
    try {
      const rawBody = await req.json().catch(() => ({}));
      const code = String(rawBody.code || rawBody.userCode || '').trim();
      const action = rawBody.action === 'deny' ? 'deny' : 'approve';
      const grantedScopes = Array.isArray(rawBody.grantedScopes) ? rawBody.grantedScopes : undefined;

      if (!code) {
        return NextResponse.json(
          { ok: false, error: { code: 'bad_request', message: 'userCode is required' } },
          { status: 400 }
        );
      }

      // Resolve the approver from this request only. A client-supplied userId
      // is never trusted here, otherwise anyone holding a pairing code could
      // mint a token for an arbitrary account.
      let userId: string | undefined;
      try {
        const { auth } = await import('@/lib/auth/better-auth');
        const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
        if (session?.user?.id) {
          userId = session.user.id;
        }
      } catch {}

      if (!userId) {
        try {
          const { resolveApiActor } = await import('@/lib/api/guard');
          const apiActor = await resolveApiActor(req);
          userId = apiActor.userId;
        } catch {}
      }

      if (!userId && action === 'approve') {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'unauthorized',
              message: 'Sign in on this browser to authorize this client, then approve again.',
            },
          },
          { status: 401 }
        );
      }

      const result = await PairingService.decidePairing({
        userCode: code,
        userId: userId || 'anonymous',
        action,
        grantedScopes,
      });

      return NextResponse.json({ ok: true, data: result });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, error: { code: 'server_error', message: err.message || 'Approval failed' } },
        { status: 500 }
      );
    }
  }

  // POST /api/v1/pairing/exchange
  if (method === 'POST' && subsegment === 'exchange') {
    try {
      const rawBody = await req.json().catch(() => ({}));
      const deviceCode = String(rawBody.device_code || rawBody.deviceCode || '').trim();
      if (!deviceCode) {
        return NextResponse.json(
          { ok: false, error: { code: 'bad_request', message: 'device_code is required' } },
          { status: 400 }
        );
      }

      const result = await PairingService.exchangeDeviceCode(deviceCode);
      if (result.status === 'authorization_pending') {
        return NextResponse.json({ ok: false, error: { code: 'authorization_pending', message: 'Authorization pending user approval' } }, { status: 428 });
      }
      if (result.status === 'expired') {
        return NextResponse.json({ ok: false, error: { code: 'expired_token', message: 'Pairing code has expired' } }, { status: 400 });
      }
      if (result.status === 'access_denied') {
        return NextResponse.json({ ok: false, error: { code: 'access_denied', message: result.error || 'Access denied' } }, { status: 403 });
      }

      return NextResponse.json({
        ok: true,
        data: {
          access_token: result.token,
          token_type: 'Bearer',
          user_id: result.userId,
          scopes: result.scopes,
        },
      });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, error: { code: 'server_error', message: err.message || 'Exchange failed' } },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ ok: false, error: { code: 'not_found', message: 'Not found' } }, { status: 404 });
}
