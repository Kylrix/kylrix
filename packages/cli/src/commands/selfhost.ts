import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pc from 'picocolors';
import { getConfigDir, switchServer } from '../config';
import { printError, printInfo, printJson, printSuccess, printWarning } from '../formatter';
import { buildChildEnv } from '../lib/security/child-env';

const DEFAULT_PORT = 5003;
const DEFAULT_IMAGE = 'ghcr.io/kylrix/kylrix:latest';
const DEFAULT_CONTAINER = 'kylrix';
const DEFAULT_VOLUME = 'kylrix-data';

let containerRuntime = 'docker';

interface SelfhostOptions {
  port?: string | number;
  name?: string;
  build?: boolean;
  noStart?: boolean;
  image?: string;
  json?: boolean;
}

interface SelfhostResult {
  baseUrl: string;
  cliUrl: string;
  port: number;
  container: string;
  volume: string;
  image: string;
  started: boolean;
  reused: boolean;
}

function getSelfhostDir(): string {
  return path.join(getConfigDir(), 'selfhost');
}

function getEnvFile(): string {
  return path.join(getSelfhostDir(), 'env');
}

function readEnvFile(): Record<string, string> {
  try {
    const raw = fs.readFileSync(getEnvFile(), 'utf8');
    const out: Record<string, string> = {};
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      out[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
    }
    return out;
  } catch {
    return {};
  }
}

function writeEnvFile(values: Record<string, string>): void {
  const dir = getSelfhostDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const body = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const file = getEnvFile();
  fs.writeFileSync(file, `${body}\n`, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {}
}

function ensureSecret(values: Record<string, string>, key: string): string {
  const existing = (values[key] || process.env[key] || '').trim();
  if (existing) return existing;
  return crypto.randomBytes(32).toString('hex');
}

function runContainer(args: string[], capture = false): { ok: boolean; output: string } {
  const result = spawnSync(containerRuntime, args, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
    env: buildChildEnv(process.env),
  });
  return {
    ok: result.status === 0,
    output: `${result.stdout || ''}${result.stderr || ''}`.trim(),
  };
}

function requireContainerRuntime(): void {
  const preferred = (process.env.KYLRIX_CONTAINER_RUNTIME || '').trim();
  const candidates = preferred ? [preferred] : ['docker', 'podman'];

  for (const runtime of candidates) {
    const probe = spawnSync(runtime, ['--version'], {
      encoding: 'utf8',
      env: buildChildEnv(process.env),
    });
    if (probe.status !== 0) continue;
    containerRuntime = runtime;
    const info = runContainer(['info'], true);
    if (info.ok) return;
  }

  throw new Error(
    'No working container runtime found. Install Docker or Podman, start it, and try again ' +
      '(or set KYLRIX_CONTAINER_RUNTIME=docker|podman).',
  );
}

function containerState(container: string): {
  exists: boolean;
  running: boolean;
  hostPort?: string;
  imageId?: string;
} {
  const exists = runContainer(['container', 'inspect', container], true);
  if (!exists.ok) return { exists: false, running: false };
  const running = runContainer(['container', 'inspect', '-f', '{{.State.Running}}', container], true);
  const port = runContainer(
    ['container', 'inspect', '-f', '{{with index .HostConfig.PortBindings "3000/tcp"}}{{range .}}{{.HostPort}}{{end}}{{end}}', container],
    true,
  );
  const image = runContainer(['container', 'inspect', '-f', '{{.Image}}', container], true);
  return {
    exists: true,
    running: running.output === 'true',
    hostPort: port.ok ? port.output.trim() || undefined : undefined,
    imageId: image.ok ? image.output.trim() || undefined : undefined,
  };
}

function resolveImageId(image: string): string | undefined {
  const result = runContainer(['image', 'inspect', '-f', '{{.Id}}', image], true);
  return result.ok ? result.output.trim() || undefined : undefined;
}

