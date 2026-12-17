import { createVerify } from 'node:crypto'

/** Published BlockBee RSA public key (override via BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM). */
const DEFAULT_BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC3FT0Ym8b3myVxhQW7ESuuu6lo
dGAsUJs4fq+Ey//jm27jQ7HHHDmP1YJO7XE7Jf/0DTEJgcw4EZhJFVwsk6d3+4fy
Bsn0tKeyGMiaE6cVkX0cy6Y85o8zgc/CwZKc0uw6d5siAo++xl2zl+RGMXCELQVE
ox7pp208zTvown577wIDAQAB
-----END PUBLIC KEY-----`

export function verifyBlockBeeWebhookPostSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
): boolean {
  const sig = String(signatureHeader ?? '').trim()
  if (!sig || !rawBody) return false

  try {
    const pem =
      process.env.BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM?.trim() ?? DEFAULT_BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM
    const verifier = createVerify('RSA-SHA256')
    verifier.update(rawBody)
    verifier.end()
    return verifier.verify(pem, Buffer.from(sig, 'base64'))
  } catch {
    return false
  }
}

/** When false, signature verification is skipped (local/debug only). */
export function shouldVerifyBlockBeeWebhookSignature(): boolean {
  if (process.env.NODE_ENV === 'production') return true
  return process.env.BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS !== 'true'
}

export type BlockBeeCheckoutState = 'paid' | 'unpaid' | 'unknown'

/**
 * Out-of-band confirmation against BlockBee's checkout log so a forged or
 * replayed webhook cannot grant time on its own. Fails open on network errors:
 * the signed IPN, amount floor and atomic IPN lock remain the primary defenses.
 */
export async function fetchBlockBeeCheckoutState(paymentId: string): Promise<BlockBeeCheckoutState> {
  const apiKey = process.env.BLOCKBEE_API?.trim()
  if (!apiKey || !paymentId) return 'unknown'

  const base = (process.env.BLOCKBEE_API_BASE ?? 'https://api.blockbee.io').replace(/\/+$/, '')
  const url = `${base}/checkout/logs/?apikey=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(paymentId)}`

  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    if (!response.ok) return 'unknown'
    const data: unknown = await response.json()
    if (typeof data !== 'object' || data === null) return 'unknown'
    const record = data as Record<string, unknown>
    if (record.status !== 'success') return 'unknown'

    const truthy = (value: unknown) =>
      value === true || value === 1 || String(value).toLowerCase() === 'true'

    if (truthy(record.is_paid)) return 'paid'
    if (!truthy(record.is_pending) && truthy(record.is_expired)) return 'unpaid'
    return 'unknown'
  } catch {
    return 'unknown'
  }
}
