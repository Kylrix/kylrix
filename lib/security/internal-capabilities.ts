import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Short-lived, process-local HMAC capabilities used to distinguish trusted
 * server-side writes from direct browser invocations of data-access server
 * actions. The issuer module is never imported by client code, so a browser
 * cannot mint a capability.
 */
const SECRET = randomBytes(32);
const DEFAULT_TTL_MS = 60_000;

export function issueInternalWriteCapability(scope: string, ttlMs = DEFAULT_TTL_MS): string {
  const exp = Date.now() + Math.max(1_000, ttlMs);
  const payload = `${scope}:${exp}`;
  const sig = createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${Buffer.from(payload, 'utf8').toString('base64url')}.${sig}`;
}

export function verifyInternalWriteCapability(cap: unknown, scope: string): boolean {
  if (typeof cap !== 'string' || !cap) return false;
  const dot = cap.lastIndexOf('.');
  if (dot <= 0) return false;
  const encoded = cap.slice(0, dot);
  const sig = cap.slice(dot + 1);

  let payload: string;
  try {
    payload = Buffer.from(encoded, 'base64url').toString('utf8');
  } catch {
    return false;
  }

  const idx = payload.lastIndexOf(':');
  if (idx <= 0) return false;
  const payloadScope = payload.slice(0, idx);
  const exp = Number(payload.slice(idx + 1));
  if (payloadScope !== scope) return false;
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const expected = createHmac('sha256', SECRET).update(payload).digest('base64url');
  try {
    return timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}
