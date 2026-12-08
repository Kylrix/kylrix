import { Kelviq, environmentFromEnv } from '@kelviq/node-sdk';

let cachedClient: Kelviq | null = null;

export function isKelviqConfigured(): boolean {
  return Boolean(process.env.KELVIQ_SERVER_API_KEY?.trim());
}

export function getKelviqClient(): Kelviq {
  const accessToken = process.env.KELVIQ_SERVER_API_KEY?.trim();
  if (!accessToken) {
    throw new Error('KELVIQ_SERVER_API_KEY is not configured');
  }
  if (!cachedClient) {
    cachedClient = new Kelviq({
      accessToken,
      environment: environmentFromEnv(process.env.KELVIQ_ENV),
    });
  }
  return cachedClient;
}
