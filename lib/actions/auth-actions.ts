'use server';

import { generateAuthenticationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { ulid } from '@/lib/utils/ulid';
import { getProductName } from '@/lib/config/product';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, desc } from 'drizzle-orm';
import { resolvePasskeyRpId } from '@/lib/passkey-webauthn-options';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isSelfHostedDeployment } from '@/lib/deployment/surface';
import {
  isEmailPasswordSignupEnabled,
  isEmailPasswordSigninEnabled,
  getAuthMethodPolicy,
} from '@/lib/config/auth-methods';
import { auth } from '@/lib/auth/better-auth';
import { deriveMekFromMasterPassword } from '@/lib/api/vault-crypto';
import { createReadCache } from '@/lib/server/read-cache';
import { headers } from 'next/headers';

const logReadCache = createReadCache(60_000);

// Unauthenticated login helper: throttle per IP so it cannot be used to
// enumerate registered emails at speed. Best-effort per instance.
const authStatusBuckets = new Map<string, { count: number; resetAt: number }>();
const AUTH_STATUS_WINDOW_MS = 60_000;
const AUTH_STATUS_MAX_PER_WINDOW = 60;

async function isAuthStatusRateLimited(): Promise<boolean> {
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get('x-forwarded-for');
    const ip = (forwarded ? forwarded.split(',')[0].trim() : hdrs.get('x-real-ip')) || 'unknown';
    if (ip === 'unknown') return false;
    const now = Date.now();
    if (authStatusBuckets.size > 5000) authStatusBuckets.clear();
    const bucket = authStatusBuckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      authStatusBuckets.set(ip, { count: 1, resetAt: now + AUTH_STATUS_WINDOW_MS });
      return false;
    }
    bucket.count += 1;
    return bucket.count > AUTH_STATUS_MAX_PER_WINDOW;
  } catch {
    return false;
  }
}

function getAppwriteSecret(): string {
  const configured = process.env.APPWRITE_API || process.env.BETTER_AUTH_SECRET;
  if (configured) return configured;
  // A public fallback would let anyone forge passkey challenge tokens.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('A challenge signing secret must be configured in production');
  }
  return 'secret-key-fallback-dev-only';
}

async function resolveOrigin(overrideHostname?: string, overrideHostHeader?: string): Promise<{ rpID: string; origin: string }> {
  let hostname = overrideHostname;
  let host = overrideHostHeader;

  if (!hostname || !host) {
    try {
      const { headers } = await import('next/headers');
      const headerStore = await headers();
      const headerHost = headerStore.get('host');
      if (headerHost) {
        host = headerHost;
        hostname = headerHost.split(':')[0];
      }
    } catch {}
  }

  hostname = hostname || 'localhost';
  host = host || 'localhost';

  const rpID = resolvePasskeyRpId(hostname);
  const protocol = hostname === 'localhost' || hostname.startsWith('127.') ? 'http' : 'https';

  return { rpID, origin: `${protocol}://${host}` };
}

function verifyChallengeToken(challengeToken: string): { valid: boolean; challenge?: string; expiresAt?: number; expired?: boolean } {
  const parts = challengeToken.split('.');
  if (parts.length !== 2) return { valid: false };

  const [payloadB64, sig] = parts;
  let secret: string;
  try {
    secret = getAppwriteSecret();
  } catch {
    return { valid: false };
  }

  const expectedSig = createHmac('sha256', secret).update(payloadB64).digest('base64url');

  // Security: Pre-hash user input and computed digest with SHA-256 to guarantee constant 32-byte buffers.
  // This prevents timing leaks from unequal length checks and protects timingSafeEqual from length-mismatch errors.
  const sigHash = createHash('sha256').update(sig).digest();
  const expectedHash = createHash('sha256').update(expectedSig).digest();

  if (!timingSafeEqual(sigHash, expectedHash)) {
    return { valid: false };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (Date.now() > payload.e) {
      return { valid: false, expired: true };
    }
    return { valid: true, challenge: payload.c, expiresAt: Number(payload.e) || undefined };
  } catch {
    return { valid: false };
  }
}

