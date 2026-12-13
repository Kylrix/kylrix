import { createFileRoute } from '@tanstack/react-router'
import { db } from '../../../server/db/client'
import { jwks } from '../../../server/db/schema'

function formatJwks(keys: { id: string; publicKey: string | null; alg?: string | null }[]) {
  return keys
    .map((k) => {
      try {
        const parsed = JSON.parse(k.publicKey ?? '{}') as Record<string, unknown>
        if (parsed.kty === 'oct') return null
        const jwk: Record<string, unknown> = {
          kid: k.id,
          kty: parsed.kty,
          alg: k.alg || parsed.alg || 'EdDSA',
          use: 'sig',
        }
        for (const field of ['crv', 'x', 'y', 'n', 'e'] as const) {
          if (typeof parsed[field] === 'string') jwk[field] = parsed[field]
        }
        return jwk
      } catch {
        return null
      }
    })
    .filter((key): key is NonNullable<typeof key> => key !== null)
}

export const Route = createFileRoute('/.well-known/jwks.json')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const keys = await db.select().from(jwks)
          return new Response(JSON.stringify({ keys: formatJwks(keys) }), {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=3600',
            },
          })
        } catch {
          return new Response(JSON.stringify({ keys: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
      },
    },
  },
})
