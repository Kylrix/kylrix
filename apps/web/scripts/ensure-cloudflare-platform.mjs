#!/usr/bin/env node
/**
 * Idempotently provisions the Cloudflare resources the Worker expects before
 * deployment: Queues, zone WAF/rate-limit/cache rules, and an optional
 * Workers Logpush job when a destination is configured.
 */
const API_BASE = 'https://api.cloudflare.com/client/v4';

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const zoneName = (process.env.KYLRIX_ZONE || 'kylrix.tech').trim().toLowerCase();
const logpushDestination = process.env.CLOUDFLARE_LOGPUSH_DESTINATION?.trim();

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
    const details = body?.errors?.map((error) => `${error.code || ''}: ${error.message}`.trim()).join('; ');
    const error = new Error(
      `Cloudflare API ${init.method || 'GET'} ${path} failed (${response.status}): ${details || response.statusText}`,
    );
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body?.result;
}

async function ensureQueue(name) {
  const queues = await api(`/accounts/${accountId}/queues?per_page=100`);
  const list = Array.isArray(queues) ? queues : [];
  const existing = list.find((queue) => queue?.queue_name === name || queue?.name === name);
  if (existing) {
    console.log(`Queue already exists: ${name}`);
    return existing;
  }
  try {
    const created = await api(`/accounts/${accountId}/queues`, {
      method: 'POST',
      body: JSON.stringify({ queue_name: name }),
    });
    console.log(`Created queue: ${name}`);
    return created;
  } catch (error) {
    const text = `${error.message} ${JSON.stringify(error.body || {})}`.toLowerCase();
    if (error.status === 409 || text.includes('already exists')) {
      console.log(`Queue already exists: ${name}`);
      return null;
    }
    throw error;
  }
}

const RULE_FIELDS = [
  'action',
  'action_parameters',
  'expression',
  'description',
  'enabled',
  'ref',
  'ratelimit',
  'logging',
];

function sanitizeRule(rule) {
  const next = {};
  for (const field of RULE_FIELDS) {
    if (rule?.[field] !== undefined) next[field] = rule[field];
  }
  return next;
}

async function getEntrypoint(zoneId, phase) {
  try {
    const ruleset = await api(`/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`);
    return Array.isArray(ruleset?.rules) ? ruleset.rules : [];
  } catch (error) {
    if (error.status === 404) return [];
    throw error;
  }
}

async function replaceEntrypoint(zoneId, phase, description, managedRules, managedRefs) {
  const existing = await getEntrypoint(zoneId, phase);
  const preserved = existing
    .filter((rule) => !managedRefs.has(rule?.ref))
    .map(sanitizeRule);
  const rules = [...preserved, ...managedRules];
  await api(`/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`, {
    method: 'PUT',
    body: JSON.stringify({ description, rules }),
  });
  console.log(`Synced ${phase} (${managedRules.length} managed rule(s), ${preserved.length} preserved)`);
}

function isMethodExpressionSafe(tier) {
  return tier === 'business' || tier === 'enterprise';
}

function rateLimitRule({ tier, ref, description, expression, requests, period, mitigation }) {
  const rule = {
    ref,
    description,
    expression,
    action: 'block',
    enabled: true,
    ratelimit: {
      characteristics: ['cf.colo.id', 'ip.src'],
      period,
      requests_per_period: requests,
      mitigation_timeout: mitigation,
    },
  };
  if (tier !== 'free') {
    rule.action_parameters = {
      response: {
        status_code: 429,
        content_type: 'application/json',
        content: '{"error":"rate_limited","message":"Too many requests. Try again shortly."}',
      },
    };
  }
  return rule;
}

