import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Bachs delivers `x-bachs-signature-v2: t={timestamp},v1={sig}[,v1={rotated}]`
 * or the legacy `x-bachs-signature` + `x-bachs-timestamp` pair. The digest is
 * HMAC-SHA256 hex over "{timestamp}.{rawBody}" with a 300s tolerance.
 */
export function verifyBachsWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret?: string,
  toleranceSeconds = 300,
): boolean {
  const signingSecret = (secret ?? process.env.BACHS_WEBHOOK_SECRET ?? '').trim()
  if (!signingSecret) {
    // Fail closed everywhere except an explicit local-dev opt-in.
    return process.env.NODE_ENV === 'development' && process.env.BACHS_ALLOW_UNSIGNED_WEBHOOKS === 'true'
  }

  const v2Header = headers.get('x-bachs-signature-v2') ?? ''
  if (v2Header) {
    const parts: Record<string, string[] | undefined> = {}
    for (const pair of v2Header.split(',')) {
      const [key, value] = pair.split('=')
      if (!key || !value) continue
      parts[key] = parts[key] ?? []
      parts[key].push(value)
    }

    const tsValue: string | undefined = parts.t?.[0]
    const timestamp = Number.parseInt(tsValue ?? '', 10)
    const signatures: string[] = parts.v1 ?? []
    if (!Number.isFinite(timestamp) || signatures.length === 0) return false
    if (Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) return false

    const expected = createHmac('sha256', signingSecret)
      .update(`${timestamp}.${rawBody}`, 'utf8')
      .digest('hex')
    const expectedBuffer = Buffer.from(expected)

    return signatures.some((sig) => {
      try {
        const sigBuffer = Buffer.from(sig)
        return sigBuffer.length === expectedBuffer.length && timingSafeEqual(expectedBuffer, sigBuffer)
      } catch {
        return false
      }
    })
  }

  const timestampHeader = headers.get('x-bachs-timestamp') ?? ''
  const signatureHeader = headers.get('x-bachs-signature') ?? ''
  if (!timestampHeader || !signatureHeader) return false

  const timestamp = Number.parseInt(timestampHeader, 10)
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) {
    return false
  }

  const expected = createHmac('sha256', signingSecret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex')
  const expectedBuffer = Buffer.from(expected)
  const signatureBuffer = Buffer.from(signatureHeader)

  return (
    expectedBuffer.length === signatureBuffer.length &&
    timingSafeEqual(expectedBuffer, signatureBuffer)
  )
}
