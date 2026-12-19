import { randomUUID } from 'node:crypto';
import { getProductName } from '@/lib/config/product';

const LOOPS_API_BASE = (process.env.LOOPS_API_URL || 'https://app.loops.so/api').replace(/\/+$/, '');
const DEFAULT_TEMPLATE_ID = 'cmxuj6d4s0jhq01b6uk0z4703';

export interface LoopsEmailInput {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  title?: string;
  recipientName?: string;
  paragraphs?: string[];
  ctaText?: string;
  ctaUrl?: string;
  footerLabel?: string;
  previewText?: string;
  transactionalId?: string;
  dataVariables?: Record<string, string | number | Array<Record<string, string | number>>>;
  idempotencyKey?: string;
}

export interface LoopsEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  results?: Array<{ email: string; success: boolean; messageId?: string; error?: string }>;
}

export function getLoopsApiKey(): string {
  return (process.env.LOOPS_API || process.env.LOOPS_API_KEY || '').trim();
}

export function isLoopsConfigured(): boolean {
  return Boolean(getLoopsApiKey());
}

function getNotificationTemplateId(input?: LoopsEmailInput): string {
  return (
    input?.transactionalId ||
    process.env.LOOPS_NOTIFICATION_TEMPLATE_ID ||
    process.env.LOOPS_TRANSACTIONAL_ID ||
    DEFAULT_TEMPLATE_ID
  ).trim();
}

function decodeHtmlEntities(value: string): string {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCodePoint(parseInt(code, 16)));
}

function htmlFragmentToText(fragment: string): string {
  return decodeHtmlEntities(
    String(fragment || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitParagraphs(text: string): string[] {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseEmailHtml(input: LoopsEmailInput): {
  title: string;
  paragraphs: string[];
  ctaText: string;
  ctaUrl: string;
} {
  const html = String(input.html || '');
  let source = html
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<div[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/div>/gi, ' ');

  let title = '';
  const h1 = source.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) {
    title = htmlFragmentToText(h1[1]);
    source = source.replace(h1[0], ' ');
  }

  const paragraphs: string[] = [];
  const pMatches = [...source.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
  if (pMatches.length > 0) {
    for (const match of pMatches) {
      const text = htmlFragmentToText(match[1]);
      if (!text) continue;
      if (paragraphs.length === 0 && /^hello\s+.+,$/i.test(text)) continue;
      paragraphs.push(...splitParagraphs(text));
    }
  } else if (input.text) {
    paragraphs.push(...splitParagraphs(input.text));
  } else {
    const text = htmlFragmentToText(source);
    paragraphs.push(...splitParagraphs(text));
  }

  let ctaText = '';
  let ctaUrl = '';
  const anchor = source.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
  if (anchor) {
    ctaUrl = decodeHtmlEntities(anchor[1]).trim();
    ctaText = htmlFragmentToText(anchor[2]);
  }

  if (paragraphs.length === 0 && input.text) {
    paragraphs.push(...splitParagraphs(input.text));
  }
  if (paragraphs.length === 0) {
    paragraphs.push(String(input.subject || '').trim() || 'You have a new update.');
  }

  return {
    title: input.title?.trim() || title || String(input.subject || '').trim() || getProductName(),
    paragraphs,
    ctaText: input.ctaText?.trim() || ctaText || `Open ${getProductName()}`,
    ctaUrl: input.ctaUrl?.trim() || ctaUrl || 'https://kylrix.space',
  };
}

function buildDataVariables(input: LoopsEmailInput): Record<string, string | number | Array<Record<string, string | number>>> {
  const parsed = parseEmailHtml(input);
  const sourceParagraphs = input.paragraphs && input.paragraphs.length > 0
    ? input.paragraphs
    : parsed.paragraphs;
  const paragraphs = sourceParagraphs
    .flatMap((line) => splitParagraphs(String(line || '')))
    .filter(Boolean)
    .slice(0, 100);
  const safeParagraphs = paragraphs.length > 0 ? paragraphs : [String(input.subject || 'Update')];

  const subject = String(input.subject || '').trim() || `${getProductName()} Update`;
  const preview = (input.previewText || safeParagraphs[0] || subject).replace(/\s+/g, ' ').slice(0, 150);

  return {
    subject,
    previewText: preview,
    title: parsed.title,
    recipientName: input.recipientName?.trim() || 'there',
    brandName: getProductName(),
    fromName: getProductName(),
    paragraphs: safeParagraphs.map((text) => ({ text })),
    ctaText: parsed.ctaText,
    ctaUrl: parsed.ctaUrl,
    footerLabel: input.footerLabel?.trim() || getProductName(),
    ...(input.dataVariables || {}),
  };
}

async function sendToRecipient(
  apiKey: string,
  transactionalId: string,
  email: string,
  dataVariables: Record<string, string | number | Array<Record<string, string | number>>>,
  idempotencyKey: string,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const payload = JSON.stringify({
    email,
    transactionalId,
    dataVariables,
    addToAudience: false,
  });

  const post = () =>
    fetch(`${LOOPS_API_BASE}/v1/transactional`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Idempotency-Key': idempotencyKey,
        'User-Agent': 'Kylrix/1.0',
      },
      body: payload,
      signal: AbortSignal.timeout(15000),
    });

  try {
    let response!: Response;
    let attempts = 0;
    for (;;) {
      try {
        response = await post();
      } catch (error) {
        if (attempts >= 2) throw error;
        attempts += 1;
        await new Promise((resolve) => setTimeout(resolve, 750 * Math.pow(2, attempts - 1)));
        continue;
      }

      if (response.status === 429 && attempts < 4) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 10000)
          : 500 * Math.pow(2, attempts);
        attempts += 1;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      if (response.status >= 500 && response.status < 600 && attempts < 2) {
        attempts += 1;
        await new Promise((resolve) => setTimeout(resolve, 750 * Math.pow(2, attempts - 1)));
        continue;
      }
      break;
    }

    const body: any = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        success: false,
        error: `Loops ${response.status}: ${body?.message || body?.error || response.statusText || 'send failed'}`,
      };
    }
    return {
      success: true,
      messageId: body?.emailId || body?.id || body?.messageId || undefined,
    };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Loops request failed' };
  }
}

export async function sendLoopsEmail(input: LoopsEmailInput): Promise<LoopsEmailResult> {
  const apiKey = getLoopsApiKey();
  if (!apiKey) {
    return { success: false, error: 'LOOPS_API is not configured' };
  }

  const recipients = (Array.isArray(input.to) ? input.to : [input.to])
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  if (recipients.length === 0) {
    return { success: false, error: 'No email recipients provided' };
  }

  const transactionalId = getNotificationTemplateId(input);
  if (!transactionalId) {
    return { success: false, error: 'Loops transactional template ID is not configured' };
  }

  const dataVariables = buildDataVariables(input);
  const baseKey = (input.idempotencyKey || randomUUID()).slice(0, 80);
  const results: Array<{ email: string; success: boolean; messageId?: string; error?: string }> = [];

  for (let i = 0; i < recipients.length; i += 1) {
    const email = recipients[i];
    const key = recipients.length > 1 ? `${baseKey}-${i}`.slice(0, 100) : baseKey;
    const result = await sendToRecipient(apiKey, transactionalId, email, dataVariables, key);
    results.push({ email, ...result });
  }

  const first = results[0];
  const allOk = results.every((r) => r.success);
  return {
    success: allOk,
    messageId: results.find((r) => r.messageId)?.messageId,
    error: allOk ? undefined : results.find((r) => r.error)?.error,
    results,
  };
}

