import { systemTables } from '@/lib/data/system-tables';
import { NextRequest, NextResponse } from 'next/server';
import { PatService } from '@/lib/services/pats';
import { PAT_SCOPES } from '@/lib/api/scopes';
import { isEmailPasswordSignupEnabled } from '@/lib/config/auth-methods';
import { ACCOUNT_PASSWORD_MIN_LENGTH } from '@/lib/security/password-policy';
import {
  enforceAuthAttemptShield,
  enforceAuthSignupShield,
  enforceAccountAuthShield,
  resetAccountAuthShield,
} from '@/lib/api/edge-shield';

function rateLimited(retryAfterSec: number): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: 'rate_limited',
        message: 'Too many attempts. Wait a few minutes and try again.',
        retry_after_sec: retryAfterSec,
      },
    },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } }
  );
}

export async function handleAuthUnauthenticated(req: NextRequest, parts: string[]) {
  const method = req.method.toUpperCase();
  const subsegment = (parts[1] || '').toLowerCase();

  // POST /api/v1/auth/signup
  if (method === 'POST' && (subsegment === 'signup' || subsegment === 'register')) {
    const signupShield = enforceAuthSignupShield(req);
    if (!signupShield.allowed) return rateLimited(signupShield.retryAfterSec);
    try {
      if (!isEmailPasswordSignupEnabled()) {
        return NextResponse.json(
          { ok: false, error: { code: 'signup_disabled', message: 'Email/password signup is not enabled on this instance.' } },
          { status: 403 }
        );
      }

      const body = await req.json().catch(() => ({}));
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const name = String(body.name || '').trim() || email.split('@')[0];

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { ok: false, error: { code: 'invalid_email', message: 'Valid email address is required.' } },
          { status: 400 }
        );
      }

      if (!password || password.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'invalid_password',
              message: `Password must be at least ${ACCOUNT_PASSWORD_MIN_LENGTH} characters long.`,
            },
          },
          { status: 400 }
        );
      }

      const { db } = await import('@/lib/db');
      const { user: userTable } = await import('@/lib/db/schema');
      const { eq } = await import('drizzle-orm');

      const existingUsers = await db.select().from(userTable).where(eq(userTable.email, email)).limit(1);

      if (existingUsers.length > 0) {
        return NextResponse.json(
          { ok: false, error: { code: 'account_exists', message: 'An account with this email already exists. Please sign in.' } },
          { status: 409 }
        );
      }

      const { auth } = await import('@/lib/auth/better-auth');
      const created = await auth.api.signUpEmail({
        body: { email, password, name },
      });

      const userId = created?.user?.id;
      if (!userId) {
        throw new Error('Account creation did not return a user');
      }
      const now = new Date();

      // Initialize default user profile in profiles table
      try {
        const tables = systemTables();
        await tables.createRow({
          databaseId: 'chat',
          tableId: 'profiles',
          rowId: userId,
          data: {
            userId,
            username: name.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || `user_${userId.slice(0, 8)}`,
            displayName: name,
            tier: 'FREE',
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
        });
      } catch (profErr) {
        console.warn('[Auth Handler] Profile creation warning:', profErr);
      }

      // Mint a standard CLI PAT token with full scopes
      const patResult = await PatService.create({
        userId,
        name: `CLI Key (${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`,
        scopes: [...PAT_SCOPES],
      });

      return NextResponse.json(
        {
          ok: true,
          data: {
            user: {
              id: userId,
              email,
              name,
            },
            token: patResult.token,
            pat: patResult.pat,
            hint: 'Use Authorization: Bearer <token> or x-pat-token: <token> for subsequent API/MCP calls.',
          },
        },
        { status: 201 }
      );
    } catch (err: any) {
      console.error('[Auth Handler] Signup error:', err);
      return NextResponse.json(
        { ok: false, error: { code: 'signup_failed', message: err.message || 'Failed to create account.' } },
        { status: 500 }
      );
    }
  }

  // POST /api/v1/auth/signin or /api/v1/auth/login
  if (method === 'POST' && (subsegment === 'signin' || subsegment === 'login')) {
    const ipShield = enforceAuthAttemptShield(req);
    if (!ipShield.allowed) return rateLimited(ipShield.retryAfterSec);
    try {
      const body = await req.json().catch(() => ({}));
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!email || !password) {
        return NextResponse.json(
          { ok: false, error: { code: 'missing_credentials', message: 'Email and password are required.' } },
          { status: 400 }
        );
      }

      const accountShield = enforceAccountAuthShield(email);
      if (!accountShield.allowed) return rateLimited(accountShield.retryAfterSec);

      const { auth } = await import('@/lib/auth/better-auth');
      let signedIn: Awaited<ReturnType<typeof auth.api.signInEmail>> | null = null;
      try {
        signedIn = await auth.api.signInEmail({
          body: { email, password },
        });
      } catch {
        signedIn = null;
      }

      const userId = signedIn?.user?.id;
      if (!userId) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'invalid_credentials',
              message: 'Invalid email or password.',
            },
          },
          { status: 401 }
        );
      }

      resetAccountAuthShield(email);

      const user = {
        $id: userId,
        id: userId,
        email: signedIn?.user?.email || email,
        name: signedIn?.user?.name || email,
      };

      // Mint/create a fresh PAT for the CLI/Agent session only after the
      // credential has been verified by Better Auth.
      const patResult = await PatService.create({
        userId: user.id,
        name: `CLI Session (${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`,
        scopes: [...PAT_SCOPES],
      });

      return NextResponse.json(
        {
          ok: true,
          data: {
            user: {
              id: user.id,
              email: user.email,
              name: user.name,
            },
            token: patResult.token,
            pat: patResult.pat,
            hint: 'Use Authorization: Bearer <token> for subsequent API/MCP calls.',
          },
        },
        { status: 200 }
      );
    } catch (err: any) {
      console.error('[Auth Handler] Signin error:', err);
      return NextResponse.json(
        { ok: false, error: { code: 'signin_failed', message: err.message || 'Failed to sign in.' } },
        { status: 500 }
      );
    }
  }

  // GET /api/v1/auth/status
  if (method === 'GET' && (subsegment === 'status' || !subsegment)) {
    const email = req.nextUrl.searchParams.get('email');
    if (!email) {
      return NextResponse.json({
        ok: true,
        data: {
          signupEnabled: isEmailPasswordSignupEnabled(),
          authMethods: ['pat', 'oauth2', 'email_password'],
        },
      });
    }

    // Account-existence probes are an enumeration oracle; throttle them per IP.
    const statusShield = enforceAuthAttemptShield(req);
    if (!statusShield.allowed) return rateLimited(statusShield.retryAfterSec);

    try {
      const { db } = await import('@/lib/db');
      const { user: userTable } = await import('@/lib/db/schema');
      const { eq } = await import('drizzle-orm');

      const existingUsers = await db.select().from(userTable).where(eq(userTable.email, email.trim().toLowerCase())).limit(1);
      return NextResponse.json({
        ok: true,
        data: {
          exists: existingUsers.length > 0,
          signupEnabled: isEmailPasswordSignupEnabled(),
        },
      });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, error: { code: 'query_failed', message: err.message || 'Failed to check email.' } },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { ok: false, error: { code: 'not_found', message: 'Auth endpoint not found' } },
    { status: 404 }
  );
}