type ParsedPasskeyMeta = {
  credentialId: string | null;
  publicKey: string | null;
  counter: number;
  transports: string[];
  authPasskey: boolean;
  rpId: string | null;
  prf: boolean;
  name: string | null;
};

/**
 * Keychain passkeys have been written in several shapes over time: flat
 * metadata, nested `params` JSON strings, and the older `account` fallback.
 * Normalize all of them so login verification and backfill agree.
 */
function parsePasskeyMeta(row: { account?: string | null; metadata?: any; nonce?: string | null }): ParsedPasskeyMeta {
  let meta: any = {};
  try {
    meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {});
  } catch {}

  let params: any = {};
  const rawParams = meta.params ?? row.nonce ?? null;
  try {
    params = typeof rawParams === 'string' ? JSON.parse(rawParams) : (rawParams || {});
  } catch {}

  const accountFallback = row.account && row.account !== 'passkey' && row.account !== 'masterpass'
    ? row.account
    : null;
  const transports = Array.isArray(meta.transports)
    ? meta.transports
    : Array.isArray(params.transports)
      ? params.transports
      : typeof meta.transports === 'string'
        ? meta.transports.split(',').filter(Boolean)
        : [];

  return {
    credentialId: meta.credentialId || params.credentialId || accountFallback || null,
    publicKey: meta.publicKey || params.publicKey || null,
    counter: Number(meta.counter ?? params.counter ?? 0) || 0,
    transports,
    authPasskey: meta.authPasskey !== undefined
      ? meta.authPasskey !== false
      : params.authPasskey !== undefined
        ? params.authPasskey !== false
        : true,
    rpId: meta.rpId || params.rpId || null,
    prf: Boolean(meta.prf ?? params.prf),
    name: meta.name || params.name || null,
  };
}

async function mirrorPasskeyIntoBetterAuth(entry: {
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  name?: string | null;
  deviceType?: string | null;
  backedUp?: boolean;
  transports?: string[];
  aaguid?: string | null;
}) {
  const existing = await db
    .select({ id: schema.passkey.id })
    .from(schema.passkey)
    .where(eq(schema.passkey.credentialID, entry.credentialId))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(schema.passkey)
      .set({ counter: entry.counter })
      .where(eq(schema.passkey.id, existing[0].id));
    return existing[0].id;
  }

  const id = ulid();
  await db.insert(schema.passkey).values({
    id,
    name: entry.name || null,
    publicKey: entry.publicKey,
    userId: entry.userId,
    credentialID: entry.credentialId,
    counter: entry.counter,
    deviceType: entry.deviceType || 'singleDevice',
    backedUp: entry.backedUp ?? false,
    transports: (entry.transports || []).join(','),
    createdAt: new Date(),
    aaguid: entry.aaguid || null,
  }).onConflictDoNothing();

  return id;
}

/**
 * Password and passkey credentials are sign-in only. The client must never be
 * able to create an account through these flows.
 */
export async function getPasskeyLoginStrategyAction(): Promise<{
  success: boolean;
  native: boolean;
  eligibleCount: number;
  unmirroredCount: number;
}> {
  try {
    const keychainRows = await db
      .select({ account: schema.keychain.account, metadata: schema.keychain.metadata, nonce: schema.keychain.nonce })
      .from(schema.keychain)
      .where(eq(schema.keychain.type, 'passkey'));

    const eligible = new Set<string>();
    for (const row of keychainRows) {
      const parsed = parsePasskeyMeta(row);
      if (parsed.authPasskey && parsed.credentialId) eligible.add(parsed.credentialId);
    }

    const passkeyRows = await db
      .select({ credentialID: schema.passkey.credentialID })
      .from(schema.passkey);
    const mirrored = new Set(passkeyRows.map((row) => row.credentialID));
    const unmirrored = [...eligible].filter((id) => !mirrored.has(id));
    const native = unmirrored.length === 0 && (eligible.size > 0 || mirrored.size > 0);

    return { success: true, native, eligibleCount: eligible.size, unmirroredCount: unmirrored.length };
  } catch (error: any) {
    console.warn('[auth] Passkey strategy lookup failed:', error?.message || error);
    return { success: false, native: false, eligibleCount: 0, unmirroredCount: 0 };
  }
}

