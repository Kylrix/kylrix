import crypto from 'node:crypto'

export function parseKeyMaterial(raw: string): Buffer {
  const clean = String(raw || '').trim()
  if (/^[0-9a-fA-F]{64}$/.test(clean)) return Buffer.from(clean, 'hex')
  if (clean.length === 44 && /^[A-Za-z0-9+/=]+$/.test(clean)) return Buffer.from(clean, 'base64')
  return crypto.createHash('sha256').update(clean).digest()
}

export function getEnvRootKeyBuffer(): Buffer {
  const raw = (process.env.KYLRIX_MEK || '').trim()
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('KYLRIX_MEK must be configured in production')
    }
    return crypto
      .createHash('sha256')
      .update('kylrix-dev-master-encryption-key-local-only')
      .digest()
  }
  return parseKeyMaterial(raw)
}

export function fingerprintKey(key: Buffer): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16)
}
