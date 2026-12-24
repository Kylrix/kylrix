// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthMethods: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
}))

vi.mock('../../lib/auth-client', () => ({
  authClient: {
    signIn: {
      social: vi.fn(),
      passkey: vi.fn(),
      emailOtp: vi.fn(),
      email: vi.fn(),
    },
    emailOtp: { sendVerificationOtp: vi.fn() },
  },
}))

vi.mock('../../lib/webauthn-utils', () => ({
  performNativePasskeyAuthentication: vi.fn(),
}))

vi.mock('../../lib/multi-account', () => ({
  clearAccountTransitionPending: vi.fn(),
  markAccountTransitionPending: vi.fn(),
}))

vi.mock('../../server/auth-methods', () => ({
  getAuthMethods: mocks.getAuthMethods,
}))

vi.mock('../../server/auth-status', () => ({
  checkEmailAuthStatus: vi.fn(),
}))

vi.mock('../../server/passkeys', () => ({
  getPasskeyLoginOptions: vi.fn(),
  getPasskeyLoginStrategy: vi.fn(),
  verifyPasskeyLogin: vi.fn(),
}))

import { AuthForm } from './AuthForm'

async function flush() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.getAuthMethods.mockResolvedValue({ google: false, github: false })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AuthForm regressions', () => {
  it('ignores malformed auth method payloads', async () => {
    for (const payload of [undefined, 'bad', {}]) {
      mocks.getAuthMethods.mockResolvedValueOnce(payload)
      const view = render(<AuthForm step="initial" onStepChange={() => {}} />)
      await flush()
      expect(screen.queryByRole('button', { name: /Continue with Google/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Continue with GitHub/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Continue with Email/ })).toBeInTheDocument()
      view.unmount()
    }
  })
})
