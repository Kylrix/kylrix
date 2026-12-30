import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { apiKey } from '@better-auth/api-key'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { oauthProvider } from '@better-auth/oauth-provider'
import { passkey } from '@better-auth/passkey'
import { bearer, emailOTP, jwt, multiSession, twoFactor, username } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import { db, schema } from './db/client'
import {
  GEMINI_COMPATIBILITY_SCOPES,
  PAT_SCOPES,
} from './scopes'
import {
  ACCOUNT_PASSWORD_MIN_LENGTH,
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSignupEnabled,
} from './auth-policy'
import { appUrl, sendLoopsEmail } from './email'
import type { LoopsEmailTemplate } from './email'
import { parsePasskeyMeta, resolvePasskeyRpId } from '../lib/passkey-webauthn-options'
import {
  cloudOriginsForDeployment,
  configuredPublicOrigin,
  isSelfHostedDeployment,
} from '../lib/deployment-mode'
import { isUserLocked } from './account-lock-store'
import { syncUserImageForUser } from './avatars'
import { isAuthorizeGateFresh } from './authorize-gate-store'
import { assignUsernameForNewUser, ensureUsernameSchema } from './usernames'
import { isGoArchEnabled } from './go-arch'

// This module leaks into the browser graph through server modules that also
// export plain helpers. Nothing in it may touch `process` during a client
// import, or hydration dies before the first click handler attaches.
const isBrowser = typeof window !== 'undefined'
const isProduction = !isBrowser && process.env.NODE_ENV === 'production'

export const authBaseURL = isBrowser
  ? ''
  : isProduction
    ? process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || configuredPublicOrigin()
    : process.env.KYLRIX_AUTH_BASE_URL || 'http://localhost:3005'

const baseURL = authBaseURL

export const KYLRIX_OAUTH_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'phone',
  ...PAT_SCOPES,
  ...GEMINI_COMPATIBILITY_SCOPES,
] as const

const MCP_RESOURCE_PATHS = ['/mcp', '/api/v1/mcp', '/api/mcp'] as const

type OtpDeliveryChannel = 'telegram' | 'email' | 'auto'

function readHeader(headers: unknown, name: string): string {
  if (!headers) return ''
  const headerBag = headers as { get?: (key: string) => string | null }
  if (typeof headerBag.get === 'function') {
    return headerBag.get(name) || ''
  }
  const value = (headers as Record<string, unknown>)[name]
  return typeof value === 'string' ? value : ''
}

function readOtpChannel(ctx?: {
  headers?: unknown
  request?: { headers?: Headers }
  getHeader?: (name: string) => string | null
}): OtpDeliveryChannel {
  try {
    let raw = ''
    try {
      raw = ctx?.getHeader?.('x-kylrix-otp-channel') || ''
    } catch {}
    if (!raw) {
      raw = readHeader(ctx?.headers, 'x-kylrix-otp-channel')
    }
    if (!raw) {
      raw = readHeader(ctx?.request?.headers, 'x-kylrix-otp-channel')
    }
    const value = raw.trim().toLowerCase()
    if (value === 'email' || value === 'telegram') return value
    return 'auto'
  } catch {
    return 'auto'
  }
}

type OtpEmailKind = 'login' | 'passwordReset' | 'twoFactor'

const OTP_EMAIL_COPY: Record<
  OtpEmailKind,
  {
    template: LoopsEmailTemplate
    subject: string
    eyebrow: string
    title: string
    previewText: string
    body: string
    codeLabel: string
    expiryNote: string
    ctaText: string
    ctaPath: string
    footerLabel: string
  }
