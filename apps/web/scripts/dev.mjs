#!/usr/bin/env node
/**
 * Starts the dev server with environment variables injected at runtime by the
 * Kylrix CLI. The repo stores no secret values: `.env.local` holds only
 * SECRETS_ID, and the CLI decrypts the bundle into the child process only.
 *
 * Works with both `kylrix exec <id> -- <cmd>` (CLI <=1.0.43) and the patched
 * `kylrix exec -- <cmd>` form, so we always pass the id explicitly.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const envPath = new URL('../.env.local', import.meta.url);

function resolveSecretsId() {
  if (process.env.SECRETS_ID) return process.env.SECRETS_ID.trim();
  try {
    const line = readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((entry) => /^\s*(?:export\s+)?SECRETS_ID\s*=/.test(entry));
    if (!line) return '';
    return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  } catch {
    return '';
  }
}

const secretsId = resolveSecretsId();
if (!secretsId) {
  console.error(
    'SECRETS_ID is missing. Run `kylrix env push` in the Kylrix repo, then copy the id into tanstack/apps/web/.env.local.'
  );
  process.exit(1);
}

const command = process.argv.slice(2);
const args = command.length > 0 ? command : ['vite', 'dev', '--port', '3005'];

// The CLI may be pointed at localhost:3005 to dogfood this dev server, which
// cannot answer the secret lookup before it starts. Resolve repo envs from the
// hosted API unless an explicit override is supplied.
const secretsApiUrl = (process.env.KYLRIX_SECRETS_API_URL || 'https://www.kylrix.space').replace(/\/+$/, '');

const child = spawn('kylrix', ['--url', secretsApiUrl, 'exec', secretsId, '--', ...args], {
  stdio: 'inherit',
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
