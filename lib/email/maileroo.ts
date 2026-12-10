import { getProductName } from '@/lib/config/product';

const MAILEROO_ENDPOINT = process.env.MAILEROO_API_URL || 'https://smtp.maileroo.com/api/v2/emails';

export interface MailerooEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
}

export interface MailerooEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export function isMailerooConfigured(): boolean {
  return Boolean(process.env.MAILEROO_API_KEY);
}

function parseAddress(value: string): { address: string; display_name?: string } {
  const trimmed = String(value || '').trim();
  const match = trimmed.match(/^(.*)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, '');
    return { address: match[2].trim(), display_name: name || undefined };
  }
  return { address: trimmed };
}

function htmlToPlain(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function sendMailerooEmail(input: MailerooEmailInput): Promise<MailerooEmailResult> {
  const apiKey = process.env.MAILEROO_API_KEY;
  if (!apiKey) {
    return { success: false, error: 'MAILEROO_API_KEY is not configured' };
  }

  const recipients = (Array.isArray(input.to) ? input.to : [input.to])
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  if (recipients.length === 0) {
    return { success: false, error: 'No email recipients provided' };
  }

  const from = parseAddress(input.from || process.env.EMAIL_FROM || `${getProductName()} <no-reply@kylrix.space>`);

  const payload = JSON.stringify({
    from,
    to: recipients.map((address) => ({ address })),
    subject: input.subject,
    html: input.html,
    plain: input.text || htmlToPlain(input.html),
  });

  const post = () =>
    fetch(MAILEROO_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': apiKey,
      },
      body: payload,
      signal: AbortSignal.timeout(15000),
    });

  try {
    let response: Response;
    try {
      response = await post();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      response = await post();
    }

    if (response.status === 503) {
      const retryAfter = Number(response.headers.get('retry-after'));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 30000;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      response = await post();
    }

    const body: any = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        success: false,
        error: `Maileroo ${response.status}: ${body?.message || body?.error?.message || body?.error || response.statusText || 'send failed'}`,
      };
    }
    return {
      success: true,
      messageId: body?.data?.reference_id || body?.message_id || body?.id || body?.reference_id || undefined,
    };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Maileroo request failed' };
  }
}
