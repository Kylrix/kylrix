import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { passkey } from '@better-auth/passkey'
import { username } from 'better-auth/plugins'
import { db, schema } from './db/client'

const isProduction = process.env.NODE_ENV === 'production'

const baseURL = isProduction
  ? process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://www.kylrix.space'
  : process.env.KYLRIX_AUTH_BASE_URL || 'http://localhost:3005'

const secret = process.env.BETTER_AUTH_SECRET
if (!secret) {
  throw new Error('BETTER_AUTH_SECRET is not configured')
}

export const auth = betterAuth({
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
    },
  }),
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 32,
    }),
    passkey({
      rpName: 'Kylrix',
    }),
  ],
})
