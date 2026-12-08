import type {
  BillingProviderAdapter,
  CheckoutSession,
  CreateCheckoutInput,
} from '@/lib/billing/providers/types';
import { PaymentMethod } from '@/lib/billing/types';
import { getKelviqClient, isKelviqConfigured } from '@/lib/billing/kelviq/client';
import { resolveKelviqPlan } from '@/lib/billing/kelviq/plans';

export class KelviqBillingAdapter implements BillingProviderAdapter {
  id = 'kelviq';
  method = PaymentMethod.CARD;
  displayName = 'Credit / Debit Card (Kelviq)';

  isConfigured(): boolean {
    return isKelviqConfigured();
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
    if (input.months !== 1 && input.months !== 12) {
      throw new Error('Card subscriptions support monthly or yearly billing only.');
    }
    const mapping = resolveKelviqPlan(input.planId, input.months);
    if (!mapping) {
      throw new Error('Kelviq checkout supports the Pro and Teams plans only.');
    }

    const client = getKelviqClient();
    const session = await client.checkout.createSession({
      planIdentifier: mapping.planIdentifier,
      chargePeriod: mapping.chargePeriod,
      customerId: input.userId,
      successUrl: input.redirectUrl,
      cancelUrl: input.redirectUrl,
      email: input.email ?? null,
      metadata: {
        source: 'kylrix',
        planId: input.planId,
        userId: input.userId,
        months: input.months,
        chargePeriod: mapping.chargePeriod,
        countryCode: input.countryCode,
        couponId: input.options?.couponId || null,
        giftRecipientId: input.giftDetails?.recipientUserId || null,
        giftRecipientName: input.giftDetails?.recipientName || null,
        giftMessage: input.giftDetails?.giftMessage || null,
      },
    });

    if (!session?.checkoutSessionId || !session?.checkoutUrl) {
      throw new Error('Kelviq returned an incomplete checkout session response');
    }

    return {
      id: session.checkoutSessionId,
      url: session.checkoutUrl,
      provider: this.method,
      adapterId: this.id,
    };
  }

  async verifyTransaction(transactionId: string): Promise<boolean> {
    try {
      const client = getKelviqClient();
      const subscriptions = await client.subscriptions.list({ status: ['active', 'trialing'] });
      return Boolean(
        subscriptions.results?.some(
          (sub: any) => sub.id === transactionId || sub.externalSubscriptionId === transactionId,
        ),
      );
    } catch {
      return false;
    }
  }
}
