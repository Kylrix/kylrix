#!/usr/bin/env node
/**
 * Ensures the zone-level Redirect Rule that sends the legacy domain to the
 * canonical origin. Runs before the Worker deploy so a missing API permission
 * never leaves the site without a redirect.
 */
const API_BASE = 'https://api.cloudflare.com/client/v4';
const PHASE = 'http_request_dynamic_redirect';
const RULE_REF = 'kylrix-space-to-tech';

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const zoneName = (process.env.REDIRECT_ZONE || 'kylrix.space').trim().toLowerCase();
const targetOrigin = (process.env.REDIRECT_TARGET || 'https://kylrix.tech').replace(/\/+$/, '');

if (!token) {
  throw new Error('CLOUDFLARE_API_TOKEN is required');
}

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
    const details = body?.errors?.map((error) => error.message).join('; ');
    const error = new Error(
      `Cloudflare API ${init.method || 'GET'} ${path} failed (${response.status}): ${details || response.statusText}`
    );
    error.status = response.status;
    throw error;
  }
  return body?.result;
}

const zones = await api(`/zones?name=${encodeURIComponent(zoneName)}`);
const zone = Array.isArray(zones) ? zones[0] : null;
if (!zone?.id) {
  throw new Error(`Cloudflare zone not found: ${zoneName}`);
}

let existingRules = [];
try {
  const ruleset = await api(`/zones/${zone.id}/rulesets/phases/${PHASE}/entrypoint`);
  existingRules = Array.isArray(ruleset?.rules) ? ruleset.rules : [];
} catch (error) {
  if (error.status !== 404) throw error;
}

const preservedRules = existingRules
  .filter((rule) => rule.ref !== RULE_REF)
  .map((rule) => {
    const next = {
      action: rule.action,
      action_parameters: rule.action_parameters,
      expression: rule.expression,
      description: rule.description,
      enabled: rule.enabled,
    };
    if (rule.ref) next.ref = rule.ref;
    return next;
  });

const redirectRule = {
  ref: RULE_REF,
  description: `Redirect ${zoneName} to ${targetOrigin} preserving path and query`,
  expression: `(http.host eq "${zoneName}" or (ends_with(http.host, ".${zoneName}") and http.host ne "realtime.${zoneName}"))`,
  action: 'redirect',
  enabled: true,
  action_parameters: {
    from_value: {
      status_code: 308,
      target_url: {
        expression: `concat("${targetOrigin}", http.request.uri)`,
      },
    },
  },
};

await api(`/zones/${zone.id}/rulesets/phases/${PHASE}/entrypoint`, {
  method: 'PUT',
  body: JSON.stringify({
    description: `Redirect ${zoneName} to ${targetOrigin}`,
    rules: [...preservedRules, redirectRule],
  }),
});

console.log(`Ensured Redirect Rule "${RULE_REF}" on ${zoneName} -> ${targetOrigin}`);