> = {
  login: {
    template: 'loginCode',
    subject: 'Your Kylrix login code',
    eyebrow: 'KYLRIX · LOGIN CODE',
    title: 'Your Kylrix login code',
    previewText: 'Use this one-time code to sign in to Kylrix.',
    body: 'Enter this one-time code to finish signing in to Kylrix.',
    codeLabel: 'LOGIN CODE',
    expiryNote: 'This code expires in 5 minutes. If you did not request it, ignore this message.',
    ctaText: 'Open Kylrix sign in',
    ctaPath: '/login',
    footerLabel:
      'Kylrix will never ask you for this code. If you did not request it, you can safely ignore this message.',
  },
  passwordReset: {
    template: 'passwordReset',
    subject: 'Your Kylrix password reset code',
    eyebrow: 'KYLRIX · PASSWORD RESET',
    title: 'Reset your Kylrix password',
    previewText: 'Use this one-time code to reset your Kylrix password.',
    body: 'Enter this one-time code to reset your Kylrix password.',
    codeLabel: 'RESET CODE',
    expiryNote:
      'This code expires in 5 minutes. If you did not request a password reset, ignore this message and review your account security.',
    ctaText: 'Return to sign in',
    ctaPath: '/login',
    footerLabel:
      'If you did not request a password reset, ignore this message and review your account security.',
  },
  twoFactor: {
    template: 'twoFactor',
    subject: 'Your Kylrix two-factor code',
    eyebrow: 'KYLRIX · TWO-FACTOR',
    title: 'Your Kylrix two-factor code',
    previewText: 'Use this one-time code to complete two-factor verification.',
    body: 'Enter this one-time code to complete two-factor verification.',
    codeLabel: 'TWO-FACTOR CODE',
    expiryNote:
      'This code expires in 5 minutes. If you did not request two-factor verification, ignore this message and review your security settings.',
    ctaText: 'Review security settings',
    ctaPath: '/settings?tab=security',
    footerLabel:
      'Kylrix will never ask you for this code. If you did not request it, review your security settings.',
  },
}

async function sendOtpEmail(
  email: string,
  otp: string,
  kind: OtpEmailKind,
  recipientName?: string,
): Promise<boolean> {
  const copy = OTP_EMAIL_COPY[kind]
  try {
    const result = await sendLoopsEmail({
      to: email,
      template: copy.template,
      subject: copy.subject,
      eyebrow: copy.eyebrow,
      title: copy.title,
      previewText: copy.previewText,
      body: copy.body,
      code: otp,
      codeLabel: copy.codeLabel,
      expiryNote: copy.expiryNote,
      ctaText: copy.ctaText,
      ctaUrl: appUrl(copy.ctaPath),
      footerLabel: copy.footerLabel,
      recipientName,
    })
    if (!result.success) {
      console.warn('[Auth] OTP email delivery failed:', result.error)
    }
    return result.success
  } catch (error) {
    console.warn('[Auth] OTP email delivery error:', error instanceof Error ? error.message : error)
    return false
  }
}

async function sendOtpToTelegram(userId: string, otp: string, label: string): Promise<boolean> {
  const { sendTelegramLoginCode } = await import('./telegram-login.server')
  return sendTelegramLoginCode(userId, otp, label)
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return {}
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return {}
    }
    return {}
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) }
  }
  return {}
}

