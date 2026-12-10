import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getEmailTemplateMeta, type EmailTemplateId } from './email-template-catalog';
import { buildEmailHtml } from './email/renderer';
import { getProductName } from '@/lib/config/product';

const BRAND = getProductName();

export type EmailRenderVars = Record<string, string | number | boolean | null | undefined>;

const EMAILS_DIR = path.join(process.cwd(), 'emails');

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function applyVariables(template: string, vars: EmailRenderVars = {}): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = vars[key];
    if (value === null || value === undefined) return '';
    return escapeHtml(String(value));
  });
}

const FALLBACK_BODY: Record<EmailTemplateId, string> = {
  welcome: `Your ${BRAND} account is ready. Start private ideas, goals, secure secrets, and shared workspaces from one place.`,
  'ecosystem-update': `Here is what is new across ${BRAND}: faster sync, cleaner workspaces, and smarter notifications.`,
  'security-alert':
    'We detected an important security event on your account. If this was you, no action is needed. If not, review your sessions and update your MasterPass right away.',
  maintenance:
    `${BRAND} will undergo brief scheduled maintenance. Nothing will be lost — your data stays safe and synced.`,
  'subscription-update': `Your ${BRAND} subscription is active. Everything unlocked is available on your account right now.`,
  'gift-coupon': `A ${BRAND} gift is waiting for you. Open your account to claim it before it expires.`,
};

function buildFallbackHtml(meta: NonNullable<ReturnType<typeof getEmailTemplateMeta>>, vars: EmailRenderVars): string {
  const bodyCopy = String(vars.bodyCopy || vars.message || FALLBACK_BODY[meta.id] || '');
  const details = [
    vars.planLabel ? `Plan: ${vars.planLabel}` : '',
    vars.durationLabel ? `Duration: ${vars.durationLabel}` : '',
    vars.currentPeriodEnd ? `Active until: ${vars.currentPeriodEnd}` : '',
    vars.sourceLabel ? `Source: ${vars.sourceLabel}` : '',
  ].filter(Boolean);

  return buildEmailHtml({
    recipientName: String(vars.recipientName || 'there'),
    sourceApp: 'accounts',
    eventType: 'feature_announcement',
    title: meta.name,
    body: details.length > 0 ? `${bodyCopy}\n\n${details.join('\n')}` : bodyCopy,
    ctaText: String(vars.ctaText || `Open ${BRAND}`),
    ctaUrl: String(vars.ctaUrl || 'https://kylrix.space/accounts'),
    footerLabel: meta.name,
  });
}

export async function renderEmailTemplate(
  templateId: string,
  vars: EmailRenderVars = {}): Promise<{ subject: string; html: string }> {
  const meta = getEmailTemplateMeta(templateId);

  if (!meta) {
    throw new Error(`Unknown email template: ${templateId}`);
  }

  const filePath = path.join(EMAILS_DIR, meta.filename);
  let raw: string | null = null;
  try {
    raw = await readFile(filePath, 'utf8');
  } catch (error: any) {
    if (error?.code !== 'ENOENT') throw error;
  }

  return {
    subject: meta.subject,
    html: raw === null ? buildFallbackHtml(meta, vars) : applyVariables(raw, vars)};
}