export async function getPasskeyLoginOptionsAction(email?: string, hostname?: string) {
  try {
    let allowCredentials: { id: string; type: 'public-key' }[] = [];

    if (email) {
      const usersList = await db.select().from(schema.user).where(eq(schema.user.email, email.trim().toLowerCase())).limit(1);

      if (usersList.length > 0) {
        const userId = usersList[0].id;
        const keychainRows = await db
          .select()
          .from(schema.keychain)
          .where(and(eq(schema.keychain.userId, userId), eq(schema.keychain.type, 'passkey')));

        allowCredentials = keychainRows
          .map((k) => parsePasskeyMeta(k))
          .filter((meta) => meta.authPasskey && Boolean(meta.credentialId))
          .map((meta) => ({
            id: meta.credentialId as string,
            type: 'public-key' as const,
          }));
      }
    }

    const { rpID } = await resolveOrigin(hostname);

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: 'preferred'});

    const exp = Date.now() + 300000;
    const payload = JSON.stringify({ c: options.challenge, e: exp });
    const payloadB64 = Buffer.from(payload).toString('base64url');
    const secret = getAppwriteSecret();
    const sig = createHmac('sha256', secret).update(payloadB64).digest('base64url');
    const challengeToken = `${payloadB64}.${sig}`;

    return { 
      success: true, 
      options: JSON.parse(JSON.stringify(options)),
      challengeToken
    };
  } catch (error: any) {
    console.error('Error generating passkey options action:', error);
    return { success: false, error: error.message };
  }
}

export async function markActivityLogReadSecure(id: string, details: string, jwt?: string) {
  const { getActor } = await import('./secure-ops/shared');
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const rowId = String(id || '').trim();
  if (!rowId || rowId.startsWith('sess-log-')) return { success: true };
  await db
    .update(schema.activityLog)
    .set({ metadata: details })
    .where(and(eq(schema.activityLog.id, rowId), eq(schema.activityLog.userId, actor.$id)));
  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'app_activity',
      rowId,
      action: 'update',
      payload: {
        $id: rowId,
        id: rowId,
        userId: actor.$id,
        metadata: details,
        details,
      },
      userId: actor.$id,
    }).catch(() => {});
  } catch {}
  return { success: true };
}

export async function listAccountLogsSecure(jwt?: string) {
  try {
    const { getActor } = await import('./secure-ops/shared');
    const actor = await getActor(jwt);
    if (!actor || !actor.$id) {
      return { success: true, logs: [] };
    }

    const allLogs = await logReadCache.run(`accountlogs:${actor.$id}`, async () => {
      const logs: any[] = [];

      try {
        const tursoLogs = await db
          .select()
          .from(schema.activityLog)
          .where(eq(schema.activityLog.userId, actor.$id))
          .orderBy(desc(schema.activityLog.createdAt))
          .limit(100);

        if (tursoLogs && tursoLogs.length > 0) {
          for (const l of tursoLogs) {
            logs.push({
              $id: l.id,
              event: l.action,
              eventType: l.action,
              action: l.action,
              userId: l.userId,
              targetType: l.resourceType || 'System',
              targetId: l.resourceId || null,
              details: l.metadata,
              metadata: l.metadata,
              ip: '127.0.0.1',
              geo: '',
              clientName: l.resourceType || `${getProductName()} System`,
              deviceType: 'desktop',
              time: l.createdAt,
              $createdAt: l.createdAt,
            });
          }
        }

        const sessions = await db
          .select()
          .from(schema.session)
          .where(eq(schema.session.userId, actor.$id))
          .orderBy(desc(schema.session.createdAt))
          .limit(10);

        for (const s of sessions) {
          const createdAtIso = s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString();
          if (!logs.some(l => l.$id === `sess-log-${s.id}`)) {
            logs.push({
              $id: `sess-log-${s.id}`,
              event: 'account.sessions.create',
              eventType: 'account.sessions.create',
              userId: actor.$id,
              ip: s.ipAddress || '127.0.0.1',
              geo: '',
              clientName: s.userAgent || 'Web Browser',
              deviceType: /mobile|android|iphone/i.test(s.userAgent || '') ? 'mobile' : 'desktop',
              time: createdAtIso,
              $createdAt: createdAtIso,
            });
          }
        }
      } catch (err: any) {
        console.warn('[listAccountLogsSecure] Turso activityLog query warning:', err.message);
      }

      logs.sort((a, b) => new Date(b.$createdAt).getTime() - new Date(a.$createdAt).getTime());
      return logs;
    });

    return { success: true, logs: allLogs };
  } catch (error: any) {
    console.error('Error fetching account activity logs:', error);
    return { success: true, logs: [] };
  }
}