async function syncAvatarAfterAccountChange(
  account: { userId?: unknown } | null | undefined,
): Promise<void> {
  const userId = typeof account?.userId === 'string' ? account.userId.trim() : ''
  if (userId) await syncUserImageForUser(userId)
}

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) {
    throw new Error('BETTER_AUTH_SECRET is not configured')
  }
  const neutralOrigins = [
    baseURL,
    ...cloudOriginsForDeployment(),
    ...(!isProduction ? ['http://localhost:3005', 'http://127.0.0.1:3005'] : []),
    process.env.NEXT_PUBLIC_APP_URI || '',
    process.env.APP_URL || '',
  ]
  const trustedOrigins = Array.from(new Set(neutralOrigins.filter(Boolean)))
  const oauthResourceOrigins = Array.from(
    new Set(
      [
        ...neutralOrigins,
      ]
        .map((origin) => {
          try {
            return new URL(origin).origin
          } catch {
            return ''
          }
        })
        .filter(Boolean),
    ),
  )
  const mcpResourceIdentifiers = oauthResourceOrigins.flatMap((origin) =>
    MCP_RESOURCE_PATHS.map((path) => `${origin}${path}`),
  )
  let passkeyRpID = 'localhost'
  try {
    passkeyRpID = resolvePasskeyRpId(new URL(baseURL).hostname)
  } catch {
    /* keep localhost default */
  }
  const passkeyOrigins = Array.from(
    new Set([
      ...trustedOrigins
        .map((origin) => {
          try {
            return new URL(origin).origin
          } catch {
            return ''
          }
        })
        .filter(Boolean),
      ...(!isSelfHostedDeployment() && passkeyRpID === 'kylrix.tech'
        ? ['https://kylrix.tech']
        : !isSelfHostedDeployment() && passkeyRpID === 'kylrix.space'
          ? ['https://kylrix.space', 'https://www.kylrix.space']
          : []),
    ]),
  )
  return betterAuth({
    appName: 'Kylrix',
    baseURL,
    secret,
    trustedOrigins,
    emailAndPassword: {
      enabled: !isAuthPasswordlessModeEnabled(),
      disableSignUp: !isEmailPasswordSignupEnabled(),
      minPasswordLength: ACCOUNT_PASSWORD_MIN_LENGTH,
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google', 'github'],
      },
    },
    socialProviders: {
      ...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
        ? {
            github: {
              clientId: process.env.GITHUB_CLIENT_ID,
              clientSecret: process.env.GITHUB_CLIENT_SECRET,
            },
          }
        : {}),
      ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
    },
    databaseHooks: {
      session: {
        create: {
          async before(session) {
            const userId = (session as { userId?: string }).userId
            if (userId && (await isUserLocked(userId))) {
              return false
            }
          },
        },
      },
      account: {
        create: {
          async after(account) {
            await syncAvatarAfterAccountChange(account)
          },
        },
        update: {
          async after(account) {
            await syncAvatarAfterAccountChange(account)
          },
        },
        delete: {
          async after(account) {
            await syncAvatarAfterAccountChange(account)
          },
        },
      },
      user: {
        create: {
          async before(user) {
            const data = user as Record<string, unknown>
            const verified =
              data.emailVerified === true ||
              data.emailVerified === 1 ||
              data.emailVerified === 'true'
            if (!verified) {
              return {
                data: {
                  ...data,
                  username: null,
                  displayUsername: null,
                },
              }
            }
            const existingUsername =
              typeof data.username === 'string' ? data.username.trim() : ''
            if (existingUsername) {
              await ensureUsernameSchema()
              const existingDisplay =
                typeof data.displayUsername === 'string' && data.displayUsername.trim()
                  ? data.displayUsername
                  : existingUsername
              return {
                data: {
                  ...data,
                  username: existingUsername,
                  displayUsername: existingDisplay,
                },
              }
            }
            const assigned = await assignUsernameForNewUser(data)
            return {
              data: {
                ...data,
                username: assigned.username,
                displayUsername: assigned.displayUsername,
              },
            }
          },
        },
      },
    },
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        passkey: schema.passkey,
        twoFactor: schema.twoFactor,
        jwks: schema.jwks,
        oauthClient: schema.oauthClient,
        oauthResource: schema.oauthResource,
        oauthClientResource: schema.oauthClientResource,
        oauthRefreshToken: schema.oauthRefreshToken,
        oauthAccessToken: schema.oauthAccessToken,
        oauthConsent: schema.oauthConsent,
        oauthClientAssertion: schema.oauthClientAssertion,
        apikey: schema.apiKeys,
      },
    }),
    plugins: [
      emailOTP({
        async sendVerificationOTP({ email, otp, type }, ctx) {
          const channel = readOtpChannel(ctx)
          const cleanEmail = email.trim().toLowerCase()

          let userId: string | undefined
          let userName: string | undefined
          try {
            const rows = await db
              .select({ id: schema.user.id, name: schema.user.name })
              .from(schema.user)
              .where(eq(schema.user.email, cleanEmail))
              .limit(1)
            userId = rows[0]?.id
            userName = rows[0]?.name || undefined
          } catch {}

          if (userId && type !== 'sign-in' && (await isUserLocked(userId))) {
            throw new APIError(403, {
              message: 'This account is locked. Unlock it from the recovery screen before changing account settings.',
            })
          }

          const kind: OtpEmailKind =
            type === 'forget-password' ? 'passwordReset' : 'login'

          if (channel !== 'email' && userId) {
            const telegramDelivered = await sendOtpToTelegram(
              userId,
              otp,
              kind === 'passwordReset' ? 'Kylrix password reset code' : 'Kylrix login code',
            ).catch(() => false)
            if (telegramDelivered) return
            if (channel === 'telegram') {
              throw new APIError(400, {
                message:
                  'Telegram sign-in is not connected for this account. Link Telegram in Settings → Notifications or use email.',
              })
            }
          }

          if (channel === 'telegram' && !userId) {
            throw new APIError(400, {
              message:
                'No Kylrix account was found for that email address. Check the address or sign in with email.',
            })
          }

          const sent = await sendOtpEmail(cleanEmail, otp, kind, userName)
          if (!sent) {
            throw new APIError(500, {
              message: 'We could not send your email code. Please try again in a moment.',
            })
          }
        },
      }),
      twoFactor({
        issuer: 'Kylrix',
        allowPasswordless: true,
        otpOptions: {
          async sendOTP({ user, otp }, ctx) {
            const channel = readOtpChannel(ctx)
            const telegramDelivered =
              channel !== 'email'
                ? await sendOtpToTelegram(user.id, otp, 'Kylrix two-factor code').catch(() => false)
                : false
            if (telegramDelivered) return
            const sent = await sendOtpEmail(
              user.email,
              otp,
              'twoFactor',
              user.name || undefined,
            )
            if (!sent) {
              throw new APIError(500, {
                message: 'We could not send your two-factor code. Please try again.',
              })
            }
          },
        },
      }),
      bearer(),
      multiSession({ maximumSessions: 5 }),
      apiKey({
        enableMetadata: true,
        maximumNameLength: 160,
        maximumPrefixLength: 40,
        defaultPrefix: 'kyl_pat_',
        defaultKeyLength: 32,
        startingCharactersConfig: { shouldStore: true, charactersLength: 20 },
        keyExpiration: {
          defaultExpiresIn: null,
          disableCustomExpiresTime: false,
          minExpiresIn: 0,
          maxExpiresIn: 3650,
        },
        rateLimit: {
          enabled: false,
          timeWindow: 60_000,
          maxRequests: 3000,
        },
        customKeyGenerator: ({ prefix }) => {
          const bytes = crypto.getRandomValues(new Uint8Array(24))
          let binary = ''
          for (const byte of bytes) binary += String.fromCharCode(byte)
          const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
          return `${prefix || 'kyl_pat_'}${encoded}`
        },
      }),
      jwt({ jwt: { issuer: baseURL } }),
      username({
        minUsernameLength: 3,
        maxUsernameLength: 32,
      }),
      passkey({
        rpName: 'Kylrix',
        rpID: passkeyRpID,
        origin: passkeyOrigins,
        authentication: {
          async afterVerification({ verification, clientData }) {
            let denied = false
            try {
              const info = verification.authenticationInfo as unknown as {
                credentialID?: string
                newCounter?: number
              }
              const credentialId =
                typeof info.credentialID === 'string' && info.credentialID
                  ? info.credentialID
                  : typeof clientData.id === 'string'
                    ? clientData.id
                    : ''
              const newCounter = Number(info.newCounter) || 0
              if (!credentialId) return
              const rows = await db
                .select({
                  id: schema.keychain.id,
                  account: schema.keychain.account,
                  metadata: schema.keychain.metadata,
                  nonce: schema.keychain.nonce,
                })
                .from(schema.keychain)
                .where(eq(schema.keychain.type, 'passkey'))
              for (const row of rows) {
                const parsed = parsePasskeyMeta(row)
                if (parsed.credentialId !== credentialId) continue
                if (!parsed.authPasskey) {
                  denied = true
                  break
                }
                const rawMeta = parseJsonObject(row.metadata)
                const params = parseJsonObject(rawMeta.params ?? row.nonce ?? null)
                params.counter = newCounter
                const paramsJson = JSON.stringify(params)
                await db
                  .update(schema.keychain)
                  .set({
                    nonce: paramsJson,
                    metadata: JSON.stringify({
                      ...rawMeta,
                      counter: newCounter,
                      params: paramsJson,
                    }),
                    updatedAt: new Date().toISOString(),
                  })
                  .where(eq(schema.keychain.id, row.id))
              }
            } catch (error) {
              console.warn(
                '[auth] Failed to sync passkey unlock counter:',
                error instanceof Error ? error.message : error,
              )
            }
            if (denied) {
              throw new Error('Passkey login is disabled for this credential')
            }
          },
        },
      }),
      oauthProvider({
        loginPage: '/login',
        consentPage: '/oauth/consent',
        scopes: [...KYLRIX_OAUTH_SCOPES],
        resources: mcpResourceIdentifiers,
        resourceSeedMode: 'merge',
        resourceSeedScope: 'process',
        enforcePerClientResources: false,
        clientRegistrationDefaultResources: mcpResourceIdentifiers,
        clientRegistrationAllowedResources: mcpResourceIdentifiers,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationRequirePKCE: true,
        clientRegistrationDefaultApplicationType: 'infer',
        refreshTokenReuseInterval: 30,
        postLogin: {
          page: '/oauth/consent',
          consentReferenceId: () => undefined,
          shouldRedirect: async ({ user, session }) => {
            const userId = user.id
            const sessionId = session.id
            if (!userId || !sessionId) return false
            return !(await isAuthorizeGateFresh(userId, sessionId))
          },
        },
      }),
    ],
  })
}

