import type { MessagingPort, EmailPayload, UnorganicEmailPayload } from '@/lib/core/ports/messaging.port';
import { sendMailerooEmail } from '@/lib/email/maileroo';

export class MailerooMessagingAdapter implements MessagingPort {
  async sendEmail(payload: EmailPayload): Promise<{ success: boolean }> {
    const result = await sendMailerooEmail({
      to: payload.to,
      subject: payload.subject,
      html: payload.html || payload.body,
      text: payload.body,
    });
    if (!result.success) {
      console.warn('[MailerooMessagingAdapter] sendEmail failed:', result.error);
    }
    return { success: result.success };
  }

  async dispatchUnorganicEmail(payload: UnorganicEmailPayload): Promise<{ success: boolean }> {
    const { dispatchUnorganicEmails } = await import('@/lib/unorganic-email-api');
    const result = await dispatchUnorganicEmails(payload as any);
    const delivered = (result.sent || 0) + (result.suppressed || 0);
    return { success: Boolean(result.ok && delivered > 0) };
  }
}
