import { KYLRIX_AUTH_URI } from '@/lib/data';

export type UnorganicEmailSource = 'flow' | 'connect' | 'note' | 'vault' | 'accounts';

export type UnorganicEmailEventType =
  | 'group_member_added'
  | 'task_assigned'
  | 'note_collaborator_added'
  | 'form_response_submitted'
  | 'event_registered'
  | 'password_shared'
  | 'message_streak'
  | 'token_transfer_received'
  | 'project_invited'
  | 'subscription_expiry_reminder'
  | 'feature_announcement'
  | 'coupon_issued'
  | 'passkey_added'
  | 'masterpass_login_enabled'
  | 'masterpass_login_disabled'
  | 'auth_verification'
  | 'mfa_challenge'
  | 'system_notification';

export type EventCopy = {
  subject: string;
  title: string;
  body: string;
  ctaText: string;
  ctaUrl: string;
};

export type SourceTheme = {
  color: string;
  shape: 'Diamond' | 'Slanted Square';
  label: string;
};

export const SOURCE_THEMES: Record<UnorganicEmailSource, SourceTheme> = {
  accounts: { color: '#6366F1', shape: 'Diamond', label: 'Accounts' },
  flow: { color: '#6366F1', shape: 'Slanted Square', label: 'Flow' },
  connect: { color: '#6366F1', shape: 'Slanted Square', label: 'Connect' },
  note: { color: '#6366F1', shape: 'Slanted Square', label: 'Ideas' },
  vault: { color: '#6366F1', shape: 'Slanted Square', label: 'Secrets' },
};

export const SOURCE_PRIORITY: Record<UnorganicEmailSource, number> = {
  flow: 50,
  connect: 40,
  note: 30,
  vault: 20,
  accounts: 10,
};

export const EVENT_PRIORITY: Record<UnorganicEmailEventType, number> = {
  task_assigned: 50,
  token_transfer_received: 44,
  form_response_submitted: 42,
  password_shared: 38,
  note_collaborator_added: 32,
  event_registered: 28,
  group_member_added: 20,
  message_streak: 16,
  project_invited: 50,
  subscription_expiry_reminder: 95,
  feature_announcement: 70,
  coupon_issued: 80,
  passkey_added: 36,
  masterpass_login_enabled: 34,
  masterpass_login_disabled: 34,
  auth_verification: 92,
  mfa_challenge: 92,
  system_notification: 60,
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeTelegramHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function redactSensitiveEnvContent(text: string): string {
  if (!text || typeof text !== 'string') return '';
  return text
    // Redact private keys (-----BEGIN ... PRIVATE KEY-----)
    .replace(/-----BEGIN[A-Z\s]+PRIVATE KEY-----[\s\S]*?-----END[A-Z\s]+PRIVATE KEY-----/gi, '[REDACTED_PRIVATE_KEY]')
    // Redact DB connection strings / URIs containing credentials
    .replace(/\b(?:postgres|postgresql|mongodb|mongodb\+srv|mysql|redis):\/\/[^\s"']+/gi, '[REDACTED_URI]')
    // Redact JWT tokens (eyJ...)
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_TOKEN]')
    // Redact API key / Secret patterns (sk-..., sk_..., ghp_..., np_..., xoxb-..., etc.)
    .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|np|xoxb|xoxp|xapp|live|test)[_-][a-zA-Z0-9_]{16,}\b/gi, '[REDACTED_SECRET]')
    // Redact KEY=VALUE env assignments (including optional export keyword and quotes)
    .replace(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/gm, (_match, key) => {
      return `${key}=[REDACTED_ENV]`;
    });
}

function pickText(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) return text;
  }
  return '';
}

