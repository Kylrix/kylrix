import crypto from 'crypto';

/** Published BlockBee RSA public key (override via BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM). */
const DEFAULT_BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC3FT0Ym8b3myVxhQW7ESuuu6lo
dGAsUJs4fq+Ey//jm27jQ7HHHDmP1YJO7XE7Jf/0DTEJgcw4EZhJFVwsk6d3+4fy
Bsn0tKeyGMiaE6cVkX0cy6Y85o8zgc/CwZKc0uw6d5siAo++xl2zl+RGMXCELQVE
ox7pp208zTvown577wIDAQAB
-----END PUBLIC KEY-----`;

/**
 * Verify BlockBee checkout/IPN POST signature (RSA-SHA256 over raw body).
 * @see https://docs.blockbee.io/webhooks/verify-webhook-signature
 */
export function verifyBlockBeeWebhookPostSignature(
  rawBody: string,
  signatureHeader: string | null | undefined): boolean {
  const sig = String(signatureHeader || '').trim();
  if (!sig || !rawBody) return false;

  try {
    const pem =
      process.env.BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM?.trim() || DEFAULT_BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM;

    const signature = Buffer.from(sig, 'base64');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(rawBody);
    verifier.end();
    return verifier.verify(pem, signature);
  } catch {
    return false;
  }
}

/** When false, signature verification is skipped (local/debug only — never enable in production). */
export function shouldVerifyBlockBeeWebhookSignature(): boolean {
  return process.env.BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS !== 'true';
}


export type BlockBeeCheckoutState = 'paid' | 'unpaid' | 'unknown';

/**
 * Out-of-band confirmation against BlockBee's checkout log. Called before
 * fulfilling an IPN so a forged/replayed webhook cannot grant Pro time on
 * its own. Fail-open on network/API errors: the signed IPN, pending-checkout
 * registry, amount floor and atomic IPN lock remain the primary defenses.
 */
export async function fetchBlockBeeCheckoutState(paymentId: string): Promise<BlockBeeCheckoutState> {
  const apiKey = process.env.BLOCKBEE_API?.trim();
  if (!apiKey || !paymentId) return 'unknown';

  const base = (process.env.BLOCKBEE_API_BASE || 'https://api.blockbee.io').replace(/\/+$/, '');
  const url = `${base}/checkout/logs/?apikey=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(paymentId)}`;

  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return 'unknown';
    const data = (await res.json()) as {
      status?: string;
      is_paid?: boolean | number | string;
      is_pending?: boolean | number | string;
      is_expired?: boolean | number | string;
    };
    if (data?.status !== 'success') return 'unknown';

    const paid = data.is_paid === true || data.is_paid === 1 || String(data.is_paid).toLowerCase() === 'true';
    if (paid) return 'paid';

    const pending = data.is_pending === true || data.is_pending === 1 || String(data.is_pending).toLowerCase() === 'true';
    const expired = data.is_expired === true || data.is_expired === 1 || String(data.is_expired).toLowerCase() === 'true';
    if (!pending && expired) return 'unpaid';

    return 'unknown';
  } catch {
    return 'unknown';
  }
}
