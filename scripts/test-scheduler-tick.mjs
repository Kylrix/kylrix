#!/usr/bin/env node
/**
 * Fires one scheduler tick against a running app (defaults to localhost:3005).
 * Run after creating a goal with a near-term deadline:
 *   node scripts/test-scheduler-tick.mjs
 *
 * Env: KYLRIX_INTERNAL_JOBS_SECRET (required), KYLRIX_TEST_APP_URL (optional),
 *      KYLRIX_TEST_BATCH (optional, default 8)
 */
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key] !== undefined) continue;
    let value = raw.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

const secret = process.env.KYLRIX_INTERNAL_JOBS_SECRET || '';
if (secret.length < 32) {
  console.error('KYLRIX_INTERNAL_JOBS_SECRET is missing or shorter than 32 chars.');
  process.exit(1);
}

const baseUrl = (
  process.env.KYLRIX_TEST_APP_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'http://localhost:3005'
).replace(/\/+$/, '');
const batchSize = Math.max(1, Number(process.env.KYLRIX_TEST_BATCH) || 8);
const timeoutMs = Math.max(5_000, Number(process.env.KYLRIX_TEST_TIMEOUT_MS) || 90_000);

const url = `${baseUrl}/api/internal/runtime-functions`;
console.log(`POST ${url} (batchSize=${batchSize})`);

try {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-kylrix-jobs-secret': secret,
    },
    body: JSON.stringify({ job: 'run_scheduled_jobs', payload: { batchSize } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  console.log(`HTTP ${response.status}`);
  console.log(text || '(empty body)');
  process.exit(response.ok ? 0 : 1);
} catch (error) {
  console.error(`Tick request failed: ${error?.message || error}`);
  process.exit(1);
}
