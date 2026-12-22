import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';
import { openSafeExternalUrl } from './safe-open';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

const PLANS = [
  { label: 'Pro — Monthly', value: 'PRO_MONTH', months: '1' },
  { label: 'Pro — Yearly', value: 'PRO_YEAR', months: '12' },
  { label: 'Teams — Monthly', value: 'TEAMS_MONTH', months: '1' },
  { label: 'Teams — Yearly', value: 'TEAMS_YEAR', months: '12' },
];

export async function billingStatusCommand() {
  try {
    const client = requireCloudClient();
    const status = await client.billing.status();
    const lines = [
      `Tier: ${status.tier || 'FREE'}`,
      `Pro active: ${status.isPro ? 'Yes' : 'No'}`,
      status.expiresAt ? `Expires: ${status.expiresAt}` : '',
    ].filter(Boolean);
    vscode.window.showInformationMessage(lines.join('\n'), { modal: true });
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to fetch billing status: ${err?.message || String(err)}`);
  }
}

export async function listBillingCoinsCommand() {
  try {
    const client = requireCloudClient();
    const coins = await client.billing.coins();
    if (!coins || coins.length === 0) {
      vscode.window.showInformationMessage('No crypto payment coins are currently available.');
      return;
    }
    const selected = await vscode.window.showQuickPick(
      coins.map((c: any) => ({
        label: c.ticker,
        description: c.name || c.network || '',
        detail: c.network,
      })),
      { placeHolder: 'Supported crypto payment coins' },
    );
    if (selected) {
      await vscode.env.clipboard.writeText(selected.label);
      vscode.window.showInformationMessage(`Copied ticker ${selected.label} to clipboard.`);
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list payment coins: ${err?.message || String(err)}`);
  }
}

export async function checkoutBillingCommand() {
  try {
    const client = requireCloudClient();
    const plan = await vscode.window.showQuickPick(
      PLANS.map((p) => ({ label: p.label, description: p.value, plan: p })),
      { placeHolder: 'Choose a plan to upgrade' },
    );
    if (!plan) return;

    const payWith = await vscode.window.showQuickPick(
      [
        { label: 'Card / hosted checkout', value: 'card' as const },
        { label: 'Crypto (on-chain)', value: 'crypto' as const },
      ],
      { placeHolder: 'Payment method' },
    );
    if (!payWith) return;

    let ticker: string | undefined;
    if (payWith.value === 'crypto') {
      const coins = await client.billing.coins();
      const coin = await vscode.window.showQuickPick(
        (coins || []).map((c: any) => ({
          label: c.ticker,
          description: c.name || '',
          detail: c.network,
        })),
        { placeHolder: 'Pay with coin' },
      );
      if (!coin) return;
      ticker = coin.label;
    }

    const monthsInput = await vscode.window.showInputBox({
      prompt: 'Months to purchase',
      value: plan.plan.months,
    });
    if (monthsInput === undefined) return;

    const couponInput = await vscode.window.showInputBox({
      prompt: 'Discount coupon ID (leave empty to skip)',
    });
    if (couponInput === undefined) return;

    const res = await client.billing.checkout({
      planId: plan.plan.value,
      months: Math.max(1, parseInt(monthsInput, 10) || 1),
      ticker,
      couponId: couponInput.trim() || undefined,
    });

    if (res.depositAddress) {
      await vscode.env.clipboard.writeText(res.depositAddress);
      const msg = `Crypto deposit address copied:\n${res.depositAddress}\n\nAmount: ${res.cryptoAmount || ''} ${res.ticker || ticker || ''}`;
      const open = await vscode.window.showInformationMessage(msg, { modal: true }, 'Open QR');
      if (open === 'Open QR' && res.qrCodeUrl) {
        if (!(await openSafeExternalUrl(res.qrCodeUrl))) {
          vscode.window.showWarningMessage('Refused to open an untrusted QR link.');
        }
      }
    } else if (res.checkoutUrl) {
      const open = await vscode.window.showInformationMessage(
        'Checkout session created. Open it in your browser to complete payment.',
        'Open checkout',
      );
      if (open === 'Open checkout') {
        if (!(await openSafeExternalUrl(res.checkoutUrl))) {
          vscode.window.showWarningMessage('Refused to open an untrusted checkout link.');
        }
      }
    } else {
      vscode.window.showInformationMessage('Checkout created. Continue in the Kylrix web app to finish payment.');
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create checkout: ${err?.message || String(err)}`);
  }
}

export async function claimCouponCommand() {
  try {
    const client = requireCloudClient();
    const couponId = await vscode.window.showInputBox({
      prompt: 'Coupon ID to redeem',
      ignoreFocusOut: true,
    });
    if (!couponId) return;
    await client.billing.claimCoupon(couponId.trim());
    vscode.window.showInformationMessage(`Redeemed coupon ${couponId.trim()}.`);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to redeem coupon: ${err?.message || String(err)}`);
  }
}
