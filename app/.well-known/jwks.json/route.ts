import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { jwks } from '@/lib/db/schema';

export async function GET(_req: NextRequest) {
  try {
    const keys = await db.select().from(jwks);
    const formattedKeys = keys
      .map((k) => {
        try {
          const parsed = JSON.parse(k.publicKey) as Record<string, unknown>;
          // Publish an explicit public-only JWK allowlist. Spreading the stored
          // JSON could leak private parameters (`d`, `p`, `q`, ...) if a row
          // ever holds a private key.
          if (parsed.kty === 'oct') return null;
          const jwk: Record<string, unknown> = {
            kid: k.id,
            kty: parsed.kty,
            alg: k.alg || parsed.alg || 'EdDSA',
            use: 'sig',
          };
          for (const field of ['crv', 'x', 'y', 'n', 'e'] as const) {
            if (typeof parsed[field] === 'string') jwk[field] = parsed[field];
          }
          return jwk;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    return NextResponse.json(
      { keys: formattedKeys },
      {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=3600',
        },
      }
    );
  } catch (_err: any) {
    return NextResponse.json({ keys: [] }, { status: 200 });
  }
}
