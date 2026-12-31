import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';

export async function billingStatusCommand(opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const status = await client.billing.status();

    if (opts.json) {
      printJson(status);
      return;
    }

    console.log('\n' + pc.bold('Subscription & Billing:'));
    console.log(`  Tier:             ${pc.bold(pc.cyan(status.tier || 'FREE'))}`);
    console.log(`  Pro Active:       ${status.isPro ? pc.green('Yes') : 'No'}`);
    if (status.expiresAt) {
      console.log(`  Expires At:       ${status.expiresAt}`);
    }
    console.log();
  } catch (err: any) {
    printError('Failed to fetch billing status', err);
    process.exit(1);
  }
}

export async function listBillingCoinsCommand(opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const res: any = await client.billing.coins();
    const coins = Array.isArray(res) ? res : Array.isArray(res?.coins) ? res.coins : [];

    if (opts.json) {
      printJson(coins);
      return;
    }

    const rows = (coins || []).map((c: any) => ({
      ticker: c.ticker,
      network: c.network || '',
      coin: c.name || '',
    }));

    printTable(rows, ['ticker', 'coin', 'network']);
  } catch (err: any) {
    printError('Failed to list payment coins', err);
    process.exit(1);
  }
}

function printPayment(res: any) {
  const payment = res?.payment || res;
  console.log('\n' + pc.bold('Payment intent:'));
  console.log(`  Payment ID: ${pc.bold(payment.paymentId || payment.id || res?.paymentId || '')}`);
  console.log(`  Status:     ${pc.cyan(payment.status || res?.status || '')}`);
  if (payment.planId || payment.plan) console.log(`  Plan:       ${payment.planId || payment.plan}`);
  if (payment.method) console.log(`  Method:     ${payment.method}`);
  if (payment.amountUsd !== undefined) console.log(`  Amount:     $${payment.amountUsd}`);
  if (payment.amountRemainingUsd !== undefined) console.log(`  Remaining:  $${payment.amountRemainingUsd}`);
  if (payment.expiresAt) console.log(`  Expires:    ${payment.expiresAt}`);
  const hosted = payment.hostedUrl || payment.checkoutUrl || payment.url;
  if (hosted) console.log(`  Checkout:   ${pc.underline(pc.cyan(hosted))}`);
  if (res?.depositAddress) {
    console.log(`  Address:    ${pc.bold(res.depositAddress)}`);
    console.log(`  Amount:     ${res.cryptoAmount || ''} ${res.ticker || ''}`);
    console.log(`  QR Code:    ${res.qrCodeUrl || 'N/A'}`);
  }
  const next = payment.nextAction || res?.nextAction;
  if (next) {
    console.log(pc.bold('\nNext action:'));
    console.log(`  ${next.message || next.code || ''}`);
    if (next.url) console.log(`  URL: ${pc.underline(pc.cyan(next.url))}`);
    for (const line of next.instructions || []) console.log(`  • ${line}`);
    if (next.pollAfterMs) console.log(`  Poll after: ${next.pollAfterMs}ms`);
  }
  if (res?.refresh) {
    console.log(pc.dim(`  ${res.refresh.note || ''}`));
  }
  console.log();
}

export async function checkoutBillingCommand(
  planId: string,
  opts: {
    url?: string;
    token?: string;
    months?: string;
    method?: string;
    seats?: string;
    country?: string;
    ticker?: string;
    coupon?: string;
    giftRecipientId?: string;
    giftRecipientName?: string;
    giftMessage?: string;
    json?: boolean;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const months = opts.months ? parseInt(opts.months, 10) : 1;
    const res = await client.billing.checkout({
      planId,
      months,
      method: opts.method,
      seats: opts.seats ? parseInt(opts.seats, 10) : undefined,
      countryCode: opts.country,
      ticker: opts.ticker,
      couponId: opts.coupon,
      giftRecipientId: opts.giftRecipientId,
      giftRecipientName: opts.giftRecipientName,
      giftMessage: opts.giftMessage,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    printPayment(res);
  } catch (err: any) {
    printError('Failed to create checkout session', err);
    process.exit(1);
  }
}

export async function listBillingPaymentsCommand(
  opts: { url?: string; token?: string; json?: boolean; status?: string; limit?: string },
) {
  try {
    const res = await requireAuthClient(opts).billing.listPayments({
      status: opts.status,
      limit: opts.limit ? parseInt(opts.limit, 10) : undefined,
    });
    if (opts.json) return printJson(res);
    const payments = res?.payments || [];
    printTable(payments.map((p: any) => ({
      paymentId: p.paymentId || p.id,
      status: p.status,
      plan: p.planId || p.plan || '',
      method: p.method || '',
      amount: p.amountUsd ?? '',
      remaining: p.amountRemainingUsd ?? '',
      expiresAt: p.expiresAt || '',
    })), ['paymentId', 'status', 'plan', 'method', 'amount', 'remaining', 'expiresAt']);
  } catch (err: any) {
    printError('Failed to list billing payments', err);
    process.exit(1);
  }
}

export async function getBillingPaymentCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).billing.getPayment(id);
    if (opts.json) return printJson(res);
    printPayment(res);
  } catch (err: any) {
    printError(`Failed to get payment "${id}"`, err);
    process.exit(1);
  }
}

export async function refreshBillingPaymentCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).billing.refreshPayment(id);
    if (opts.json) return printJson(res);
    printPayment(res);
  } catch (err: any) {
    printError(`Failed to refresh payment "${id}"`, err);
    process.exit(1);
  }
}

export async function cancelBillingPaymentCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).billing.cancelPayment(id);
    if (opts.json) return printJson(res);
    printPayment(res);
  } catch (err: any) {
    printError(`Failed to cancel payment "${id}"`, err);
    process.exit(1);
  }
}

export async function resumeBillingPaymentCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).billing.resumePayment(id);
    if (opts.json) return printJson(res);
    printPayment(res);
  } catch (err: any) {
    printError(`Failed to resume payment "${id}"`, err);
    process.exit(1);
  }
}

export async function claimCouponCommand(couponId: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.billing.claimCoupon(couponId);

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Redeemed coupon "${pc.bold(couponId)}" successfully!`);
  } catch (err: any) {
    printError(`Failed to redeem coupon "${couponId}"`, err);
    process.exit(1);
  }
}