export async function verifyPasskeyLoginAction(
  authResp: any, 
  challengeToken: string, 
  hostname?: string, 
  hostHeader?: string
) {
  try {
    let keychainRow: typeof schema.keychain.$inferSelect | null = null;
    let parsed: ParsedPasskeyMeta | null = null;

    const keychainRows = await db
      .select()
      .from(schema.keychain)
      .where(eq(schema.keychain.type, 'passkey'));

    for (const k of keychainRows) {
      const meta = parsePasskeyMeta(k);
      if (meta.credentialId && meta.credentialId === authResp.id) {
        keychainRow = k;
        parsed = meta;
        break;
      }
    }

    if (!keychainRow || !parsed) {
      return { success: false, error: 'Credential not found' };
    }

    if (!parsed.credentialId) {
      return { success: false, error: 'Credential not found' };
    }

    if (!parsed.authPasskey) {
      return { success: false, error: 'This passkey is not authorized for login' };
    }

    if (!parsed.publicKey) {
      return { success: false, error: 'This passkey is missing its public key. Please add it again.' };
    }

    const challengeCheck = verifyChallengeToken(challengeToken);
    if (!challengeCheck.valid || !challengeCheck.challenge) {
      return { success: false, error: challengeCheck.expired ? 'Login session expired. Please retry.' : 'Invalid challenge token' };
    }

    // Burn the challenge so a captured assertion cannot mint a second session.
    try {
      const challengeId = `pkchal_${createHash('sha256').update(challengeToken).digest('hex')}`;
      const consumed = await db.insert(schema.verification).values({
        id: challengeId,
        identifier: 'passkey-login-challenge',
        value: challengeCheck.challenge,
        expiresAt: new Date(challengeCheck.expiresAt || Date.now() + 300000),
        createdAt: new Date(),
        updatedAt: new Date(),
      }).onConflictDoNothing().returning({ id: schema.verification.id });
      if (consumed.length === 0) {
        return { success: false, error: 'This passkey challenge was already used. Please retry.' };
      }
    } catch (err: any) {
      console.error('[verifyPasskeyLoginAction] Challenge consumption failed:', err?.message || err);
      return { success: false, error: 'Could not verify passkey login. Please retry.' };
    }

    const { rpID, origin } = await resolveOrigin(hostname, hostHeader);

    // The native Better Auth flow may have advanced the counter for this
    // credential already. Never verify against a stale lower value.
    let storedCounter = parsed.counter;
    try {
      const mirroredCounter = await db
        .select({ counter: schema.passkey.counter })
        .from(schema.passkey)
        .where(eq(schema.passkey.credentialID, parsed.credentialId))
        .limit(1);
      if (mirroredCounter.length > 0) {
        storedCounter = Math.max(storedCounter, Number(mirroredCounter[0].counter) || 0);
      }
    } catch {}

    const verification = await verifyAuthenticationResponse({
      response: authResp,
      expectedChallenge: challengeCheck.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: parsed.credentialId,
        publicKey: Uint8Array.from(Buffer.from(parsed.publicKey, 'base64')),
        counter: storedCounter,
        transports: parsed.transports as any,
      }});

    if (!verification.verified) {
      return { success: false, error: 'Invalid WebAuthn assertion' };
    }

    const newCounter = verification.authenticationInfo.newCounter;

    try {
      let rawMeta: any = {};
      try { rawMeta = typeof keychainRow.metadata === 'string' ? JSON.parse(keychainRow.metadata) : (keychainRow.metadata || {}); } catch {}
      let params: any = {};
      const rawParams = rawMeta.params ?? keychainRow.nonce ?? null;
      try { params = typeof rawParams === 'string' ? JSON.parse(rawParams) : (rawParams || {}); } catch {}
      params.counter = newCounter;
      const paramsJson = JSON.stringify(params);
      await db
        .update(schema.keychain)
        .set({
          nonce: paramsJson,
          metadata: JSON.stringify({ ...rawMeta, counter: newCounter, params: paramsJson }),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.keychain.id, keychainRow.id));
    } catch (e) {
      console.warn('Failed to update passkey counter:', e);
    }

    // Passkeys are sign-in only. Never create an account from an assertion.
    const userRows = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.id, keychainRow.userId))
      .limit(1);

    if (userRows.length === 0) {
      return { success: false, error: 'No account is linked to this passkey' };
    }

    // Backfill Better Auth's passkey table so native passkey sign-in works.
    try {
      await mirrorPasskeyIntoBetterAuth({
        userId: keychainRow.userId,
        credentialId: parsed.credentialId,
        publicKey: parsed.publicKey,
        counter: newCounter,
        name: parsed.name,
        transports: parsed.transports,
      });
    } catch (e) {
      console.warn('[verifyPasskeyLoginAction] Better Auth passkey mirror failed:', e);
    }

    // A raw session token in the cookie is rejected by Better Auth's signed
    // cookie check. Create a real session and sign the cookie the same way.
    const { cookies } = await import('next/headers');
    const ctx = await auth.$context;
    const betterSession = await ctx.internalAdapter.createSession(keychainRow.userId);
    if (!betterSession?.token) {
      return { success: false, error: 'Could not create a session. Please retry.' };
    }

    const sessionCookie = (ctx as any).authCookies.sessionToken;
    const signature = createHmac('sha256', ctx.secret).update(betterSession.token).digest('base64');
    const cookieStore = await cookies();
    const cookieAttributes = {
      ...(sessionCookie.attributes || {}),
      maxAge: sessionCookie.attributes?.maxAge ?? 7 * 24 * 60 * 60,
    };
    // Next encodes cookie values itself on write and Better Auth decodes once
    // on read, so pass the signed token unencoded.
    cookieStore.set(sessionCookie.name, `${betterSession.token}.${signature}`, cookieAttributes);

    // Mirror Better Auth's multi-session after-hook so a second passkey account
    // stays switchable: every signed-in session keeps its own `_multi-` cookie.
    cookieStore.set(
      `${sessionCookie.name}_multi-${betterSession.token.toLowerCase()}`,
      `${betterSession.token}.${signature}`,
      cookieAttributes,
    );

    const fallbackSeed = createHmac('sha256', getAppwriteSecret())
      .update(parsed.credentialId + keychainRow.userId)
      .digest('base64');

    return {
      success: true,
      verified: true,
      userId: keychainRow.userId,
      wrappedKey: keychainRow.encryptedPayload,
      fallbackSeed};
  } catch (error: any) {
    console.error('Error verifying passkey action:', error);
    return { success: false, error: error.message };
  }
}

