import { eq } from 'drizzle-orm'
import { auth } from './auth'
import {
  ACCOUNT_PASSWORD_MIN_LENGTH,
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSigninEnabled,
} from './auth-policy'
import { ActorAuthError } from './actor-auth'
import { isUserLocked } from './account-lock-store'
import { db } from './db/client'
import { user } from './db/schema'

const MAX_PASSWORD_LENGTH = 200

type PasswordAuthContext = {
  password: {
    hash: (password: string) => Promise<string>
    verify: (input: { hash: string; password: string }) => Promise<boolean>
  }
  internalAdapter: {
    findCredentialAccount: (
      userId: string,
    ) => Promise<{ id: string; password?: string | null } | null>
    linkAccount: (account: Record<string, unknown>) => Promise<unknown>
    updateAccount: (id: string, data: Record<string, unknown>) => Promise<unknown>
  }
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export async function setActorAccountPassword(
  userId: string,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (isAuthPasswordlessModeEnabled() || !isEmailPasswordSigninEnabled()) {
    throw new ActorAuthError(
      'Email/password sign-in is disabled on this deployment.',
      403,
      'email_password_disabled',
    )
  }

  const newPassword =
    readString(input.newPassword) ||
    readString(input.new_password) ||
    readString(input.password)
  const currentPassword =
    readString(input.currentPassword) || readString(input.current_password)
  if (newPassword.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
    throw new ActorAuthError(
      `Password must be at least ${ACCOUNT_PASSWORD_MIN_LENGTH} characters.`,
      400,
      'weak_password',
    )
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    throw new ActorAuthError(
      `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`,
      400,
      'invalid_password',
    )
  }

  const row = (
    await db
      .select({
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (!row) throw new ActorAuthError('Account not found.', 404, 'account_not_found')
  const email = row.email.trim().toLowerCase()
  if (!row.emailVerified || email.endsWith('@unverified.kylrix.local')) {
    throw new ActorAuthError(
      'Verify a real email address before setting an account password. Use POST /api/v1/auth/email/send then /auth/email/verify, or sign up/sign in with POST /api/v1/auth/otp/send then /auth/otp/verify.',
      403,
      'email_verification_required',
    )
  }
  if (await isUserLocked(userId)) {
    throw new ActorAuthError(
      'This account is locked. Unlock it before changing the password.',
      423,
      'account_locked',
    )
  }

  const ctx = (await auth.$context) as unknown as PasswordAuthContext
  const account = await ctx.internalAdapter.findCredentialAccount(userId)
  if (account?.password && !account.password.startsWith('!')) {
    if (!currentPassword) {
      throw new ActorAuthError(
        'An account password is already set. Provide currentPassword to change it.',
        400,
        'current_password_required',
      )
    }
    const valid = await ctx.password.verify({
      hash: account.password,
      password: currentPassword,
    }).catch(() => false)
    if (!valid) {
      throw new ActorAuthError('Current password is incorrect.', 401, 'invalid_current_password')
    }
  }

  const passwordHash = await ctx.password.hash(newPassword)
  if (!account) {
    await ctx.internalAdapter.linkAccount({
      userId,
      providerId: 'credential',
      accountId: userId,
      password: passwordHash,
    })
  } else {
    await ctx.internalAdapter.updateAccount(account.id, { password: passwordHash })
  }

  return {
    ok: true,
    accountId: userId,
    email,
    passwordSet: true,
    minPasswordLength: ACCOUNT_PASSWORD_MIN_LENGTH,
    hint: 'Sign in with POST /api/v1/auth/signin (or MCP sign_in_actor) using this email and password. Existing bearer tokens remain valid.',
  }
}
