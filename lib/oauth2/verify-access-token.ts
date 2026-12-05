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
    const [row] = await db
      .select()
      .from(oauthAccessToken)
      .where(eq(oauthAccessToken.token, token))
      .limit(1);

    if (row && !row.revoked) {
      const isExpired = row.expiresAt ? row.expiresAt.getTime() < Date.now() : false;
      if (!isExpired && row.userId) {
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
    }
  } catch {
    // Continue to JWT verification
  }

  // 2. Direct Better Auth JWKS verification for signed JWT tokens
  try {
    const { db } = await import('@/lib/db');
    const { jwks: jwksTable } = await import('@/lib/db/schema');
    const [keyRow] = await db.select().from(jwksTable).limit(1);
    if (keyRow?.publicKey) {
      const { importJWK } = await import('jose');
      const parsedKey = JSON.parse(keyRow.publicKey);
      const key = await importJWK(parsedKey, parsedKey.alg || 'EdDSA');
      const { payload } = await jwtVerify(token, key);
      const sub = typeof payload.sub === 'string' ? payload.sub : '';
      if (sub) {
        const clientId =
          typeof (payload as any).client_id === 'string' ? String((payload as any).client_id) : '';
        const scopeRaw = typeof payload.scope === 'string' ? payload.scope : '';
        const scopes = scopeRaw
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        return { userId: sub, clientId, scopes, payload };
      }
    }
  } catch {
    return null;
  }

  return null;
}