export async function getPasskeyRegisterFallbackSeedAction(credentialId: string) {
  try {
    const { getActor } = await import('./secure-ops/shared');
    const actor = await getActor();
    if (!actor?.$id) throw new Error('Unauthorized');

    const fallbackSeed = createHmac('sha256', getAppwriteSecret())
      .update(credentialId + actor.$id)
      .digest('base64');

    return { success: true, seed: fallbackSeed };
  } catch (error: any) {
    console.error('Error generating fallback seed action:', error);
    return { success: false, error: error.message };
  }
}

export type EmailAuthStatusResult =
  | ({
      success: true;
      exists: boolean;
      hasMasterpass: boolean;
      hasPassword: boolean;
      telegramAvailable: boolean;
      userId?: string;
    } & ReturnType<typeof getAuthMethodPolicy>)
  | { success: false; error: string };

export async function checkEmailAuthStatusAction(email: string): Promise<EmailAuthStatusResult> {
  try {
    const authPolicy = getAuthMethodPolicy();
    const cleanEmail = email.trim().toLowerCase();

    if (await isAuthStatusRateLimited()) {
      return { success: false, error: 'Too many attempts. Please wait a minute and try again.' };
    }

    const usersList = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, cleanEmail))
      .limit(1);

    if (usersList.length === 0) {
      return {
        success: true,
        exists: false,
        hasMasterpass: false,
        hasPassword: false,
        telegramAvailable: false,
        ...authPolicy,
      };
    }

    const userId = usersList[0].id;
    let hasMasterpass = false;
    let hasPassword = false;
    let telegramAvailable = false;

    try {
      const telegramRows = await db
        .select({ id: schema.telegramConnections.id })
        .from(schema.telegramConnections)
        .where(and(
          eq(schema.telegramConnections.id, userId),
          eq(schema.telegramConnections.isVerified, true),
        ))
        .limit(1);
      telegramAvailable = telegramRows.length > 0;
    } catch (e) {
      console.warn('Error checking telegram connection:', e);
    }

    try {
      const credentialRows = await db
        .select({ password: schema.account.password })
        .from(schema.account)
        .where(and(
          eq(schema.account.userId, userId),
          eq(schema.account.providerId, 'credential'),
        ))
        .limit(1);
      hasPassword = Boolean(credentialRows[0]?.password);
    } catch (e) {
      console.warn('Error checking credential password:', e);
    }

    try {
      const keychainRows = await db
        .select()
        .from(schema.keychain)
        .where(and(eq(schema.keychain.userId, userId), eq(schema.keychain.type, 'password')));

      if (keychainRows.length > 0) {
        hasMasterpass = true;
      }
    } catch (e) {
      console.warn('Error checking keychain table for masterpass:', e);
    }

    return { success: true, exists: true, hasMasterpass, hasPassword, telegramAvailable, userId, ...authPolicy };
  } catch (error: any) {
    console.error('Error checking email auth status action:', error);
    return { success: false, error: error.message };
  }
}

