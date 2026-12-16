import { authClient } from './auth-client'

export type MfaFactors = {
  email: boolean
  totp: boolean
  passkey: boolean
  mfaEnabled: boolean
}

type ClientError = { code?: string; message?: string }

function clientError(error: unknown, fallback: string): Error {
  const record = error as ClientError | null
  const message =
    typeof record?.message === 'string' && record.message.trim() ? record.message : fallback
  const next = new Error(message) as Error & { code?: string }
  if (typeof record?.code === 'string') next.code = record.code
  return next
}

export function isPasswordRequiredError(error: unknown): boolean {
  const record = error as ClientError | null
  if (!record) return false
  if (record.code === 'INVALID_PASSWORD') return true
  const message = typeof record.message === 'string' ? record.message : ''
  return /invalid password|invalid_password/i.test(message)
}

export async function listCurrentMfaFactors(): Promise<MfaFactors> {
  try {
    const session = await authClient.getSession().catch(() => null)
    const user = session?.data?.user as { twoFactorEnabled?: boolean } | undefined
    const mfaEnabled = Boolean(user?.twoFactorEnabled)
    return {
      email: mfaEnabled,
      totp: mfaEnabled,
      passkey: false,
      mfaEnabled,
    }
  } catch {
    return { email: false, totp: false, passkey: false, mfaEnabled: false }
  }
}

export async function refreshAuthSession(): Promise<void> {
  await authClient.getSession({ query: { disableCookieCache: true } }).catch(() => null)
}

export async function createTotpAuthenticator(
  password?: string,
): Promise<{ secret: string; uri: string; backupCodes: string[] }> {
  const result = await authClient.twoFactor.enable({
    password: password || undefined,
    issuer: 'Kylrix',
  })
  if (result?.error) throw clientError(result.error, 'Could not start 2FA setup.')
  const data = result?.data as { totpURI?: string; backupCodes?: string[] } | undefined
  const uri = data?.totpURI || ''
  if (!uri) throw new Error('Could not generate a 2FA secret.')
  let secret = uri
  try {
    const parsed = new URL(uri)
    secret = parsed.searchParams.get('secret') || uri
  } catch {
    secret = uri
  }
  const codes = Array.isArray(data?.backupCodes)
    ? data.backupCodes.filter((code): code is string => typeof code === 'string' && code.length > 0)
    : []
  return { secret, uri, backupCodes: codes }
}

export async function verifyTotpAuthenticator(code: string): Promise<void> {
  const result = await authClient.twoFactor.verifyTotp({
    code: code.trim(),
    trustDevice: true,
  })
  if (result?.error) throw clientError(result.error, 'That code did not match.')
}

export async function generateMfaRecoveryCodes(password?: string): Promise<string[]> {
  const result = await authClient.twoFactor.generateBackupCodes({
    password: password || undefined,
  })
  if (result?.error) throw clientError(result.error, 'Could not generate recovery codes.')
  const data = result?.data as { backupCodes?: string[] } | undefined
  const codes = Array.isArray(data?.backupCodes)
    ? data.backupCodes.filter((code): code is string => typeof code === 'string' && code.length > 0)
    : []
  if (codes.length === 0) throw new Error('No recovery codes were returned.')
  return codes
}

export async function disableAllMfaFactors(password?: string): Promise<void> {
  const result = await authClient.twoFactor.disable({
    password: password || undefined,
  })
  if (result?.error) throw clientError(result.error, 'Could not turn off 2FA.')
}
