/**
 * Public base URL for notification links. Never returns localhost: links are
 * opened from email/Telegram clients where a dev host is unusable.
 */
export function notificationAppBaseUrl(): string {
  const candidates = [
    process.env.KYLRIX_NOTIFICATION_APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    'https://www.kylrix.space',
  ];

  for (const value of candidates) {
    if (!value) continue;
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.endsWith('.local')) {
        continue;
      }
      return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
    } catch {}
  }

  return 'https://www.kylrix.space';
}
