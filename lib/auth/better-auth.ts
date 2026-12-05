import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { emailOTP, bearer, jwt, multiSession, lastLoginMethod, twoFactor, username } from 'better-auth/plugins';
import { passkey } from '@better-auth/passkey';
import { oauthProvider } from '@better-auth/oauth-provider';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { PAT_SCOPES } from '@/lib/api/scopes';

const configuredAppURL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3005';
const isLocalAppURL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configuredAppURL);
const BETTER_AUTH_BASE_URL = isLocalAppURL
  ? configuredAppURL
  : process.env.BETTER_AUTH_URL || configuredAppURL;

export const KYLRIX_OAUTH_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'phone',
  ...PAT_SCOPES,
] as const;

type OtpDeliveryChannel = 'telegram' | 'email' | 'auto';

function readHeader(headers: unknown, name: string): string {
  if (!headers) return '';
  const headerBag = headers as { get?: (key: string) => string | null };
  if (typeof headerBag.get === 'function') {
    return headerBag.get(name) || '';
  }
  const value = (headers as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : '';
}

function readOtpChannel(ctx?: { headers?: unknown; request?: { headers?: Headers } }): OtpDeliveryChannel {
  try {
    let raw = readHeader(ctx?.headers, 'x-kylrix-otp-channel');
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

async function sendOtpToTelegram(userId: string, otp: string, label: string): Promise<boolean> {
  const { dispatchTelegramNotification } = await import('@/lib/services/internal/telegram-dispatch');
  const text = `🔐 <b>${label}</b>\n\nYour one-time code is <code>${otp}</code>\n\nIt expires in 5 minutes. Never share it with anyone.`;
  return dispatchTelegramNotification(userId, text, { notificationType: 'standard', title: label });
}

export const auth = betterAuth({
  appName: 'Kylrix',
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
  secret: process.env.BETTER_AUTH_SECRET || 'kylrix_default_dev_secret_must_be_32_chars_long_min',
  baseURL: BETTER_AUTH_BASE_URL,
  trustedOrigins: [
    BETTER_AUTH_BASE_URL,
    'http://localhost:3005',
    'http://127.0.0.1:3005',
  ],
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
    multiSession({
      maximumSessions: 5,
    }),
    lastLoginMethod(),
    passkey({
      rpName: 'Kylrix',
    }),
    twoFactor({
      issuer: 'Kylrix',
      allowPasswordless: true,
      otpOptions: {
        async sendOTP({ user, otp }, ctx) {
          const channel = readOtpChannel(ctx);

          const telegramDelivered =
            channel !== 'email'
              ? await sendOtpToTelegram(user.id, otp, 'Kylrix two-factor code').catch(() => false)
              : false;

          if (telegramDelivered) return;

          try {
            const { dispatchEmail } = await import('@/lib/services/internal/emailDispatch');
            await dispatchEmail({
              eventType: 'mfa_challenge',
              sourceApp: 'auth',
              verificationMode: 'error',
              actorName: user.name || 'User',
              actorId: user.id,
              recipientIds: [user.id],
              recipientEmails: [user.email],
              resourceId: `otp:${Date.now()}`,
              resourceTitle: 'Two-Factor Authentication Code',
              resourceType: 'auth.mfa',
              templateKey: 'kylrix:mfa-challenge',
              ctaUrl: process.env.NEXT_PUBLIC_APP_URL || 'https://www.kylrix.space',
              ctaText: 'Open Kylrix',
              metadata: { otp, email: user.email, deliveryChannel: 'email' },
            }).catch(() => {});
          } catch {}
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
            type === 'forget-password' ? 'Kylrix password reset code' : 'Kylrix login code',
          ).catch(() => false);
          if (telegramDelivered) return;
        }

        if (!userId) {
          // New accounts have no row yet, so the notification queue cannot resolve them.
          if (channel === 'telegram') return;
          try {
            const { sendMailerooEmail } = await import('@/lib/email/maileroo');
            const result = await sendMailerooEmail({
              to: cleanEmail,
              subject: 'Your Kylrix login code',
              html: `<p>Your Kylrix login code is <strong>${otp}</strong>. It expires in 5 minutes.</p><p>If you did not request it, ignore this message.</p>`,
              text: `Your Kylrix login code is ${otp}. It expires in 5 minutes.\n\nIf you did not request it, ignore this message.`,
            });
            if (!result.success) {
              console.warn('[Auth] Email OTP delivery failed for unregistered address:', result.error);
            }
          } catch (error: any) {
            console.warn('[Auth] Email OTP delivery error for unregistered address:', error?.message || error);
          }
          return;
        }

        try {
          const { dispatchEmail } = await import('@/lib/services/internal/emailDispatch');
          const delivery = await dispatchEmail({
            eventType: 'auth_verification',
            sourceApp: 'auth',
            verificationMode: 'error',
            actorName: cleanEmail.split('@')[0],
            actorId: userId,
            recipientIds: [userId],
            recipientEmails: [cleanEmail],
            resourceId: `otp:${Date.now()}`,
            resourceTitle: 'Login Verification Code',
            resourceType: 'auth.otp',
            templateKey: 'kylrix:mfa-challenge',
            ctaUrl: process.env.NEXT_PUBLIC_APP_URL || 'https://www.kylrix.space',
            ctaText: 'Sign In',
            metadata: { otp, email: cleanEmail, deliveryChannel: 'email' },
          }).catch(() => null);
          if (!delivery?.success) {
            console.warn('[Auth] Email OTP delivery failed');
          }
        } catch (error: any) {
          console.warn('[Auth] Email OTP delivery error:', error?.message || error);
        }
      },
    }),
    bearer(),
    jwt(),
    username({
      minUsernameLength: 3,
      maxUsernameLength: 32,
    }),
    oauthProvider({
      loginPage: '/app',
      consentPage: '/oauth/consent',
      scopes: [...KYLRIX_OAUTH_SCOPES],
    }),
  ],
});