async function waitForHealth(baseUrl: string, timeoutMs = 120_000): Promise<boolean> {
  const healthUrl = new URL('/api/health', baseUrl);
  // Rootless Podman publishes IPv4 only; Node may resolve localhost to ::1.
  if (healthUrl.hostname === 'localhost') healthUrl.hostname = '127.0.0.1';
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(healthUrl, {
        signal: AbortSignal.timeout(3_000),
      });
      if (res.ok) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return false;
}

export async function selfhostCommand(opts: SelfhostOptions): Promise<void> {
  const port = Number(opts.port || DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    printError(`Invalid port: ${opts.port}`);
    process.exit(1);
  }

  const baseUrl = `http://localhost:${port}`;
  // Rootless Podman publishes IPv4 only; Node fetch may resolve localhost to ::1.
  const cliUrl = `http://127.0.0.1:${port}`;
  const container = DEFAULT_CONTAINER;
  const volume = DEFAULT_VOLUME;
  const name = (opts.name || 'Kylrix').trim() || 'Kylrix';
  const containerName = container;

  const values = readEnvFile();
  values.APP_PORT = String(port);
  values.APP_URL = baseUrl;
  values.NAME = name;
  values.SELFHOSTED = 'true';
  values.TURSO_DATABASE_URL = 'file:/app/data/kylrix.db';
  values.TURSO_AUTH_TOKEN = '';
  values.BETTER_AUTH_URL = baseUrl;
  values.NEXT_PUBLIC_APP_URL = baseUrl;
  values.NEXT_PUBLIC_APP_URI = baseUrl;
  values.NEXT_PUBLIC_ORIGIN = baseUrl;
  values.AUTH_EMAIL_PASSWORD_SIGNUP = values.AUTH_EMAIL_PASSWORD_SIGNUP || 'true';
  values.AUTH_PASSKEY_SIGNUP = values.AUTH_PASSKEY_SIGNUP || 'false';
  values.AUTH_PASSWORDLESS_MODE = values.AUTH_PASSWORDLESS_MODE || 'false';
  values.PRICING_TIERS_ENABLED = 'false';
  values.BETTER_AUTH_SECRET = ensureSecret(values, 'BETTER_AUTH_SECRET');
  values.KYLRIX_MEK = ensureSecret(values, 'KYLRIX_MEK');
  values.KYLRIX_INTERNAL_JOBS_SECRET = ensureSecret(values, 'KYLRIX_INTERNAL_JOBS_SECRET');
  values.ATTACHMENT_URL_SIGNING_SECRET = ensureSecret(values, 'ATTACHMENT_URL_SIGNING_SECRET');
  writeEnvFile(values);

  if (opts.noStart) {
    switchServer(cliUrl);
    if (opts.json) {
      printJson({
        baseUrl,
        cliUrl,
        port,
        container,
        volume,
        image: opts.image || DEFAULT_IMAGE,
        started: false,
        reused: false,
      } satisfies SelfhostResult);
      return;
    }
    printSuccess(`Self-host base URI saved: ${pc.cyan(baseUrl)}`);
    printInfo('Skipped container startup (--no-start).');
    printInfo(`Secrets are stored in ${pc.dim(getEnvFile())} (0600).`);
    return;
  }

  const shouldBuild = Boolean(opts.build);
  const quiet = Boolean(opts.json);
  let image = opts.image || DEFAULT_IMAGE;
  let reused = false;
  let started = false;

  if (!opts.json) {
    console.log();
    console.log(pc.bold('Kylrix Self-Host'));
  }

  requireContainerRuntime();

  if (shouldBuild) {
    const dockerfile = path.join(process.cwd(), 'Dockerfile');
    if (!fs.existsSync(dockerfile)) {
      printError('--build requires a checkout of the Kylrix repository (Dockerfile not found).');
      process.exit(1);
    }
    if (!opts.json) printInfo('Building a local image from the current checkout...');
    const build = runContainer([
      'build',
      '-t',
      'kylrix-selfhost:local',
      '--build-arg',
      `NAME=${name}`,
      '--build-arg',
      `APP_URL=${baseUrl}`,
      '--build-arg',
      'NEXT_PUBLIC_SELFHOSTED=true',
      '.',
    ], quiet);
    if (!build.ok) {
      printError('Container image build failed.');
      process.exit(1);
    }
    image = 'kylrix-selfhost:local';
  } else if (name !== 'Kylrix') {
    printWarning(
      `Custom NAME="${name}" requires a local build because client branding is compiled into the image.`,
    );
    printInfo('Re-run with --build from a repository checkout to use a custom name.');
    process.exit(1);
  } else if (!opts.json) {
    printInfo(`Pulling ${pc.cyan(image)}...`);
    const pull = runContainer(['pull', image], quiet);
    if (!pull.ok) {
      printWarning('Could not pull the image. Attempting to use a cached copy.');
    }
  }

  const desiredImageId = resolveImageId(image);
  let state = containerState(containerName);
  if (state.exists && state.imageId && desiredImageId && state.imageId !== desiredImageId) {
    if (!opts.json) printInfo(`Updating ${containerName} to the latest image (volume preserved)...`);
    const remove = runContainer(['rm', '-f', containerName], true);
    if (!remove.ok) {
      printError(`Failed to replace the existing container: ${remove.output}`);
      process.exit(1);
    }
    state = { exists: false, running: false };
  }

  if (state.exists) {
    if (state.hostPort && Number(state.hostPort) !== port) {
      printError(
        `Container "${containerName}" is already bound to port ${state.hostPort}. ` +
          `Remove it with \`${containerRuntime} rm -f ${containerName}\` or pick the existing port.`,
      );
      process.exit(1);
    }
    if (state.running) {
      reused = true;
      started = true;
      if (!opts.json) printInfo(`Reusing running container ${pc.cyan(containerName)}.`);
    } else {
      if (!opts.json) printInfo(`Starting existing container ${pc.cyan(containerName)}...`);
      const start = runContainer(['start', containerName]);
      if (!start.ok) {
        printError('Failed to start the existing container.');
        process.exit(1);
      }
      started = true;
    }
  } else {
    if (!opts.json) printInfo(`Starting ${pc.cyan(name)} on port ${pc.bold(String(port))}...`);
    const run = runContainer([
      'run',
      '-d',
      '--name',
      containerName,
      '--restart',
      'unless-stopped',
      '-p',
      `${port}:3000`,
      '-v',
      `${volume}:/app/data`,
      '--env-file',
      getEnvFile(),
      image,
    ], quiet);
    if (!run.ok) {
      printError(`Failed to start the self-hosted container: ${run.output}`);
      process.exit(1);
    }
    started = true;
  }

  if (!opts.json) printInfo('Waiting for the health endpoint...');
  const healthy = started ? await waitForHealth(cliUrl) : false;

  switchServer(cliUrl);
  const result: SelfhostResult = {
    baseUrl,
    cliUrl,
    port,
    container: containerName,
    volume,
    image,
    started,
    reused,
  };

  if (opts.json) {
    printJson(result);
    if (!healthy) process.exit(1);
    return;
  }

  if (!healthy) {
    printError(`Container started but ${baseUrl}/api/health did not respond in time.`);
    printInfo(`Check logs: ${pc.dim(`${containerRuntime} logs ${containerName}`)}`);
    process.exit(1);
  }

  printSuccess(`Self-hosted ${pc.bold(name)} is ready at ${pc.cyan(baseUrl)}`);
  printInfo(`CLI base URI switched to ${pc.cyan(cliUrl)}.`);
  printInfo(`Data volume: ${pc.dim(volume)} (SQLite at /app/data/kylrix.db)`);
  printInfo(`Logs: ${pc.dim(`${containerRuntime} logs -f ${containerName}`)}`);
  printInfo(`Create the first account in the browser, then run \`kylrix login\`.`);
}
