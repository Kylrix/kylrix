import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { emailOTP, bearer, jwt, multiSession, lastLoginMethod, twoFactor, username, genericOAuth } from 'better-auth/plugins';
import { passkey } from '@better-auth/passkey';
import { oauthProvider } from '@better-auth/oauth-provider';
import { agentid } from '@agentmail/agentid-better-auth';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { BETTER_AUTH_BASE_URL } from '@/lib/auth/base-url';
import { getProductName } from '@/lib/config/product';
import {
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSignupEnabled,
} from '@/lib/config/auth-methods';
import { createAuthMiddleware, getSessionFromCtx, APIError } from 'better-auth/api';
import { KYLRIX_OAUTH_SCOPES } from '@/lib/auth/oauth-scopes';
import { ACCOUNT_PASSWORD_MIN_LENGTH, validateAccountPassword } from '@/lib/security/password-policy';

export { KYLRIX_OAUTH_SCOPES } from '@/lib/auth/oauth-scopes';

type OtpDeliveryChannel = 'telegram' | 'email' | 'auto';

// Better Auth enforces length natively; identity-similarity rules need a hook.
const PASSWORD_SETTING_PATHS = new Set([
  '/sign-up/email',
  '/change-password',
  '/set-password',
  '/reset-password',
]);

