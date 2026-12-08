import { validateEvent, WebhookVerificationError } from '@kelviq/node-sdk';
import {
  handleKelviqWebhook,
  type KelviqWebhookEvent,
} from '@/lib/billing/kelviq/webhooks';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'lhr1';

export async function POST(request: Request) {
  const secret = process.env.KELVIQ_WEBHOOK_SECRET?.trim();
  if (!secret) {
    console.error('[Kelviq Webhook] KELVIQ_WEBHOOK_SECRET is not configured');
    return new Response('Webhook secret not configured', { status: 500 });
  }

  let rawBody = '';
  try {
    rawBody = await request.text();
  } catch {
    return new Response('Bad request body', { status: 400 });
  }

  const headerRecord = Object.fromEntries(request.headers.entries());
  let event: KelviqWebhookEvent;
  try {
    event = validateEvent(rawBody, headerRecord, secret) as KelviqWebhookEvent;
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      console.error('[Kelviq Webhook] Invalid signature rejected');
      return new Response('Invalid signature', { status: 403 });
    }
    console.error('[Kelviq Webhook] Failed to validate payload:', error);
    return new Response('Invalid payload', { status: 400 });
  }

  return handleKelviqWebhook(event, rawBody, headerRecord);
}

export async function GET() {
  return new Response('Kelviq webhook endpoint active', { status: 200 });
}