const rawAuthInstance = isBrowser || isGoArchEnabled() ? null : createAuth()

export const rawAuth = isBrowser
  ? (null as unknown as ReturnType<typeof createAuth>)
  : rawAuthInstance

type AuthApi = ReturnType<typeof createAuth>['api']

function lockedError(): APIError {
  return new APIError(403, {
    message: 'This account is locked. Unlock it before continuing.',
  })
}

function wrapAuthApi(api: AuthApi): AuthApi {
  return new Proxy(api, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target)
      if (prop === 'getSession') {
        return async (options?: unknown) => {
          const session = await (value as (input?: unknown) => Promise<unknown>).call(target, options)
          const userId = (session as { user?: { id?: string } } | null)?.user?.id
          if (userId && (await isUserLocked(userId))) return null
          return session
        }
      }
      if (typeof value !== 'function') return value
      return async (...args: unknown[]) => {
        const input = args[0] as { headers?: unknown } | undefined
        if (input && typeof input === 'object' && input.headers) {
          const session = await (target.getSession as (i?: unknown) => Promise<unknown>)({
            headers: input.headers,
          })
          const userId = (session as { user?: { id?: string } } | null)?.user?.id
          if (userId && (await isUserLocked(userId))) throw lockedError()
        }
        return value.apply(target, args)
      }
    },
  })
}

function wrapAuth<T extends ReturnType<typeof createAuth>>(instance: T): T {
  return new Proxy(instance, {
    get(target, prop) {
      if (prop === 'api') return wrapAuthApi(target.api)
      const value = Reflect.get(target, prop, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

export const auth = rawAuthInstance
  ? wrapAuth(rawAuthInstance)
  : (null as unknown as ReturnType<typeof createAuth>)
