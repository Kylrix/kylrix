import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { oauthProvider } from '@better-auth/oauth-provider'
import { passkey } from '@better-auth/passkey'
import { bearer, emailOTP, genericOAuth, jwt, username } from 'better-auth/plugins'
import { agentid } from '@agentmail/agentid-better-auth'
import { eq } from 'drizzle-orm'
import { db, schema } from './db/client'
import { PAT_SCOPES } from './scopes'
import {
  ACCOUNT_PASSWORD_MIN_LENGTH,
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSignupEnabled,
} from './auth-policy'
import { sendMailerooEmail } from './email'

// This module leaks into the browser graph through server modules that also
// export plain helpers. Nothing in it may touch `process` during a client
// import, or hydration dies before the first click handler attaches.
const isBrowser = typeof window !== 'undefined'
const isProduction = !isBrowser && process.env.NODE_ENV === 'production'

export const authBaseURL = isBrowser
  ? ''
  : isProduction
    ? process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://www.kylrix.space'
    : process.env.KYLRIX_AUTH_BASE_URL || 'http://localhost:3005'

const baseURL = authBaseURL

export const KYLRIX_OAUTH_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'phone',
  ...PAT_SCOPES,
] as const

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

async function sendOtpEmail(email: string, otp: string, label: string): Promise<boolean> {
  try {
    const result = await sendMailerooEmail({
      to: email,
      subject: label,
      html: `<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111;line-height:1.6;max-width:480px">
  <p style="margin:0 0 12px">Your Kylrix code is:</p>
  <p style="margin:0 0 16px;font-size:30px;font-weight:700;letter-spacing:8px;color:#111">${otp}</p>
  <p style="margin:0;color:#555">It expires in 5 minutes. If you did not request it, ignore this message.</p>
</div>`,
      text: `Your Kylrix code is ${otp}. It expires in 5 minutes.\n\nIf you did not request it, ignore this message.`,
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
  const { dispatchTelegramNotification } = await import('./telegram')
  const text = `🔐 <b>${label}</b>\n\nYour one-time code is <code>${otp}</code>\n\nIt expires in 5 minutes. Never share it with anyone.`
  return dispatchTelegramNotification(userId, text, { notificationType: 'standard', title: label })
}

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) {
    throw new Error('BETTER_AUTH_SECRET is not configured')
  }
  return betterAuth({
    appName: 'Kylrix',
    baseURL,
    secret,
    trustedOrigins: Array.from(
      new Set([
        baseURL,
        'http://localhost:3005',
        'http://127.0.0.1:3005',
        process.env.NEXT_PUBLIC_APP_URI || '',
      ].filter(Boolean)),
    ),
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
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        passkey: schema.passkey,
        jwks: schema.jwks,
        oauthClient: schema.oauthClient,
        oauthResource: schema.oauthResource,
        oauthClientResource: schema.oauthClientResource,
        oauthRefreshToken: schema.oauthRefreshToken,
        oauthAccessToken: schema.oauthAccessToken,
        oauthConsent: schema.oauthConsent,
        oauthClientAssertion: schema.oauthClientAssertion,
      },
    }),
    plugins: [
      emailOTP({
        async sendVerificationOTP({ email, otp, type }, ctx) {
          const channel = readOtpChannel(ctx)
          const cleanEmail = email.trim().toLowerCase()

          let userId: string | undefined
          try {
            const rows = await db
              .select({ id: schema.user.id })
              .from(schema.user)
              .where(eq(schema.user.email, cleanEmail))
              .limit(1)
            userId = rows[0]?.id
          } catch {}

          if (channel !== 'email' && userId) {
            const telegramDelivered = await sendOtpToTelegram(
              userId,
              otp,
              type === 'forget-password' ? 'Kylrix password reset code' : 'Kylrix login code',
            ).catch(() => false)
            if (telegramDelivered) return
          }

          if (channel === 'telegram' && !userId) return

          await sendOtpEmail(
            cleanEmail,
            otp,
            type === 'forget-password'
              ? 'Your Kylrix password reset code'
              : 'Your Kylrix login code',
          )
        },
      }),
      bearer(),
      ...(process.env.AGENTID_CLIENT_ID && process.env.AGENTID_CLIENT_SECRET
        ? [
            genericOAuth({
              config: [
                agentid({
                  clientId: process.env.AGENTID_CLIENT_ID,
                  clientSecret: process.env.AGENTID_CLIENT_SECRET,
                }),
              ],
            }),
          ]
        : []),
      jwt({ jwt: { issuer: baseURL } }),
      username({
        minUsernameLength: 3,
        maxUsernameLength: 32,
      }),
      passkey({
        rpName: 'Kylrix',
      }),
      oauthProvider({
        loginPage: '/app',
        consentPage: '/oauth/consent',
        scopes: [...KYLRIX_OAUTH_SCOPES],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationRequirePKCE: true,
        clientRegistrationDefaultApplicationType: 'infer',
      }),
    ],
  })
}

export const auth = isBrowser
  ? (null as unknown as ReturnType<typeof createAuth>)
  : createAuth()
