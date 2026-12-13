import { createFileRoute } from '@tanstack/react-router'

const SIGNATURE_PREFIX = 'sha256='

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return diff === 0
}

export const Route = createFileRoute('/api/github/webhook')({
  server: {
    handlers: {
      GET: () =>
        Response.json({
          status: 'active',
          endpoint: '/api/github/webhook',
          message: 'Kylrix GitHub webhook ingestion endpoint',
        }),
      POST: async ({ request }) => {
        const rawBody = await request.text()
        const event = request.headers.get('x-github-event') ?? 'unknown'
        const delivery = request.headers.get('x-github-delivery') ?? ''
        const signature = request.headers.get('x-hub-signature-256') ?? ''

        const secret = process.env.GITHUB_WEBHOOK_SECRET
        if (!secret) {
          return Response.json({ error: 'Webhook secret not configured' }, { status: 500 })
        }
        if (!signature.startsWith(SIGNATURE_PREFIX)) {
          return Response.json({ error: 'Missing x-hub-signature-256' }, { status: 401 })
        }

        const expected = `${SIGNATURE_PREFIX}${await hmacHex(secret, rawBody)}`
        if (!constantTimeEqual(signature, expected)) {
          return Response.json({ error: 'Invalid webhook signature' }, { status: 403 })
        }

        let payload: Record<string, unknown>
        try {
          const parsed: unknown = JSON.parse(rawBody)
          if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
          payload = parsed as Record<string, unknown>
        } catch {
          return Response.json({ error: 'Invalid JSON payload' }, { status: 400 })
        }

        const repository = payload.repository as { full_name?: string } | undefined
        const sender = payload.sender as { login?: string } | undefined
        const action = typeof payload.action === 'string' ? payload.action : ''

        if (event === 'ping') {
          return Response.json({
            ok: true,
            message: 'Pong! Kylrix GitHub webhook receiver active.',
            zen: payload.zen ?? null,
            hookId: payload.hook_id ?? null,
            delivery,
          })
        }

        return Response.json({
          received: true,
          event,
          action: action || null,
          repo: repository?.full_name ?? 'unknown',
          sender: sender?.login ?? 'unknown',
          delivery,
          timestamp: new Date().toISOString(),
        })
      },
    },
  },
})
