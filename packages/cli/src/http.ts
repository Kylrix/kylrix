import { getFallbackApiUrl, isDefaultCloudApiUrl, normalizeBaseUrl } from './config';

const PROBE_TIMEOUT_MS = 3500;

function edgeBaseUrl(apiUrl: string): string {
  return normalizeBaseUrl(apiUrl);
}

function isRetryableStatus(status: number): boolean {
  return status >= 500;
}

function rewriteOrigin(url: string, baseUrl: string): string {
  const target = new URL(url);
  const base = new URL(baseUrl);
  target.protocol = base.protocol;
  target.host = base.host;
  return target.toString();
}

export function createFallbackFetch(
  apiUrl: string,
  baseFetch: typeof fetch = globalThis.fetch,
): typeof fetch {
  const primary = edgeBaseUrl(apiUrl);
  const fallback = getFallbackApiUrl();
  const canFallback =
    isDefaultCloudApiUrl(primary) &&
    !process.env.KYLRIX_DISABLE_FALLBACK?.trim() &&
    fallback !== primary;

  if (!canFallback) return baseFetch;

  const primaryOrigin = new URL(primary).origin;
  let preferFallback = false;

  const wrapped: typeof fetch = async (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    let target: URL;
    try {
      target = new URL(rawUrl);
    } catch {
      return baseFetch(input, init);
    }
    if (target.origin !== primaryOrigin) {
      return baseFetch(input, init);
    }

    if (preferFallback) {
      try {
        const res = await baseFetch(rewriteOrigin(rawUrl, fallback), init);
        if (!isRetryableStatus(res.status)) return res;
        await res.body?.cancel().catch(() => {});
        preferFallback = false;
      } catch {
        preferFallback = false;
      }
    }

    let primaryResponse: Response;
    try {
      primaryResponse = await baseFetch(rawUrl, init);
      if (!isRetryableStatus(primaryResponse.status)) return primaryResponse;
    } catch (primaryError) {
      try {
        const res = await baseFetch(rewriteOrigin(rawUrl, fallback), init);
        preferFallback = true;
        return res;
      } catch {
        throw primaryError;
      }
    }

    try {
      const fallbackRes = await baseFetch(rewriteOrigin(rawUrl, fallback), init);
      if (isRetryableStatus(fallbackRes.status)) {
        await fallbackRes.body?.cancel().catch(() => {});
        return primaryResponse;
      }
      preferFallback = true;
      return fallbackRes;
    } catch {
      return primaryResponse;
    }
  };

  return wrapped;
}

export async function probeApiUrl(apiUrl: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  const base = normalizeBaseUrl(apiUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/api/health`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'kylrix-cli' },
      signal: controller.signal,
    });
    await res.body?.cancel().catch(() => {});
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveReachableApiUrl(
  apiUrl?: string,
  opts: { probe?: typeof probeApiUrl; forceProbe?: boolean } = {},
): Promise<string> {
  const primary = edgeBaseUrl(apiUrl || '');
  const fallback = getFallbackApiUrl();
  const eligible =
    isDefaultCloudApiUrl(primary) &&
    !process.env.KYLRIX_DISABLE_FALLBACK?.trim() &&
    fallback !== primary;
  if (!eligible) return primary;

  const probe = opts.probe || probeApiUrl;
  if (await probe(primary)) return primary;
  if (await probe(fallback)) return fallback;
  return primary;
}