const VAULT_PASSWORD_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const VAULT_PASSWORD_ATTEMPT_LIMIT = 5;
const vaultPasswordAttempts = new Map<string, { count: number; resetAt: number }>();

function checkVaultPasswordAttempts(email: string): boolean {
  const now = Date.now();
  const entry = vaultPasswordAttempts.get(email);
  if (!entry || entry.resetAt <= now) {
    vaultPasswordAttempts.delete(email);
    return true;
  }
  return entry.count < VAULT_PASSWORD_ATTEMPT_LIMIT;
}

function recordVaultPasswordFailure(email: string): void {
  const now = Date.now();
  const entry = vaultPasswordAttempts.get(email);
  if (!entry || entry.resetAt <= now) {
    vaultPasswordAttempts.set(email, { count: 1, resetAt: now + VAULT_PASSWORD_ATTEMPT_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

/**
 * Migrated accounts may have no Better Auth password, or a stale one that no
 * longer matches their vault password. Only write a credential password after
 * the submitted password is proven to decrypt the existing vault key.
 * Never creates accounts; the vault row must already exist.
 */
export async function provisionVaultPasswordAction(payload: {
  email: string;
  password: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  const genericError = 'Incorrect email or password.';
  try {
    if (!isEmailPasswordSigninEnabled()) {
      return { success: false, error: 'Password sign-in is disabled on this instance.' };
    }

    const email = (payload.email || '').trim().toLowerCase();
    const password = payload.password || '';
    if (!email || !password || password.length < 8) {
      return { success: false, error: genericError };
    }

    if (!checkVaultPasswordAttempts(email)) {
      return { success: false, error: 'Too many attempts. Please try again later.' };
    }

    const usersList = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, email))
      .limit(1);
    const userId = usersList[0]?.id;
    if (!userId) {
      recordVaultPasswordFailure(email);
      return { success: false, error: genericError };
    }

    const credentialRows = await db
      .select({ password: schema.account.password })
      .from(schema.account)
      .where(and(
        eq(schema.account.userId, userId),
        eq(schema.account.providerId, 'credential'),
      ))
      .limit(1);
    const credential = credentialRows[0] || null;

    const keychainRows = await db
      .select({
        encryptedPayload: schema.keychain.encryptedPayload,
        nonce: schema.keychain.nonce,
        metadata: schema.keychain.metadata,
      })
      .from(schema.keychain)
      .where(and(
        eq(schema.keychain.userId, userId),
        eq(schema.keychain.type, 'password'),
      ));

    let unlocked = false;
    for (const row of keychainRows) {
      if (!row.encryptedPayload || !row.nonce) continue;
      const mek = await deriveMekFromMasterPassword({
        password,
        salt: row.nonce,
        wrappedKey: row.encryptedPayload,
        params: row.metadata,
      }).catch(() => null);
      if (mek) {
        mek.fill(0);
        unlocked = true;
        break;
      }
    }

    if (!unlocked) {
      recordVaultPasswordFailure(email);
      return { success: false, error: genericError };
    }

    const ctx = await auth.$context;
    if (credential?.password) {
      const matchesExisting = await ctx.password
        .verify({ hash: credential.password, password })
        .catch(() => false);
      if (matchesExisting) {
        vaultPasswordAttempts.delete(email);
        return { success: true };
      }
    }

    const passwordHash = await ctx.password.hash(password);
    if (credential) {
      await ctx.internalAdapter.updatePassword(userId, passwordHash);
    } else {
      await ctx.internalAdapter.createAccount({
        userId,
        providerId: 'credential',
        accountId: userId,
        password: passwordHash,
      });
    }

    vaultPasswordAttempts.delete(email);
    return { success: true };
  } catch (error: any) {
    console.error('[auth] Vault password provisioning failed:', error?.message || error);
    return { success: false, error: genericError };
  }
}

export async function selfHostedSignUpAction(payload: {
  email: string;
  password: string;
  name?: string;
}) {
  try {
    if (!isEmailPasswordSignupEnabled()) {
      return { success: false, error: 'Email/password signup is disabled on this instance.' };
    }

    const email = (payload.email || '').trim().toLowerCase();
    const password = payload.password;
    const name = (payload.name || '').trim() || email.split('@')[0];

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, error: 'Please enter a valid email address.' };
    }

    if (!password || password.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters.' };
    }

    const existing = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, email))
      .limit(1);

    if (existing.length > 0) {
      return { success: false, error: 'An account with this email already exists. Please log in.' };
    }

    const userId = ulid();
    const now = new Date();

    await db.insert(schema.user).values({
      id: userId,
      email,
      name,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    });

    // Seal keys back agent BYOK keys and other sealed secrets; mint one now so
    // the account has room by default instead of prompting on first use.
    try {
      const { getOrCreateUserSealKey } = await import('@/lib/security/seal-keys');
      await getOrCreateUserSealKey(userId);
    } catch {}

    return { success: true, userId };
  } catch (error: any) {
    console.error('Self-hosted signup error:', error);
    return { success: false, error: error.message || 'Failed to create user account' };
  }
}