export function resolveEventCopy(input: {
  eventType: UnorganicEmailEventType;
  sourceApp?: UnorganicEmailSource | null;
  actorName?: string | null;
  actorId?: string | null;
  resourceTitle?: string | null;
  resourceType?: string | null;
  rightsLabel?: string | null;
  ctaUrl?: string | null;
  ctaText?: string | null;
  metadata?: Record<string, unknown> | null;
}): EventCopy {
  const actorName = pickText(input.actorName, 'Someone') || 'Someone';
  const resourceTitle = pickText(input.resourceTitle, input.resourceType, 'this item');
  const rightsLabel = pickText(input.rightsLabel);
  const ctaUrl = pickText(input.ctaUrl, KYLRIX_AUTH_URI);
  const ctaText = pickText(input.ctaText, 'Open Kylrix');

  switch (input.eventType) {
    case 'project_invited':
      return {
        subject: `Invitation to join workspace: ${resourceTitle}`,
        title: 'Workspace invitation',
        body: `${actorName} invited you to collaborate on the workspace "${resourceTitle}"${rightsLabel ? ` with ${rightsLabel} permissions` : ''}.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'task_assigned':
      return {
        subject: `New goal assignment: ${resourceTitle}`,
        title: 'Goal assignment',
        body: `${actorName} assigned you to the goal ${resourceTitle}.${rightsLabel ? ` You have ${rightsLabel}.` : ''}`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'note_collaborator_added':
      return {
        subject: `Added to ${resourceTitle}`,
        title: 'Idea collaboration',
        body: `${actorName} added you as a collaborator to the idea ${resourceTitle}${rightsLabel ? ` with ${rightsLabel}` : ''}.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'group_member_added':
      return {
        subject: `Added to ${resourceTitle}`,
        title: 'Group access',
        body: `${actorName} added you to ${resourceTitle}.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'form_response_submitted':
      return {
        subject: `New response on ${resourceTitle}`,
        title: 'Form response',
        body: `${actorName} submitted a new response to ${resourceTitle}.`.trim(),
        ctaText: pickText(input.ctaText, 'View submission detail'),
        ctaUrl,
      };
    case 'event_registered':
      return {
        subject: `${actorName} registered for ${resourceTitle}`,
        title: 'Event registration',
        body: `${actorName} registered for ${resourceTitle}.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'password_shared':
      return {
        subject: `A secret was shared with you`,
        title: 'Secret share',
        body: `${actorName} shared a secret with you${resourceTitle ? `: ${resourceTitle}` : ''}.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'token_transfer_received':
      return {
        subject: `You received ${resourceTitle || 'a KYLRIX transfer'}`,
        title: 'KYLRIX transfer received',
        body: `${actorName} sent ${resourceTitle || 'KYLRIX tokens'} to your wallet.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'message_streak':
      return {
        subject: `You have unread inbox messages from ${actorName}`,
        title: 'Inbox reminder',
        body: `${actorName} has sent you multiple messages in your inbox and is waiting for a reply.`.trim(),
        ctaText,
        ctaUrl,
      };
    case 'subscription_expiry_reminder':
      return {
        subject: `Your Kylrix Pro subscription expires in 2 days`,
        title: 'Subscription Expiry Reminder',
        body: `Your paid Kylrix Pro subscription is expiring in 2 days. To avoid being downgraded back to the free plan, please fund your in-app wallet or renew your subscription ahead of expiry.`.trim(),
        ctaText: 'Renew Subscription',
        ctaUrl: `${KYLRIX_AUTH_URI}/accounts/settings/profile`,
      };
    case 'auth_verification': {
      const otp = pickText(input.metadata?.otp as string);
      return {
        subject: 'Your Kylrix login code',
        title: 'Login verification code',
        body: otp
          ? `Your Kylrix login code is ${otp}. It expires in 5 minutes. If you did not request it, ignore this message and consider changing your password.`
          : 'A login code was requested for your Kylrix account. Open Kylrix to continue.',
        ctaText: pickText(input.ctaText, 'Open Kylrix'),
        ctaUrl,
      };
    }
    case 'mfa_challenge': {
      const otp = pickText(input.metadata?.otp as string);
      return {
        subject: 'Your Kylrix two-factor code',
        title: 'Two-factor authentication code',
        body: otp
          ? `Your Kylrix two-factor code is ${otp}. It expires in 5 minutes. Never share this code with anyone.`
          : 'A two-factor code was requested for your Kylrix account. Open Kylrix to continue.',
        ctaText: pickText(input.ctaText, 'Open Kylrix'),
        ctaUrl,
      };
    }
    case 'passkey_added':
      return {
        subject: `Passkey added: ${resourceTitle}`,
        title: 'New passkey',
        body: `Passkey "${resourceTitle}" was added to your account. If you did not do this, review your security settings right away.`.trim(),
        ctaText: pickText(input.ctaText, 'Review security settings'),
        ctaUrl: pickText(input.ctaUrl, `${KYLRIX_AUTH_URI}/settings`),
      };
    case 'masterpass_login_enabled':
      return {
        subject: 'MasterPass sign-in enabled',
        title: 'Sign-in method updated',
        body: 'MasterPass for account login has been enabled on your account.',
        ctaText: pickText(input.ctaText, 'Review security settings'),
        ctaUrl: pickText(input.ctaUrl, `${KYLRIX_AUTH_URI}/settings`),
      };
    case 'masterpass_login_disabled':
      return {
        subject: 'MasterPass sign-in disabled',
        title: 'Sign-in method updated',
        body: 'MasterPass for account login has been disabled on your account.',
        ctaText: pickText(input.ctaText, 'Review security settings'),
        ctaUrl: pickText(input.ctaUrl, `${KYLRIX_AUTH_URI}/settings`),
      };
    case 'system_notification':
      return {
        subject: pickText(input.metadata?.subject as string, input.resourceTitle, 'Update from Kylrix'),
        title: pickText(input.metadata?.title as string, input.resourceTitle, 'Kylrix'),
        body: pickText(input.metadata?.body as string, input.rightsLabel, 'You have a new notification from Kylrix.'),
        ctaText: pickText(input.ctaText, 'Open Kylrix'),
        ctaUrl: pickText(input.metadata?.ctaUrl as string, ctaUrl),
      };
    case 'feature_announcement':
    case 'coupon_issued': {
      const isCoupon = input.eventType === 'coupon_issued' || Boolean(input.metadata?.couponId);
      if (isCoupon) {
        const discount = input.metadata?.discountPercent || 'a special';
        return {
          subject: pickText(input.metadata?.subject as string, 'You received a Kylrix Coupon!'),
          title: 'Special Offer',
          body: `You received a coupon for ${discount}% off Kylrix Pro. Claim it now to upgrade your workspace.`.trim(),
          ctaText: 'Claim Coupon',
          ctaUrl: pickText(input.metadata?.couponUrl as string, ctaUrl),
        };
      }
      return {
        subject: pickText(input.metadata?.subject as string, `New feature: ${resourceTitle}`),
        title: 'Feature Update',
        body: `${actorName} announced a new feature: ${resourceTitle}.`.trim(),
        ctaText,
        ctaUrl,
      };
    }
    default:
      return {
        subject: `Update from ${resourceTitle}`,
        title: 'Kylrix update',
        body: `${actorName} triggered a notification for ${resourceTitle}.`.trim(),
        ctaText,
        ctaUrl,
      };
  }
}

export function buildEmailHtml(params: {
  recipientName: string;
  sourceApp: UnorganicEmailSource;
  eventType: UnorganicEmailEventType;
  title: string;
  body: string;
  ctaText: string;
  ctaUrl: string;
  footerLabel?: string;
  metadata?: Record<string, unknown> | null;
}): string {
  const theme = SOURCE_THEMES[params.sourceApp];
  const year = new Date().getFullYear();
  const font = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const preheader = escapeHtml(params.body.replace(/\s+/g, ' ').slice(0, 120));
  const bodyHtml = escapeHtml(params.body).replace(/\r?\n/g, '<br>');

  const isEncrypted = params.metadata?.encrypted === true;
  const chatBubblesHtml = !isEncrypted && params.metadata?.chatMessages && Array.isArray(params.metadata.chatMessages)
    ? `
          <tr>
            <td style="padding:0 28px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0E0D0C;border:1px solid #2A2724;border-radius:12px;">
                <tr>
                  <td style="padding:16px;">
                    <div style="font-family:${font};font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8A837B;padding-bottom:10px;">Recent messages</div>
                    ${params.metadata.chatMessages.map((msg: any) => {
                      const redacted = escapeHtml(redactSensitiveEnvContent(String(msg.content || '')));
                      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:6px 0;">
                        <div style="background-color:#1D1A16;border-left:3px solid ${theme.color};border-radius:6px;padding:10px 12px;font-family:${font};font-size:14px;line-height:1.5;color:#E9E4DD;">${redacted}</div>
                      </td></tr></table>`;
                    }).join('')}
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : '';

  const encryptedNoticeHtml = isEncrypted
    ? `
          <tr>
            <td style="padding:0 28px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0E0D0C;border:1px solid #2A2724;border-radius:12px;">
                <tr>
                  <td style="padding:16px;">
                    <div style="font-family:${font};font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8A837B;padding-bottom:8px;">Encrypted</div>
                    <div style="font-family:${font};font-size:14px;line-height:1.5;color:#E9E4DD;">This message is end-to-end encrypted. We never include its content in email or Telegram notifications — open Kylrix to read it.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#0A0908;font-family:${font};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0A0908;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#161412;border:1px solid #2A2724;border-radius:16px;">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #2A2724;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-family:${font};font-size:15px;font-weight:800;letter-spacing:.18em;color:#FFFFFF;text-transform:uppercase;">Kylrix</td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#221F1B;color:#C9C2B8;font-family:${font};font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;padding:6px 10px;border-radius:999px;">${escapeHtml(theme.label)}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 4px;">
              <h1 style="margin:0 0 14px;font-family:${font};font-size:24px;line-height:1.25;font-weight:800;color:#FFFFFF;">${escapeHtml(params.title)}</h1>
              <p style="margin:0;font-family:${font};font-size:15px;line-height:1.6;color:#B8B2AA;">Hello ${escapeHtml(params.recipientName)},</p>
              <p style="margin:12px 0 0;font-family:${font};font-size:15px;line-height:1.6;color:#B8B2AA;">${bodyHtml}</p>
            </td>
          </tr>
          ${chatBubblesHtml}
          ${encryptedNoticeHtml}
          <tr>
            <td style="padding:16px 28px 4px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="${theme.color}" style="border-radius:10px;">
                    <a href="${escapeHtml(params.ctaUrl)}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 24px;font-family:${font};font-size:15px;font-weight:700;color:#0A0908;text-decoration:none;border-radius:10px;">${escapeHtml(params.ctaText)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px 28px;">
              <div style="border-top:1px solid #2A2724;padding-top:16px;font-family:${font};font-size:12px;line-height:1.6;color:#8A837B;">
                You received this because of activity on your Kylrix account.<br>
                © ${year} Kylrix · ${escapeHtml(params.footerLabel || params.eventType).replace(/_/g, ' ')}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
