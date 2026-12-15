import { createHash } from 'node:crypto'
import { importJWK, jwtVerify } from 'jose'
import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { jwks, oauthAccessToken } from './db/schema'

export type VerifiedOAuthAccess = {
  userId: string
  clientId: string
  scopes: string[]
}

function parseScopes(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((value): value is string => typeof value === 'string')
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter((value): value is string => typeof value === 'string')
      }
    } catch {
      // Not JSON; treat as a space-delimited string below.
    }
    return raw.split(/\s+/).filter(Boolean)
  }
  return []
}

export async function verifyOAuthAccessToken(token: string): Promise<VerifiedOAuthAccess | null> {
  try {
    const hashedToken = createHash('sha256').update(token).digest('base64url')
    const candidates = hashedToken === token ? [token] : [hashedToken, token]

    for (const candidate of candidates) {
      const rows = await db
        .select()
        .from(oauthAccessToken)
        .where(eq(oauthAccessToken.token, candidate))
        .limit(1)
      const row = rows.at(0)
      if (!row || row.revoked) continue
      const isExpired = row.expiresAt ? row.expiresAt.getTime() < Date.now() : false
      if (isExpired || !row.userId) continue
      return {
        userId: row.userId,
        clientId: row.clientId,
        scopes: parseScopes(row.scopes),
      }
    }
  } catch {
    // Fall through to JWT verification.
  }

  try {
    const configuredIssuer =
      process.env.NODE_ENV === 'production'
        ? process.env.BETTER_AUTH_URL ||
          process.env.NEXT_PUBLIC_APP_URL ||
          'https://www.kylrix.space'
        : process.env.KYLRIX_AUTH_BASE_URL || 'http://localhost:3005'
    const issuers = Array.from(
      new Set([configuredIssuer, configuredIssuer.replace(/\/+$/, '')].filter(Boolean)),
    )
    const rows = await db.select().from(jwks).limit(10)
    for (const keyRow of rows) {
      if (!keyRow.publicKey) continue
      try {
        const parsedKey = JSON.parse(keyRow.publicKey)
        const alg =
          typeof keyRow.alg === 'string' && keyRow.alg
            ? keyRow.alg
            : typeof parsedKey.alg === 'string' && parsedKey.alg
              ? parsedKey.alg
              : parsedKey.crv === 'P-256'
                ? 'ES256'
                : parsedKey.crv === 'P-384'
                  ? 'ES384'
                  : parsedKey.crv === 'P-521'
                    ? 'ES512'
                    : 'EdDSA'
        const key = await importJWK(parsedKey, alg)
        const { payload } = await jwtVerify(token, key, {
          algorithms: [alg],
          issuer: issuers,
        })
        const sub = typeof payload.sub === 'string' ? payload.sub : ''
        if (!sub) continue
        const clientId =
          typeof payload.client_id === 'string' ? String(payload.client_id) : ''
        const scopes =
          typeof payload.scope === 'string'
            ? payload.scope.split(/\s+/).filter(Boolean)
            : []
        return { userId: sub, clientId, scopes }
      } catch {
        // Try the next rotation key.
      }
    }
  } catch {
    return null
  }

  return null
}