export async function initializeSelfHostedUserVaultAction(payload: {
  userId: string;
  keychain: {
    wrappedKey: string;
    salt: string;
    params?: string;
    isArgon?: boolean;
  };
  identity?: {
    publicKey: string;
    passkeyBlob: string;
  };
  profile?: {
    username: string;
    displayName: string;
  };
}) {
  try {
    if (!isSelfHostedDeployment()) {
      return { success: false, error: 'Self-hosted vault provisioning is not permitted in cloud.' };
    }

    const { userId, keychain, identity, profile } = payload;
    const now = new Date().toISOString();

    if (keychain?.wrappedKey && keychain?.salt) {
      await db.insert(schema.keychain).values({
        id: ulid(),
        userId,
        account: 'masterpass',
        type: 'password',
        encryptedPayload: keychain.wrappedKey,
        nonce: keychain.salt,
        metadata: keychain.params || JSON.stringify({ algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 }),
        createdAt: now,
        updatedAt: now,
      });
    }

    if (profile?.username) {
      await db.insert(schema.profiles).values({
        id: ulid(),
        userId,
        username: profile.username.toLowerCase(),
        displayName: profile.displayName || profile.username,
        publicKey: identity?.publicKey || null,
        status: 'FREE',
        createdAt: now,
        updatedAt: now,
      });
    }

    // Keychain initialization also creates room for agent BYOK keys.
    try {
      const { getOrCreateUserSealKey } = await import('@/lib/security/seal-keys');
      await getOrCreateUserSealKey(userId);
    } catch {}

    return { success: true };
  } catch (error: any) {
    console.error('Error initializing self-hosted user vault transactionally:', error);
    return { success: false, error: error.message };
  }
}

