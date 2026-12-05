const configuredAppURL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3005';
const isLocalAppURL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configuredAppURL);

export const BETTER_AUTH_BASE_URL = (
  isLocalAppURL ? configuredAppURL : process.env.BETTER_AUTH_URL || configuredAppURL
).replace(/\/+$/, '');

export function getAuthBaseUrl(): string {
  return BETTER_AUTH_BASE_URL;
}
