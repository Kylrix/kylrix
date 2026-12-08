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
    // Lazy small-module import: a static import of the secure-ops barrel here
    // dragged the whole action graph into any client component that imported
    // a service (e.g. the forms Responses tab) and stalled first render.
    const { dispatchEmailSecure } = await import('@/lib/actions/secure-ops/misc');
    return await dispatchEmailSecure(payload, jwt);
  } catch (err: any) {
    throw new Error(err.message || 'Failed to queue notification email');
  }
}

