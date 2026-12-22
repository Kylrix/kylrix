import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { spawn } from 'node:child_process';
import pc from 'picocolors';
import * as clack from '@clack/prompts';
import { buildChildEnv } from '../lib/security/child-env';

export const PACKAGE_NAME = '@kylrix/cli';
export const CURRENT_VERSION = '1.0.58';

const CACHE_DIR = path.join(os.homedir(), '.kylrix');
const CACHE_FILE = path.join(CACHE_DIR, 'update-cache.json');

interface UpdateCache {
  latestVersion: string;
  lastChecked: number;
}

/**
 * Compare two semver strings: returns 1 if v1 > v2, -1 if v1 < v2, 0 if equal.
 */
export function compareSemver(v1: string, v2: string): number {
  const clean1 = v1.replace(/^v/, '').split('-')[0];
  const clean2 = v2.replace(/^v/, '').split('-')[0];
  const p1 = clean1.split('.').map((n) => parseInt(n, 10) || 0);
  const p2 = clean2.split('.').map((n) => parseInt(n, 10) || 0);

  for (let i = 0; i < 3; i++) {
    const num1 = p1[i] || 0;
    const num2 = p2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

/**
 * Fast, non-blocking check against the npm registry.
 */
export async function fetchLatestVersion(timeoutMs = 2500): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(PACKAGE_NAME)}/latest`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    return data?.version || null;
  } catch {
    return null;
  }
}

export function readCachedUpdate(): UpdateCache | null {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
    return JSON.parse(raw) as UpdateCache;
  } catch {
    return null;
  }
}

export function writeCachedUpdate(latestVersion: string): void {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    const cache: UpdateCache = {
      latestVersion,
      lastChecked: Date.now(),
    };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), { encoding: 'utf-8', mode: 0o600 });
  } catch {}
}

/**
 * Detect package manager used for global CLI.
 */
export function detectPackageManager(): 'pnpm' | 'npm' | 'yarn' | 'bun' {
  const execPath = process.argv[1] || '';
  if (execPath.includes('pnpm') || process.env.PNPM_HOME) return 'pnpm';
  if (execPath.includes('bun') || process.env.BUN_INSTALL) return 'bun';
  if (execPath.includes('yarn')) return 'yarn';
  return 'npm';
}

/**
 * Perform active upgrade command.
 */
export async function executeUpgrade(targetVersion = 'latest', opts: { silent?: boolean } = {}): Promise<void> {
  const pm = detectPackageManager();

  if (!opts.silent) {
    clack.log.step(`Installing ${PACKAGE_NAME}@${targetVersion} globally via ${pm}...`);
  }

  const installArgs: Record<string, string[]> = {
    npm: ['install', '-g', `${PACKAGE_NAME}@${targetVersion}`],
    pnpm: ['add', '-g', `${PACKAGE_NAME}@${targetVersion}`],
    yarn: ['global', 'add', `${PACKAGE_NAME}@${targetVersion}`],
    bun: ['add', '-g', `${PACKAGE_NAME}@${targetVersion}`],
  };

  const args = installArgs[pm] || installArgs.npm;

  return new Promise((resolve, reject) => {
    const child = spawn(pm, args, {
      stdio: opts.silent ? 'ignore' : 'inherit',
      env: buildChildEnv(process.env),
    });

    child.on('close', (code) => {
      if (code === 0) {
        writeCachedUpdate(targetVersion === 'latest' ? CURRENT_VERSION : targetVersion);
        resolve();
      } else {
        reject(new Error(`Command "${pm} ${args.join(' ')}" exited with code ${code}`));
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to launch "${pm}": ${err.message}`));
    });
  });
}

let updateLaunched = false;

function shouldSkipAutoUpdate(): boolean {
  const argv = process.argv;
  return (
    process.env.KYLRIX_AUTO_UPDATE_CHILD === '1' ||
    process.env.KYLRIX_NO_AUTO_UPDATE === '1' ||
    !!process.env.CI ||
    argv.includes('mcp') ||
    argv.includes('--json') ||
    argv.includes('update') ||
    argv.includes('upgrade') ||
    argv.includes('--no-auto-update')
  );
}

