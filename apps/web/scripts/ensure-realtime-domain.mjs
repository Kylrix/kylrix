#!/usr/bin/env node
/**
 * Ensures the realtime Durable Objects worker is reachable on the canonical
 * realtime.kylrix.tech custom hostname, preserving any legacy hostname.
 */
const API_BASE = 'https://api.cloudflare.com/client/v4';

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const zoneName = (process.env.KYLRIX_ZONE || 'kylrix.tech').trim().toLowerCase();
const canonicalHost = (process.env.REALTIME_CANONICAL_HOST || `realtime.${zoneName}`)
  .trim()
  .toLowerCase();
const legacyHost = (process.env.REALTIME_LEGACY_HOST || 'realtime.kylrix.space')
  .trim()
  .toLowerCase();
const fallbackService = (process.env.REALTIME_WORKER_SERVICE || 'kylrix-realtime').trim();

if (!token) throw new Error('CLOUDFLARE_API_TOKEN is required');
if (!accountId) throw new Error('CLOUDFLARE_ACCOUNT_ID is required');

async function api(path, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) {
    const details = body?.errors
      ?.map((error) => `${error.code || ''}: ${error.message}`.trim())
      .join('; ');
    const error = new Error(
      `Cloudflare API ${init.method || 'GET'} ${path} failed (${response.status}): ${details || response.statusText}`,
    );
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body?.result;
}

const zones = await api(`/zones?name=${encodeURIComponent(zoneName)}`);
const zone = Array.isArray(zones) ? zones[0] : null;
if (!zone?.id) throw new Error(`Cloudflare zone not found: ${zoneName}`);

const domains = await api(`/accounts/${accountId}/workers/domains?per_page=100`);
const list = Array.isArray(domains) ? domains : [];
const existingCanonical = list.find((entry) => entry?.hostname === canonicalHost);
if (existingCanonical) {
  console.log(
    `Realtime custom domain already attached: ${canonicalHost} -> ${existingCanonical.service}`,
  );
  process.exit(0);
}

const legacy = list.find((entry) => entry?.hostname === legacyHost);
const service = legacy?.service || fallbackService;
if (!service) {
  throw new Error(
    `Could not determine realtime worker service from ${legacyHost}; set REALTIME_WORKER_SERVICE`,
  );
}
const environment = legacy?.environment || 'production';

await api(`/accounts/${accountId}/workers/domains`, {
  method: 'PUT',
  body: JSON.stringify({
    environment,
    hostname: canonicalHost,
    service,
    zone_id: zone.id,
  }),
});
console.log(`Attached realtime custom domain: ${canonicalHost} -> ${service}`);