function buildRateLimitRules(tier) {
  const path = 'http.request.uri.path';
  const methodSafe = isMethodExpressionSafe(tier);
  const authStrictPaths = `(starts_with(${path}, "/api/auth/sign-in") or starts_with(${path}, "/api/auth/sign-up") or starts_with(${path}, "/api/auth/email-otp") or starts_with(${path}, "/api/auth/request-password-reset") or starts_with(${path}, "/api/auth/reset-password") or starts_with(${path}, "/api/auth/change-password") or starts_with(${path}, "/api/auth/oauth2/register") or ${path} eq "/api/v1/auth/signin" or ${path} eq "/api/v1/auth/login" or ${path} eq "/api/v1/auth/signup" or ${path} eq "/api/v1/auth/register")`;
  const authStrictExpr = methodSafe
    ? `http.request.method eq "POST" and ${authStrictPaths}`
    : authStrictPaths;
  const authExpr = `starts_with(${path}, "/api/auth/") or starts_with(${path}, "/api/v1/auth/") or starts_with(${path}, "/oauth/") or ${path} eq "/login" or ${path} eq "/sign-in" or starts_with(${path}, "/login/") or starts_with(${path}, "/sign-in/") or starts_with(${path}, "/join/")`;
  const mcpExpr = `${path} eq "/mcp" or ${path} eq "/api/mcp" or ${path} eq "/api/v1/mcp" or starts_with(${path}, "/api/v1/mcp/")`;
  const apiExpr = `starts_with(${path}, "/api/")`;
  const publicExpr = `starts_with(${path}, "/api/v1/public/") or starts_with(${path}, "/api/v1/vault/public/") or starts_with(${path}, "/api/v1/pairing/") or starts_with(${path}, "/api/v1/notes/public/") or starts_with(${path}, "/api/v1/ideas/public/")`;
  const pageExpr = methodSafe
    ? `(http.request.method eq "GET" or http.request.method eq "HEAD") and not starts_with(${path}, "/api/") and not starts_with(${path}, "/.well-known/") and not starts_with(${path}, "/assets/") and not starts_with(${path}, "/brand/")`
    : `not starts_with(${path}, "/api/") and not starts_with(${path}, "/.well-known/") and not starts_with(${path}, "/assets/") and not starts_with(${path}, "/brand/")`;

  if (tier === 'free') {
    return [
      rateLimitRule({
        tier,
        ref: 'kylrix-rl-api',
        description: 'Rate limit API and MCP bursts per client IP',
        expression: `starts_with(${path}, "/api/") or ${path} eq "/mcp"`,
        requests: 120,
        period: 10,
        mitigation: 10,
      }),
    ];
  }

  const all = {
    authStrict: rateLimitRule({
      tier,
      ref: 'kylrix-rl-auth-strict',
      description: 'Rate limit auth sign-in and sign-up attempts per client IP',
      expression: authStrictExpr,
      requests: 30,
      period: 60,
      mitigation: 60,
    }),
    auth: rateLimitRule({
      tier,
      ref: 'kylrix-rl-auth',
      description: 'Rate limit auth, OAuth, and login traffic per client IP',
      expression: authExpr,
      requests: 120,
      period: 60,
      mitigation: 60,
    }),
    mcp: rateLimitRule({
      tier,
      ref: 'kylrix-rl-mcp',
      description: 'Rate limit MCP requests per client IP',
      expression: mcpExpr,
      requests: 300,
      period: 60,
      mitigation: 60,
    }),
    api: rateLimitRule({
      tier,
      ref: 'kylrix-rl-api',
      description: 'Rate limit API requests per client IP',
      expression: apiExpr,
      requests: 300,
      period: 60,
      mitigation: 60,
    }),
    publicShare: rateLimitRule({
      tier,
      ref: 'kylrix-rl-public-share',
      description: 'Rate limit public share and pairing lookups per client IP',
      expression: publicExpr,
      requests: 60,
      period: 60,
      mitigation: 60,
    }),
    pages: rateLimitRule({
      tier,
      ref: 'kylrix-rl-pages',
      description: 'Rate limit page navigation per client IP',
      expression: pageExpr,
      requests: 300,
      period: 60,
      mitigation: 60,
    }),
  };

  if (tier === 'pro') return [all.auth, all.api];
  if (tier === 'business') return [all.authStrict, all.auth, all.mcp, all.api, all.publicShare];
  return [all.authStrict, all.auth, all.mcp, all.api, all.publicShare, all.pages];
}

