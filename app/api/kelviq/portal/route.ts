import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth/better-auth';
import { getKelviqClient, isKelviqConfigured } from '@/lib/billing/kelviq/client';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'lhr1';

export async function GET(request: Request) {
  if (!isKelviqConfigured()) {
    return NextResponse.redirect(new URL('/billing?portal=unavailable', request.url));
  }

  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  const customerId = session?.user?.id;
  if (!customerId) {
    return NextResponse.redirect(new URL('/?auth=required', request.url));
  }

  try {
    const client = getKelviqClient();
    let portal;
    try {
      portal = await client.portal.createSession({ customerId });
    } catch {
      // Kelviq requires a customer record with an email before a portal token
      // can be minted; create it once and retry.
      await client.customers
        .create({
          customerId,
          email: session?.user?.email || null,
          name: session?.user?.name || null,
        })
        .catch(() => {});
      portal = await client.portal.createSession({ customerId });
    }

    if (!portal?.customerPortalUrl || !portal?.token) {
      throw new Error('Kelviq returned an incomplete portal session');
    }

    return NextResponse.redirect(
      `${portal.customerPortalUrl}?token=${encodeURIComponent(portal.token)}`,
    );
  } catch (error) {
    console.error('[Kelviq Portal] Failed to create portal session:', error);
    return NextResponse.redirect(new URL('/billing?portal=unavailable', request.url));
  }
}
