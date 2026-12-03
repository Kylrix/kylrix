#!/usr/bin/env node
/**
 * Deploy the Kylrix scheduler cron worker to Cloudflare.
 *
 * Requires a token with Workers Scripts:Edit on the target account:
 *   CLOUDFLARE_API (or CLOUDFLARE_API_TOKEN)
 *   CLOUDFLARE_ACCOUNT_ID
 *   KYLRIX_INTERNAL_JOBS_SECRET (shared with the Next.js app)
 *   KYLRIX_SCHEDULER_APP_URL (production app origin)
 *
 * Usage: node workers/scheduler-cron/deploy.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[match[1]] = value;
  }
  return out;
}

const fileEnv = { ...readEnvFile(path.join(root, '.env')), ...readEnvFile(path.join(root, '.env.local')) };
const env = { ...fileEnv, ...process.env };

const token = env.CLOUDFLARE_API || env.CLOUDFLARE_API_TOKEN;
const accountId = env.CLOUDFLARE_ACCOUNT_ID;
const jobsSecret = env.KYLRIX_INTERNAL_JOBS_SECRET;
const appUrl = (env.KYLRIX_SCHEDULER_APP_URL || env.BETTER_AUTH_URL || 'https://www.kylrix.space').replace(/\/+$/, '');
const workerName = env.KYLRIX_SCHEDULER_WORKER || 'kylrix-scheduler';
const cron = env.KYLRIX_SCHEDULER_CRON || '* * * * *';

if (!token) throw new Error('Missing CLOUDFLARE_API / CLOUDFLARE_API_TOKEN.');
if (!accountId) throw new Error('Missing CLOUDFLARE_ACCOUNT_ID.');
if (!jobsSecret || jobsSecret.length < 32) throw new Error('Missing KYLRIX_INTERNAL_JOBS_SECRET (min 32 chars).');

const api = `https://api.cloudflare.com/client/v4/accounts/${accountId}`;
const auth = { Authorization: `Bearer ${token}` };

async function cf(pathname, init = {}) {
  const response = await fetch(`${api}${pathname}`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {}
  return { response, body };
}

function fail(label, result) {
  const errors = (result.body?.errors || []).map((error) => `${error.code || ''} ${error.message || ''}`.trim());
  throw new Error(`${label} failed (${result.response.status}): ${errors.join(' | ') || result.response.statusText}`);
}

const script = fs.readFileSync(path.join(here, 'worker.mjs'), 'utf8');
const form = new FormData();
form.set(
  'metadata',
  new Blob(
    [
      JSON.stringify({
        main_module: 'worker.mjs',
        compatibility_date: '2026-01-01',
        observability: { enabled: true },
      }),
    ],
    { type: 'application/json' },
  ),
);
form.set('worker.mjs', new Blob([script], { type: 'application/javascript+module' }), 'worker.mjs');

const upload = await cf(`/workers/scripts/${workerName}`, { method: 'PUT', body: form });
if (!upload.body?.success) fail('Worker upload', upload);
console.log(`uploaded ${workerName}`);

for (const [name, text] of [
  ['KYLRIX_APP_URL', appUrl],
  ['KYLRIX_JOBS_SECRET', jobsSecret],
]) {
  let result = await cf(`/workers/scripts/${workerName}/secrets`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, text, type: 'secret_text' }),
  });
  if (!result.body?.success) {
    const secretForm = new FormData();
    secretForm.set('name', name);
    secretForm.set('text', text);
    secretForm.set('type', 'secret_text');
    result = await cf(`/workers/scripts/${workerName}/secrets`, { method: 'PUT', body: secretForm });
  }
  if (!result.body?.success) fail(`Secret ${name}`, result);
  console.log(`secret set ${name}`);
}

const schedule = await cf(`/workers/scripts/${workerName}/schedules`, {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ schedules: [{ cron }] }),
});
if (!schedule.body?.success) fail('Cron schedule', schedule);
console.log(`cron ${cron} -> ${appUrl}/api/internal/runtime-functions`);