async function syncZoneRules() {
  const zones = await api(`/zones?name=${encodeURIComponent(zoneName)}`);
  const zone = Array.isArray(zones) ? zones[0] : null;
  if (!zone?.id) throw new Error(`Cloudflare zone not found: ${zoneName}`);

  let planName = String(zone.plan?.name || zone.plan?.id || '').toLowerCase();
  if (!planName) {
    const detail = await api(`/zones/${zone.id}`);
    planName = String(detail?.plan?.name || detail?.plan?.id || '').toLowerCase();
  }
  const tier = planName.includes('enterprise')
    ? 'enterprise'
    : planName.includes('business')
      ? 'business'
      : planName.includes('pro')
        ? 'pro'
        : 'free';
  console.log(`Zone ${zoneName} (${zone.id}) plan tier: ${tier}${planName ? ` (${planName})` : ''}`);

  const rateRules = buildRateLimitRules(tier);
  await replaceEntrypoint(
    zone.id,
    'http_ratelimit',
    `Rate limits for ${zoneName}`,
    rateRules,
    new Set(rateRules.map((rule) => rule.ref)),
  );

  const wafRules = [
    {
      ref: 'kylrix-waf-auth-challenge',
      description: 'Managed challenge on browser auth entry pages',
      expression:
        'http.request.method eq "GET" and (http.request.uri.path eq "/login" or http.request.uri.path eq "/sign-in" or starts_with(http.request.uri.path, "/login/") or starts_with(http.request.uri.path, "/sign-in/") or starts_with(http.request.uri.path, "/join/") or http.request.uri.path eq "/oauth/consent") and not http.request.uri.path eq "/login/agentid"',
      action: 'managed_challenge',
      enabled: true,
    },
    {
      ref: 'kylrix-waf-block-dev',
      description: 'Block development diagnostics endpoints in production',
      expression: 'starts_with(http.request.uri.path, "/api/dev/")',
      action: 'block',
      enabled: true,
    },
  ];
  await replaceEntrypoint(
    zone.id,
    'http_request_firewall_custom',
    `WAF rules for ${zoneName}`,
    wafRules,
    new Set(wafRules.map((rule) => rule.ref)),
  );

  const cacheRules = [
    {
      ref: 'kylrix-cache-static-assets',
      description: 'Cache immutable static assets at the edge',
      expression:
        'http.request.method eq "GET" and (starts_with(http.request.uri.path, "/assets/") or starts_with(http.request.uri.path, "/brand/"))',
      action: 'set_cache_settings',
      action_parameters: {
        cache: true,
        edge_ttl: { mode: 'override_origin', default: 604800 },
      },
      enabled: true,
    },
    {
      ref: 'kylrix-cache-public-metadata',
      description: 'Cache public metadata endpoints using origin cache headers',
      expression:
        'http.request.method eq "GET" and (http.request.uri.path eq "/robots.txt" or http.request.uri.path eq "/sitemap.xml" or starts_with(http.request.uri.path, "/.well-known/"))',
      action: 'set_cache_settings',
      action_parameters: {
        cache: true,
        edge_ttl: { mode: 'respect_origin' },
      },
      enabled: true,
    },
  ];
  await replaceEntrypoint(
    zone.id,
    'http_request_cache_settings',
    `Cache rules for ${zoneName}`,
    cacheRules,
    new Set(cacheRules.map((rule) => rule.ref)),
  );

  return zone;
}

async function ensureLogpushJob() {
  if (!logpushDestination) {
    console.log('Skipping Logpush job creation: CLOUDFLARE_LOGPUSH_DESTINATION is not configured');
    return;
  }
  const jobs = await api(`/accounts/${accountId}/logpush/jobs?per_page=100`);
  const list = Array.isArray(jobs) ? jobs : [];
  const existing = list.find(
    (job) => job?.name === 'kylrix-workers-trace-events' || job?.dataset === 'workers_trace_events',
  );
  if (existing) {
    console.log(`Logpush job already exists: ${existing.id || existing.name}`);
    return;
  }
  try {
    const created = await api(`/accounts/${accountId}/logpush/jobs`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'kylrix-workers-trace-events',
        dataset: 'workers_trace_events',
        destination_conf: logpushDestination,
        enabled: true,
        output_options: {
          field_names: [
            'EventTimestampMs',
            'Outcome',
            'Event',
            'Logs',
            'Exceptions',
            'ScriptName',
            'DispatchNamespace',
            'ScriptTags',
            'EventType',
            'Request',
            'Response',
            'RayID',
          ],
        },
      }),
    });
    console.log(`Created Logpush job: ${created?.id || 'unknown'}`);
  } catch (error) {
    const codes = Array.isArray(error.body?.errors)
      ? error.body.errors.map((entry) => entry?.code)
      : [];
    const text = `${error.message} ${JSON.stringify(error.body || {})}`.toLowerCase();
    if (codes.includes(10023) || (error.status === 403 && text.includes('logpush'))) {
      console.log('Skipping Logpush job creation: account is not entitled to Logpush');
      return;
    }
    throw error;
  }
}

await ensureQueue('kylrix-jobs');
await ensureQueue('kylrix-jobs-dlq');
await syncZoneRules();
await ensureLogpushJob();
