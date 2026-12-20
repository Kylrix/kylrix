#!/usr/bin/env node
/**
 * Starts the dev server with environment variables injected at runtime by the
 * Kylrix CLI. The repo stores no secret values: `kylrix exec` resolves the
 * encrypted bundle from root `kylrix.json` (created by `kylrix init`), then
 * falls back to `SECRETS_ID` in `.env.local`/`.env` or the repo's bundle. The
 * CLI decrypts into the child process only.
 */
import { spawn } from 'node:child_process';

const command = process.argv.slice(2);
const args = command.length > 0 ? command : ['vite', 'dev', '--port', '3005'];

// The CLI may be pointed at localhost:3005 to dogfood this dev server, which
// cannot answer the secret lookup before it starts. Resolve repo envs from the
// hosted API unless an explicit override is supplied.
const secretsApiUrl = (process.env.KYLRIX_SECRETS_API_URL || 'https://kylrix.tech').replace(/\/+$/, '');

const child = spawn('kylrix', ['--url', secretsApiUrl, 'exec', '--', ...args], {
  stdio: 'inherit',
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
