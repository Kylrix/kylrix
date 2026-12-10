import { createHash } from 'node:crypto';
import { jwtVerify, type JWTPayload } from 'jose';

export type VerifiedOAuthAccess = {
  userId: string;
  clientId: string;
  scopes: string[];
  payload: JWTPayload;
};

/**
 * Verify an OAuth2 access token issued by this deployment's Better Auth server.
 * Opaque tokens are checked against the oauth_access_token table; signed JWTs
 * are verified against the local Better Auth JWKS row.
 */
export async function verifyOAuthAccessToken(token: string): Promise<VerifiedOAuthAccess | null> {
  // 1. Direct Better Auth OAuth access token check in Turso
  try {
    const { db } = await import('@/lib/db');
    const { oauthAccessToken } = await import('@/lib/db/schema');
    const { eq } = await import('drizzle-orm');
    // Better Auth stores opaque tokens hashed (SHA-256, base64url, no padding).
    // Fall back to the raw token for deployments configured with plain storage.
    const hashedToken = createHash('sha256').update(token).digest('base64url');
    const storedCandidates = hashedToken === token ? [token] : [hashedToken, token];

    for (const candidate of storedCandidates) {
      const [row] = await db
        .select()
        .from(oauthAccessToken)
        .where(eq(oauthAccessToken.token, candidate))
        .limit(1);

      if (!row || row.revoked) continue;
      const isExpired = row.expiresAt ? row.expiresAt.getTime() < Date.now() : false;
      if (isExpired || !row.userId) continue;

      let scopes: string[] = [];
      try {
        scopes =
          typeof row.scopes === 'string'
            ? JSON.parse(row.scopes)
            : Array.isArray(row.scopes)
              ? row.scopes
              : [];
      } catch {
        scopes = String(row.scopes || '')
          .split(/\s+/)
          .filter(Boolean);
      }
      return {
        userId: row.userId,
        clientId: row.clientId,
        scopes,
        payload: { sub: row.userId, client_id: row.clientId, scope: scopes.join(' ') },
      };
    }
  } catch {
    // Continue to JWT verification
  }

  // 2. Direct Better Auth JWKS verification for signed JWT tokens
  try {
    const { db } = await import('@/lib/db');
    const { jwks: jwksTable } = await import('@/lib/db/schema');
    const { BETTER_AUTH_BASE_URL } = await import('@/lib/auth/base-url');
    const { importJWK } = await import('jose');
    const rows = await db.select().from(jwksTable).limit(10);

    for (const keyRow of rows) {
      if (!keyRow.publicKey) continue;
      try {
        const parsedKey = JSON.parse(keyRow.publicKey);
        // Never trust the token-selected algorithm: pin to the stored key's alg
        // and require the issuer this deployment actually mints.
        const alg = typeof parsedKey.alg === 'string' ? parsedKey.alg : 'EdDSA';
        const key = await importJWK(parsedKey, alg);
        const { payload } = await jwtVerify(token, key, {
          algorithms: [alg],
          issuer: BETTER_AUTH_BASE_URL,
        });
        const sub = typeof payload.sub === 'string' ? payload.sub : '';
        if (!sub) continue;
        const clientId =
          typeof (payload as any).client_id === 'string' ? String((payload as any).client_id) : '';
        const scopeRaw = typeof payload.scope === 'string' ? payload.scope : '';
        const scopes = scopeRaw
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        return { userId: sub, clientId, scopes, payload };
      } catch {
        // Try the next rotation key.
      }
    }
  } catch {
    return null;
  }

  return null;
}