/**
 * Background self-upgrade is opt-in. Silently installing whatever the registry
 * currently serves as `latest` on every invocation is a supply-chain risk, so a
 * user must explicitly set `KYLRIX_AUTO_UPDATE=1` to allow it. Updates are
 * pinned to the exact version observed when the check ran.
 */
function launchSilentUpdate(): void {
  if (updateLaunched) return;
  updateLaunched = true;
  if (process.env.KYLRIX_AUTO_UPDATE !== '1') return;

  const pm = detectPackageManager();
  const installArgs: Record<string, string[]> = {
    npm: ['install', '-g', `${PACKAGE_NAME}@latest`],
    pnpm: ['add', '-g', `${PACKAGE_NAME}@latest`],
    yarn: ['global', 'add', `${PACKAGE_NAME}@latest`],
    bun: ['add', '-g', `${PACKAGE_NAME}@latest`],
  };
  const args = installArgs[pm] || installArgs.npm;

  const script = `
const { execFile } = require('node:child_process');
(async () => {
  try {
    const res = await fetch('https://registry.npmjs.org/${encodeURIComponent(PACKAGE_NAME)}/latest', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const data = await res.json();
    const latest = String(data && data.version || '');
    const current = '${CURRENT_VERSION}';
    const parse = (v) => v.replace(/^v/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
    const a = parse(latest);
    const b = parse(current);
    let newer = false;
    for (let i = 0; i < 3; i++) {
      if ((a[i] || 0) > (b[i] || 0)) { newer = true; break; }
      if ((a[i] || 0) < (b[i] || 0)) break;
    }
    if (!newer) return;
    // Pin to the resolved version instead of the floating @latest tag.
    const template = ${JSON.stringify(args)};
    const pinned = template.slice(0, -1).concat(template[template.length - 1].replace(/@latest$/, '@' + latest));
    execFile(${JSON.stringify(pm)}, pinned, { stdio: 'ignore' }, () => process.exit(0));
  } catch {}
})();
`;

  try {
    spawn(process.execPath, ['-e', script], {
      detached: true,
      stdio: 'ignore',
      env: buildChildEnv(process.env, { KYLRIX_AUTO_UPDATE_CHILD: '1' }),
    }).unref();
  } catch {}
}

/**
 * On each CLI run, ask a detached helper to install any newer published version.
 * Never blocks the current command, never relaunches, and never prints noise.
 * Returns false so callers do not short-circuit the running command.
 */
export async function checkAndAutoUpdateOnRun(): Promise<boolean> {
  if (shouldSkipAutoUpdate()) return false;
  launchSilentUpdate();
  return false;
}

/**
 * Print a clean, unobtrusive update banner at the end of execution.
 */
export function printUpdateBanner(latest: string): void {
  const boxWidth = 58;
  const title = `Update available! ${pc.dim(CURRENT_VERSION)} → ${pc.green(pc.bold(latest))}`;
  const pm = detectPackageManager();
  const cmd = pm === 'pnpm' ? `pnpm add -g ${PACKAGE_NAME}` : `npm i -g ${PACKAGE_NAME}`;
  const hint = `Run ${pc.cyan('kylrix update')} or ${pc.cyan(cmd)}`;

  console.error('\n' + pc.yellow('┌' + '─'.repeat(boxWidth) + '┐'));
  console.error(pc.yellow('│') + '  ' + title.padEnd(boxWidth + 12) + pc.yellow('│'));
  console.error(pc.yellow('│') + '  ' + hint.padEnd(boxWidth + 10) + pc.yellow('│'));
  console.error(pc.yellow('└' + '─'.repeat(boxWidth) + '┘') + '\n');
}

/**
 * Startup hook: silently schedule a background update attempt for this run.
 */
export function scheduleBackgroundUpdateCheck(): void {
  void checkAndAutoUpdateOnRun();
}