async function enforcePasswordSimilarity(ctx: any): Promise<void> {
  const path = String(ctx?.path || '').toLowerCase();
  if (!PASSWORD_SETTING_PATHS.has(path) && !path.endsWith('/reset-password')) return;

  const body = (ctx?.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
  const password =
    typeof body.password === 'string'
      ? body.password
      : typeof body.newPassword === 'string'
        ? body.newPassword
        : '';
  if (!password) return;

  let email = typeof body.email === 'string' ? body.email : '';
  let name = typeof body.name === 'string' ? body.name : '';
  let username = typeof body.username === 'string' ? body.username : '';

  if (!email) {
    try {
      const session = await getSessionFromCtx(ctx);
      const sessionUser = session?.user as Record<string, unknown> | undefined;
      email = email || (typeof sessionUser?.email === 'string' ? sessionUser.email : '');
      name = name || (typeof sessionUser?.name === 'string' ? sessionUser.name : '');
      username = username || (typeof sessionUser?.username === 'string' ? sessionUser.username : '');
    } catch {}
  }

  const problem = validateAccountPassword(password, { email, name, username });
  if (problem) throw new APIError('BAD_REQUEST', { message: problem });
}

function readHeader(headers: unknown, name: string): string {
  if (!headers) return '';
  const headerBag = headers as { get?: (key: string) => string | null };
  if (typeof headerBag.get === 'function') {
    return headerBag.get(name) || '';
  }
  const value = (headers as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : '';
}

function readOtpChannel(ctx?: {
  headers?: unknown;
  request?: { headers?: Headers };
  getHeader?: (name: string) => string | null;
}): OtpDeliveryChannel {
  try {
    let raw = '';
    try {
      raw = ctx?.getHeader?.('x-kylrix-otp-channel') || '';
    } catch {}
    if (!raw) {
      raw = readHeader(ctx?.headers, 'x-kylrix-otp-channel');
    }
    if (!raw) {
      raw = readHeader(ctx?.request?.headers, 'x-kylrix-otp-channel');
    }
    const value = raw.trim().toLowerCase();
    if (value === 'email' || value === 'telegram') return value;
    return 'auto';
  } catch {
    return 'auto';
  }
}

async function sendOtpEmail(email: string, otp: string, label: string): Promise<boolean> {
  const productName = getProductName();
  try {
    const { sendMailerooEmail } = await import('@/lib/email/maileroo');
    const result = await sendMailerooEmail({
      to: email,
      subject: label,
      html: `<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111;line-height:1.6;max-width:480px">
  <p style="margin:0 0 12px">Your ${productName} code is:</p>
  <p style="margin:0 0 16px;font-size:30px;font-weight:700;letter-spacing:8px;color:#111">${otp}</p>
  <p style="margin:0;color:#555">It expires in 5 minutes. If you did not request it, ignore this message.</p>
</div>`,
      text: `Your ${productName} code is ${otp}. It expires in 5 minutes.\n\nIf you did not request it, ignore this message.`,
    });
    if (!result.success) {
      console.warn('[Auth] OTP email delivery failed:', result.error);
    }
    return result.success;
  } catch (error: any) {
    console.warn('[Auth] OTP email delivery error:', error?.message || error);
    return false;
  }
}

async function sendOtpToTelegram(userId: string, otp: string, label: string): Promise<boolean> {
  const { dispatchTelegramNotification } = await import('@/lib/services/internal/telegram-dispatch');
  const text = `🔐 <b>${label}</b>\n\nYour one-time code is <code>${otp}</code>\n\nIt expires in 5 minutes. Never share it with anyone.`;
  return dispatchTelegramNotification(userId, text, { notificationType: 'standard', title: label });
}

export const auth = betterAuth({
  appName: getProductName(),
  emailAndPassword: {
    enabled: !isAuthPasswordlessModeEnabled(),
    disableSignUp: !isEmailPasswordSignupEnabled(),
    // The self-provisioned vault master password is the account password.
    minPasswordLength: ACCOUNT_PASSWORD_MIN_LENGTH,
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ['google', 'github'],
    },
  },
  database: drizzleAdapter(db, {
    provider: 'sqlite',
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      twoFactor: schema.twoFactor,
      passkey: schema.passkey,
      apikey: schema.apikey,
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
  secret: (() => {
    const DEV_FALLBACK = 'kylrix_default_dev_secret_must_be_32_chars_long_min';
    const configured = process.env.BETTER_AUTH_SECRET?.trim();
    if (process.env.NODE_ENV === 'production') {
      // A missing, weak, or well-known secret allows session/cookie forgery.
      if (!configured) {
        throw new Error('BETTER_AUTH_SECRET must be configured in production');
      }
      if (configured.length < 32 || configured === DEV_FALLBACK) {
        throw new Error('BETTER_AUTH_SECRET must be at least 32 random characters in production');
      }
      return configured;
    }
    return configured || DEV_FALLBACK;
  })(),
  baseURL: BETTER_AUTH_BASE_URL,
  trustedOrigins: Array.from(new Set([
    BETTER_AUTH_BASE_URL,
    process.env.APP_URL || '',
    process.env.NEXT_PUBLIC_APP_URI || '',
    'http://localhost:3005',
    'http://127.0.0.1:3005',
    'http://localhost:5003',
    'http://127.0.0.1:5003',
  ].map((origin) => origin.trim().replace(/\/+$/, '')).filter(Boolean))),
  hooks: {
    before: createAuthMiddleware(enforcePasswordSimilarity),
  },
  databaseHooks: {
    user: {
      create: {
        /**
         * One coherent user id per human. Better Auth mints a fresh id for
         * every provider sign-up; this hook folds any pre-existing row with the
         * same email (CSV imports, older Appwrite rows, email/password users)
         * into the new id so Google/GitHub/email all converge on one account.
         */
        after: async (createdUser: any) => {
          try {
            const { ensureBetterAuthUserTurso } = await import('@/lib/actions/turso-ops');
            await ensureBetterAuthUserTurso({
              id: createdUser.id,
              email: createdUser.email,
              name: createdUser.name,
              emailVerified: Boolean(createdUser.emailVerified),
              image: createdUser.image ?? null,
            });
          } catch (err: any) {
            console.warn('[Auth] User consolidation hook failed:', err?.message || err);
          }
        },
      },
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
  plugins: [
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
    multiSession({
      maximumSessions: 5,
    }),
    lastLoginMethod(),
    passkey({
      rpName: getProductName(),
    }),
    twoFactor({
      issuer: getProductName(),
      allowPasswordless: true,
      otpOptions: {
        async sendOTP({ user, otp }, ctx) {
          const channel = readOtpChannel(ctx);

          const telegramDelivered =
            channel !== 'email'
              ? await sendOtpToTelegram(user.id, otp, `${getProductName()} two-factor code`).catch(() => false)
              : false;

          if (telegramDelivered) return;

          await sendOtpEmail(user.email, otp, `Your ${getProductName()} two-factor code`);
        },
      },
    }),
    emailOTP({
      async sendVerificationOTP({ email, otp, type }, ctx) {
        const channel = readOtpChannel(ctx);
        const cleanEmail = email.trim().toLowerCase();

        let userId: string | undefined;
        try {
          const rows = await db
            .select({ id: schema.user.id })
            .from(schema.user)
            .where(eq(schema.user.email, cleanEmail))
            .limit(1);
          userId = rows[0]?.id;
        } catch {}

        if (channel !== 'email' && userId) {
          const telegramDelivered = await sendOtpToTelegram(
            userId,
            otp,
            type === 'forget-password' ? `${getProductName()} password reset code` : `${getProductName()} login code`,
          ).catch(() => false);
          if (telegramDelivered) return;
        }

        if (channel === 'telegram' && !userId) return;

        await sendOtpEmail(
          cleanEmail,
          otp,
          type === 'forget-password' ? `Your ${getProductName()} password reset code` : `Your ${getProductName()} login code`,
        );
      },
    }),
    bearer(),
    jwt({ jwt: { issuer: BETTER_AUTH_BASE_URL } }),
    username({
      minUsernameLength: 3,
      maxUsernameLength: 32,
    }),
    oauthProvider({
      loginPage: '/app',
      consentPage: '/oauth/consent',
      scopes: [...KYLRIX_OAUTH_SCOPES],
      // MCP clients (Claude Code, Cursor, Gemini) register themselves and use
      // the authorization-code + PKCE flow with no pre-shared client secret.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationRequirePKCE: true,
      clientRegistrationDefaultApplicationType: 'infer',
    }),
  ],
});
