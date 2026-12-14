const TRUTHY = new Set(['true', '1', 'yes', 'on'])

export const ACCOUNT_PASSWORD_MIN_LENGTH = 16

function readServerFlag(name: string): boolean {
  return TRUTHY.has(String(process.env[name] ?? '').trim().toLowerCase())
}

export function isAuthPasswordlessModeEnabled(): boolean {
  return readServerFlag('AUTH_PASSWORDLESS_MODE')
}

export function isEmailPasswordSignupEnabled(): boolean {
  if (isAuthPasswordlessModeEnabled()) return false
  return readServerFlag('AUTH_EMAIL_PASSWORD_SIGNUP')
}

export function isPasskeySignupEnabled(): boolean {
  return readServerFlag('AUTH_PASSKEY_SIGNUP')
}

export function isEmailPasswordSigninEnabled(): boolean {
  return !isAuthPasswordlessModeEnabled()
}

export function getAuthMethodPolicy() {
  return {
    emailPasswordSignup: isEmailPasswordSignupEnabled(),
    emailPasswordSignin: isEmailPasswordSigninEnabled(),
    passkeySignup: isPasskeySignupEnabled(),
    passwordless: isAuthPasswordlessModeEnabled(),
  }
}