export async function getEnabledOAuthProvidersAction(): Promise<{
  success: boolean;
  providers: string[];
}> {
  const providers: string[] = [];
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.push('google');
  }
  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    providers.push('github');
  }
  if (process.env.AGENTID_CLIENT_ID && process.env.AGENTID_CLIENT_SECRET) {
    providers.push('agentid');
  }
  return { success: true, providers };
}

export async function verifyPasskeyRegistrationAction(
  registrationResponse: any,
  expectedChallenge: string,
  hostname?: string,
  hostHeader?: string,
  meta?: { userId?: string; name?: string; useForLogin?: boolean }
) {
  try {
    const { rpID, origin } = await resolveOrigin(hostname, hostHeader);

    const verification = await verifyRegistrationResponse({
      response: registrationResponse,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID});

    if (verification.verified && verification.registrationInfo) {
      const regInfo = verification.registrationInfo as any;
      const credential = regInfo.credential || {};
      const credentialPublicKey = credential.publicKey || regInfo.credentialPublicKey;
      if (!credentialPublicKey) {
        return { success: false, error: 'Registration returned empty public key' };
      }

      const publicKeyBase64 = Buffer.from(credentialPublicKey).toString('base64');
      const counter = Number(credential.counter ?? 0) || 0;
      const deviceType: string = regInfo.credentialDeviceType || 'singleDevice';
      const backedUp = Boolean(regInfo.credentialBackedUp);
      const aaguid: string | null = regInfo.aaguid || null;
      const transports: string[] = Array.isArray(registrationResponse?.response?.transports)
        ? registrationResponse.response.transports
        : [];
      const credentialId: string | null = registrationResponse?.id || credential.id || null;

      if (!credentialId) {
        return { success: false, error: 'Registration returned no credential id' };
      }

      // Mirror login-capable passkeys into Better Auth's own table so
      // authClient.signIn.passkey() works. Decryption-only passkeys stay in
      // the keychain only.
      const useForLogin = meta?.useForLogin !== false;
      if (useForLogin) {
        const { getActor } = await import('./secure-ops/shared');
        const actor = await getActor();
        if (!actor?.$id) {
          return { success: false, error: 'You must be signed in to register a passkey' };
        }
        if (meta?.userId && actor.$id !== meta.userId) {
          return { success: false, error: 'Unauthorized' };
        }
        try {
          await mirrorPasskeyIntoBetterAuth({
            userId: actor.$id,
            credentialId,
            publicKey: publicKeyBase64,
            counter,
            name: meta?.name || null,
            deviceType,
            backedUp,
            transports,
            aaguid,
          });
        } catch (mirrorErr) {
          // The keychain row still works and login can backfill this later.
          console.warn('[auth] Failed to mirror passkey into Better Auth:', mirrorErr);
        }
      }

      return {
        success: true,
        publicKey: publicKeyBase64,
        counter,
        deviceType,
        backedUp,
        aaguid,
        transports,
      };
    }
    console.error('Registration verification failed. Response detail:', verification);
    return { success: false, error: 'Registration verification failed on verification constraints' };
  } catch (error: any) {
    console.error('Error verifying passkey registration:', error);
    return { success: false, error: error.message };
  }
}
