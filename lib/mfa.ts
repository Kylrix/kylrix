import { getProductName } from '@/lib/config/product';

export const MFA_RECOVERY_VAULT_NAME = 'kylrix:mfa-recovery';
export const MFA_RECOVERY_KIND = 'kylrix-mfa-recovery';

export type MfaLoginMethod = 'email-otp' | 'oauth2' | 'password' | 'unknown';
export type MfaChallengeFactor = 'email' | 'totp' | 'recoverycode' | 'passkey';

export type MfaFactorsLike = {
  email?: boolean;
  totp?: boolean;
  phone?: boolean;
  passkey?: boolean;
  mfaEnabled?: boolean;
};

export function isMfaFullyEnabled(factors?: MfaFactorsLike | null): boolean {
  if (!factors) return false;
  return Boolean(factors.email || factors.totp || factors.passkey || factors.phone);
}

export function isMfaRequiredError(error: unknown): boolean {
  const err = error as { type?: string; message?: string; code?: string };
  return (
    err?.type === 'user_more_factors_required' ||
    err?.code === 'MFA_REQUIRED' ||
    Boolean(err?.message?.includes('more_factors_required'))
  );
}

export function getLoginChallengeFactors(
  loginMethod: MfaLoginMethod,
  factors?: MfaFactorsLike | null,
): MfaChallengeFactor[] {
  const available: MfaChallengeFactor[] = [];
  const canUseEmail = loginMethod !== 'email-otp' && Boolean(factors?.email);
  if (canUseEmail) {
    available.push('email');
  }
  if (factors?.totp) {
    available.push('totp');
  }
  available.push('recoverycode');
  return available;
}

export function getPreferredLoginChallengeFactor(
  loginMethod: MfaLoginMethod,
  factors?: MfaFactorsLike | null,
): MfaChallengeFactor {
  const options = getLoginChallengeFactors(loginMethod, factors);
  if (options.includes('totp')) return 'totp';
  if (options.includes('email')) return 'email';
  return 'recoverycode';
}

export async function listCurrentMfaFactors(): Promise<MfaFactorsLike> {
  try {
    const { authClient } = await import('@/lib/auth/better-auth-client');
    const betterSession = await authClient.getSession().catch(() => null);
    const bUser = betterSession?.data?.user as any;

    // Better Auth has ONE switch: user.twoFactorEnabled. TOTP is the configured
    // factor; the email-code provider (twoFactor.sendOtp/verifyOtp) is available
    // automatically whenever 2FA is on — it is not separately toggleable.
    const mfaEnabled = Boolean(bUser?.twoFactorEnabled);

    let passkey = false;
    try {
      const passkeyRes = await authClient.passkey.listUserPasskeys().catch(() => null);
      if (passkeyRes?.data && Array.isArray(passkeyRes.data) && passkeyRes.data.length > 0) {
        passkey = true;
      }
    } catch {}

    return {
      email: mfaEnabled,
      totp: mfaEnabled,
      phone: false,
      passkey,
      mfaEnabled,
    };
  } catch {
    return { email: false, totp: false, phone: false, passkey: false, mfaEnabled: false };
  }
}

export async function beginMfaChallenge(factor: MfaChallengeFactor): Promise<string> {
  // Only the email factor needs a server round-trip to begin — TOTP codes come
  // from the user's authenticator app and recovery codes are verified directly.
  if (factor === 'email') {
    const { authClient } = await import('@/lib/auth/better-auth-client');
    const res = await authClient.twoFactor.sendOtp({ trustDevice: true });
    if (res?.error) {
      throw new Error(res.error.message || 'Could not send the email code.');
    }
  }

  return 'better-auth-otp-challenge';
}

export async function completeMfaChallenge(
  challengeId: string,
  otp: string,
  factor: MfaChallengeFactor = 'totp',
): Promise<void> {
  const code = otp.trim();
  const { authClient } = await import('@/lib/auth/better-auth-client');

  if (factor === 'totp') {
    const res = await authClient.twoFactor.verifyTotp({ code, trustDevice: true });
    if (res?.error) throw new Error(res.error.message || 'Invalid 2FA code');
  } else if (factor === 'email') {
    const res = await authClient.twoFactor.verifyOtp({ code, trustDevice: true });
    if (res?.error) throw new Error(res.error.message || 'Invalid OTP code');
  } else if (factor === 'recoverycode') {
    const res = await authClient.twoFactor.verifyBackupCode({ code, trustDevice: true });
    if (res?.error) throw new Error(res.error.message || 'Invalid recovery code');
  }
}

// Better Auth only allows generating backup codes AFTER 2FA is enabled —
// before that the endpoint fails with TWO_FACTOR_NOT_ENABLED. During setup the
// codes are the ones returned by twoFactor.enable itself.
export async function generateMfaRecoveryCodes(password?: string): Promise<string[]> {
  const { authClient } = await import('@/lib/auth/better-auth-client');
  const res = await authClient.twoFactor.generateBackupCodes({
    password: password || undefined,
  });
  if (res?.error) {
    throw new Error(res.error.message || 'Could not generate recovery codes.');
  }
  const codes = (res?.data as any)?.backupCodes;
  if (!Array.isArray(codes) || codes.length === 0) {
    throw new Error('No recovery codes returned.');
  }
  return codes;
}

// Accounts that have a password credential must supply it for sensitive 2FA
// operations (enable/disable/regenerate). The server is configured with
// allowPasswordless, so passwordless accounts can leave it blank.
export function isPasswordRequiredError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  if (!err) return false;
  if (err.code === 'INVALID_PASSWORD') return true;
  const message = typeof err.message === 'string' ? err.message : '';
  return /invalid password|invalid_password/i.test(message);
}

export async function createTotpAuthenticator(
  password?: string,
): Promise<{ secret: string; uri: string; backupCodes?: string[] }> {
  const { authClient } = await import('@/lib/auth/better-auth-client');
  const res = await authClient.twoFactor.enable({
    password: password || undefined,
    issuer: getProductName(),
  });
  if (res?.data && 'totpURI' in res.data) {
    const uri = (res.data as any).totpURI || '';
    let secret = uri;
    try {
      const parsed = new URL(uri);
      secret = parsed.searchParams.get('secret') || uri;
    } catch {}
    return {
      secret,
      uri,
      backupCodes: (res.data as any).backupCodes || [],
    };
  }
  if (res?.error) {
    throw new Error(res.error.message || 'Failed to generate 2FA secret');
  }
  throw new Error('Failed to generate 2FA secret');
}

export async function verifyTotpAuthenticator(otp: string): Promise<void> {
  const code = otp.trim();
  const { authClient } = await import('@/lib/auth/better-auth-client');
  const res = await authClient.twoFactor.verifyTotp({
    code,
    trustDevice: true,
  });
  if (res?.error) {
    throw new Error(res.error.message || 'Invalid 2FA code');
  }
}

export function getCurrentLoginMethod(): MfaLoginMethod {
  return 'password';
}

// Better Auth has no per-factor removal: disabling 2FA turns off everything
// (TOTP + email codes + backup codes) and deletes the twoFactor row.
export async function disableAllMfaFactors(password?: string): Promise<void> {
  const { authClient } = await import('@/lib/auth/better-auth-client');
  const res = await authClient.twoFactor.disable({ password: password || undefined });
  if (res?.error) {
    throw new Error(res.error.message || 'Could not turn off 2FA.');
  }
}
