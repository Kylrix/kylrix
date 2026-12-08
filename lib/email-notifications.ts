import { dispatchEmailSecure } from '@/lib/actions/secure-ops';
import { account } from '@/lib/data';

export async function sendKylrixEmailNotification(payload: Record<string, unknown>) {
  try {
    let jwt: string | undefined;
    if (typeof window !== 'undefined') {
      try {
        // Never let auth token minting block a user-facing write.
        const res = await Promise.race([
          account.createJWT().catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
        jwt = res?.jwt;
      } catch (e) {
        console.warn('[email-notifications] Failed to generate JWT:', e);
      }
    }
    return await dispatchEmailSecure(payload, jwt);
  } catch (err: any) {
    throw new Error(err.message || 'Failed to queue notification email');
  }
}

