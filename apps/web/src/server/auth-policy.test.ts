import { afterEach, describe, expect, it } from 'vitest'
import {
  ACCOUNT_PASSWORD_MIN_LENGTH,
  getAuthMethodPolicy,
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSigninEnabled,
  isEmailPasswordSignupEnabled,
  isPasskeySignupEnabled,
} from './auth-policy'

const keys = [
  'AUTH_PASSWORDLESS_MODE',
  'AUTH_EMAIL_PASSWORD_SIGNUP',
  'AUTH_PASSKEY_SIGNUP',
  'SELFHOSTED',
  'SELFHOST_MODE',
]
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
})

describe('auth policy', () => {
  it('defaults cloud auth methods to passwordless signin, no signup', () => {
    for (const key of keys) delete process.env[key]
    expect(ACCOUNT_PASSWORD_MIN_LENGTH).toBe(16)
    expect(isAuthPasswordlessModeEnabled()).toBe(false)
    expect(isEmailPasswordSignupEnabled()).toBe(false)
    expect(isEmailPasswordSigninEnabled()).toBe(true)
    expect(isPasskeySignupEnabled()).toBe(false)
    expect(getAuthMethodPolicy()).toEqual({
      emailPasswordSignup: false,
      emailPasswordSignin: true,
      passkeySignup: false,
      passwordless: false,
    })
  })

  it('enables email/password signup by default on self-hosted installs', () => {
    for (const key of keys) delete process.env[key]
    process.env.SELFHOSTED = 'true'
    expect(isEmailPasswordSignupEnabled()).toBe(true)
    process.env.SELFHOST_MODE = '1'
    delete process.env.SELFHOSTED
    expect(isEmailPasswordSignupEnabled()).toBe(true)
  })

  it('ignores falsy flag values and supports explicit truthy values', () => {
    for (const key of keys) delete process.env[key]
    process.env.AUTH_EMAIL_PASSWORD_SIGNUP = 'off'
    expect(isEmailPasswordSignupEnabled()).toBe(false)
    for (const value of ['true', '1', 'yes', 'on', ' TRUE ']) {
      process.env.AUTH_PASSKEY_SIGNUP = value
      expect(isPasskeySignupEnabled()).toBe(true)
    }
    process.env.AUTH_EMAIL_PASSWORD_SIGNUP = 'yes'
    expect(isEmailPasswordSignupEnabled()).toBe(true)
  })

  it('passwordless mode disables password signup and signin', () => {
    for (const key of keys) delete process.env[key]
    process.env.AUTH_PASSWORDLESS_MODE = 'true'
    process.env.AUTH_EMAIL_PASSWORD_SIGNUP = 'true'
    expect(isAuthPasswordlessModeEnabled()).toBe(true)
    expect(isEmailPasswordSignupEnabled()).toBe(false)
    expect(isEmailPasswordSigninEnabled()).toBe(false)
    expect(getAuthMethodPolicy()).toMatchObject({ passwordless: true, emailPasswordSignin: false })
  })
})
