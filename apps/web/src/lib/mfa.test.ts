import { beforeEach, describe, expect, it, vi } from 'vitest'

const authClient = vi.hoisted(() => ({
  getSession: vi.fn(),
  twoFactor: {
    enable: vi.fn(),
    verifyTotp: vi.fn(),
    generateBackupCodes: vi.fn(),
    disable: vi.fn(),
  },
}))

vi.mock('./auth-client', () => ({ authClient }))

import {
  createTotpAuthenticator,
  disableAllMfaFactors,
  generateMfaRecoveryCodes,
  isPasswordRequiredError,
  listCurrentMfaFactors,
  refreshAuthSession,
  verifyTotpAuthenticator,
} from './mfa'

describe('mfa helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('detects password-required errors', () => {
    expect(isPasswordRequiredError(null)).toBe(false)
    expect(isPasswordRequiredError({ code: 'INVALID_PASSWORD' })).toBe(true)
    expect(isPasswordRequiredError({ message: 'Invalid Password supplied' })).toBe(true)
    expect(isPasswordRequiredError({ message: 'invalid_password' })).toBe(true)
    expect(isPasswordRequiredError({ message: 'Something else' })).toBe(false)
    expect(isPasswordRequiredError('boom')).toBe(false)
  })

  it('lists MFA factors', async () => {
    authClient.getSession.mockResolvedValueOnce({ data: { user: { twoFactorEnabled: true } } })
    expect(await listCurrentMfaFactors()).toEqual({
      email: true,
      totp: true,
      passkey: false,
      mfaEnabled: true,
    })
    authClient.getSession.mockResolvedValueOnce({ data: { user: {} } })
    expect(await listCurrentMfaFactors()).toEqual({
      email: false,
      totp: false,
      passkey: false,
      mfaEnabled: false,
    })
    authClient.getSession.mockRejectedValueOnce(new Error('offline'))
    expect(await listCurrentMfaFactors()).toEqual({
      email: false,
      totp: false,
      passkey: false,
      mfaEnabled: false,
    })
    authClient.getSession.mockImplementationOnce(() => {
      throw new Error('session unavailable')
    })
    expect(await listCurrentMfaFactors()).toEqual({
      email: false,
      totp: false,
      passkey: false,
      mfaEnabled: false,
    })
  })

  it('refreshes the session and ignores failures', async () => {
    authClient.getSession.mockResolvedValueOnce({ data: null })
    await refreshAuthSession()
    expect(authClient.getSession).toHaveBeenCalledWith({ query: { disableCookieCache: true } })
    authClient.getSession.mockRejectedValueOnce(new Error('offline'))
    await expect(refreshAuthSession()).resolves.toBeUndefined()
  })

  it('creates a TOTP authenticator from a URI and filters backup codes', async () => {
    authClient.twoFactor.enable.mockResolvedValueOnce({
      data: {
        totpURI: 'otpauth://totp/Kylrix:user?secret=ABCDEF&issuer=Kylrix',
        backupCodes: ['code-1', '', 42, 'code-2'],
      },
    })
    expect(await createTotpAuthenticator('pw')).toEqual({
      secret: 'ABCDEF',
      uri: 'otpauth://totp/Kylrix:user?secret=ABCDEF&issuer=Kylrix',
      backupCodes: ['code-1', 'code-2'],
    })
    expect(authClient.twoFactor.enable).toHaveBeenCalledWith({
      password: 'pw',
      issuer: 'Kylrix',
    })

    authClient.twoFactor.enable.mockResolvedValueOnce({
      data: { totpURI: 'raw-secret-string' },
    })
    expect(await createTotpAuthenticator()).toEqual({
      secret: 'raw-secret-string',
      uri: 'raw-secret-string',
      backupCodes: [],
    })

    authClient.twoFactor.enable.mockResolvedValueOnce({
      data: { totpURI: 'otpauth://totp/x?secret=ZZZ', backupCodes: undefined },
    })
    expect((await createTotpAuthenticator()).backupCodes).toEqual([])

    authClient.twoFactor.enable.mockResolvedValueOnce({ data: { totpURI: 'otpauth://totp/x' } })
    expect((await createTotpAuthenticator()).secret).toBe('otpauth://totp/x')
  })

  it('throws client errors for MFA setup failures', async () => {
    authClient.twoFactor.enable.mockResolvedValueOnce({
      error: { code: 'BAD', message: '' },
    })
    await expect(createTotpAuthenticator()).rejects.toMatchObject({
      message: 'Could not start 2FA setup.',
      code: 'BAD',
    })
    authClient.twoFactor.enable.mockResolvedValueOnce({ data: { totpURI: '' } })
    await expect(createTotpAuthenticator()).rejects.toThrow('Could not generate a 2FA secret.')
  })

  it('verifies a TOTP code', async () => {
    authClient.twoFactor.verifyTotp.mockResolvedValueOnce({})
    await verifyTotpAuthenticator(' 123456 ')
    expect(authClient.twoFactor.verifyTotp).toHaveBeenCalledWith({
      code: '123456',
      trustDevice: true,
    })
    authClient.twoFactor.verifyTotp.mockResolvedValueOnce({ error: { message: '' } })
    await expect(verifyTotpAuthenticator('000000')).rejects.toThrow('That code did not match.')
  })

  it('generates recovery codes', async () => {
    authClient.twoFactor.generateBackupCodes.mockResolvedValueOnce({
      data: { backupCodes: ['a', '', 'b'] },
    })
    expect(await generateMfaRecoveryCodes('pw')).toEqual(['a', 'b'])
    authClient.twoFactor.generateBackupCodes.mockResolvedValueOnce({
      error: { message: 'Nope' },
    })
    await expect(generateMfaRecoveryCodes()).rejects.toThrow('Nope')
    authClient.twoFactor.generateBackupCodes.mockResolvedValueOnce({
      data: { backupCodes: [] },
    })
    await expect(generateMfaRecoveryCodes()).rejects.toThrow('No recovery codes were returned.')
    authClient.twoFactor.generateBackupCodes.mockResolvedValueOnce({
      data: { backupCodes: 'not-an-array' },
    })
    await expect(generateMfaRecoveryCodes()).rejects.toThrow('No recovery codes were returned.')
  })

  it('disables MFA factors', async () => {
    authClient.twoFactor.disable.mockResolvedValueOnce({})
    await disableAllMfaFactors()
    expect(authClient.twoFactor.disable).toHaveBeenCalledWith({ password: undefined })
    authClient.twoFactor.disable.mockResolvedValueOnce({ error: { message: '' } })
    await expect(disableAllMfaFactors('pw')).rejects.toThrow('Could not turn off 2FA.')
  })
})
