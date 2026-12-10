import { after, NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createBillingCheckoutSessionAction } from '@/lib/actions/billing/billing';
import { recordPaymentIntentAction } from '@/lib/actions/billing/payment-intent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CHECKOUT_TIMEOUT_MS = 25_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('The payment provider did not respond in time. Please try again.'));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function errorStatus(message: string): number {
  if (/authentication required/i.test(message)) return 401;
  if (/agent accounts cannot/i.test(message)) return 403;
  if (/not enabled on this deployment/i.test(message)) return 403;
  if (/did not respond in time/i.test(message)) return 504;
  return 502;
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {}
    if (!originHost || originHost !== host) {
      return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
    }
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const planId = String(body?.planId || '').trim();
  const method = String(body?.method || '').toUpperCase();
  const months = Number(body?.months || 1);
  if (!planId || (method !== 'CRYPTO' && method !== 'CARD')) {
    return NextResponse.json({ error: 'Missing parameters' }, { status: 400 });
  }

  try {
    const session = await withTimeout(
      createBillingCheckoutSessionAction({
        planId,
        method,
        countryCode: typeof body?.countryCode === 'string' ? body.countryCode : 'US',
        months,
        giftRecipientId: typeof body?.giftRecipientId === 'string' ? body.giftRecipientId : undefined,
        giftRecipientName: typeof body?.giftRecipientName === 'string' ? body.giftRecipientName : undefined,
        giftMessage: typeof body?.giftMessage === 'string' ? body.giftMessage : undefined,
        couponId: typeof body?.couponId === 'string' ? body.couponId : undefined,
      }),
      CHECKOUT_TIMEOUT_MS,
    );

    if (!session?.url) {
      return NextResponse.json({ error: 'Failed to create a checkout session' }, { status: 502 });
    }

    try {
      after(() =>
        recordPaymentIntentAction({
          tier: planId.split('_')[0] || 'PRO',
          months,
          planId,
          checkoutUrl: session.url,
        }).catch(() => {}),
      );
    } catch {}

    return NextResponse.json({ url: session.url });
  } catch (err: any) {
    const message = err?.message || 'Failed to start checkout';
    console.error('[billing/checkout/start]', message);
    return NextResponse.json({ error: message }, { status: errorStatus(message) });
  }
}
