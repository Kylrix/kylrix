import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { oauthProvider } from '@better-auth/oauth-provider'
import { passkey } from '@better-auth/passkey'
import { bearer, genericOAuth, jwt, username } from 'better-auth/plugins'
import { agentid } from '@agentmail/agentid-better-auth'
import { db, schema } from './db/client'
import { PAT_SCOPES } from './scopes'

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
      enabled: true,
      minPasswordLength: 8,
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
