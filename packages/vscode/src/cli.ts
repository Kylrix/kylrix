import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';

export const CLI_PACKAGE = '@kylrix/cli';

export type CliSource = 'config' | 'path' | 'managed';
export type PackageManager = 'pnpm' | 'npm';

export interface CliLocation {
  command: string;
  source: CliSource;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface InstallResult {
  command: string;
  packageManager: PackageManager;
  output: string;
}

export interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

export interface InstallCliOptions {
  envPath?: string;
  platform?: NodeJS.Platform;
  prefer?: PackageManager | 'auto';
  logger?: (line: string) => void;
}

export interface ResolveCliOptions {
  configuredPath?: string;
  storageDir: string;
  envPath?: string;
  platform?: NodeJS.Platform;
  autoInstall?: boolean;
  logger?: (line: string) => void;
  install?: (storageDir: string) => Promise<InstallResult>;
}

function commandCandidates(name: string, platform: NodeJS.Platform): string[] {
  if (platform !== 'win32') return [name];
  const pathext = (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
    .split(';')
    .map((ext) => ext.trim())
    .filter(Boolean);
  const lower = name.toLowerCase();
  const names = pathext.some((ext) => lower.endsWith(ext.toLowerCase()))
    ? [name]
    : [name, ...pathext.map((ext) => `${name}${ext.toLowerCase()}`)];
  return [...new Set(names)];
}

export function findExecutableOnPath(
  name: string,
  envPath = process.env.PATH || '',
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (!name.trim()) return null;
  if (name.includes('/') || name.includes('\\')) {
    try {
      if (fs.statSync(name).isFile()) return name;
    } catch {}
    return null;
  }
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  const names = commandCandidates(name, platform);
  for (const dir of dirs) {
    for (const candidateName of names) {
      const candidate = path.join(dir, candidateName);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {}
    }
  }
  return null;
}

export function managedCliDir(storageDir: string): string {
  return path.join(storageDir, 'cli');
}

export function managedCliCommand(
  storageDir: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const binName = platform === 'win32' ? 'kylrix.cmd' : 'kylrix';
  return path.join(managedCliDir(storageDir), 'node_modules', '.bin', binName);
}

function resolveExecutable(
  command: string,
  envPath: string,
  platform: NodeJS.Platform,
): string {
  if (command.includes('/') || command.includes('\\')) return command;
  const resolved = findExecutableOnPath(command, envPath, platform);
  if (resolved) return resolved;
  return platform === 'win32' && !/\.(exe|cmd|bat)$/i.test(command)
    ? `${command}.cmd`
    : command;
}

function needsShell(command: string, platform: NodeJS.Platform): boolean {
  return platform === 'win32' && /\.(cmd|bat)$/i.test(command);
}

export function runProcess(
  file: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      {
        cwd: options.cwd,
        env: options.env ?? process.env,
        timeout: options.timeoutMs ?? 30_000,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        shell: needsShell(file, process.platform),
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ code: 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
          return;
        }
        const rawCode = (error as any).code;
        resolve({
          code: typeof rawCode === 'number' ? rawCode : 1,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? (error.message || error)),
        });
      },
    );
  });
}

function installArgsFor(pm: PackageManager, cliDir: string): string[] {
  if (pm === 'pnpm') {
    const packageJson = path.join(cliDir, 'package.json');
    if (!fs.existsSync(packageJson)) {
      fs.writeFileSync(packageJson, JSON.stringify({ private: true }, null, 2) + '\n', 'utf-8');
    }
    return ['--dir', cliDir, 'add', `${CLI_PACKAGE}@latest`];
  }
  return ['install', '--prefix', cliDir, '--no-fund', '--no-audit', `${CLI_PACKAGE}@latest`];
}

export async function installCli(
  storageDir: string,
  opts: InstallCliOptions = {},
): Promise<InstallResult> {
  const platform = opts.platform ?? process.platform;
  const envPath = opts.envPath ?? process.env.PATH ?? '';
  const cliDir = managedCliDir(storageDir);
  fs.mkdirSync(cliDir, { recursive: true });

  const pnpmPath = findExecutableOnPath('pnpm', envPath, platform);
  const npmPath = findExecutableOnPath('npm', envPath, platform);
  const order: PackageManager[] =
    opts.prefer === 'npm'
      ? ['npm', 'pnpm']
      : opts.prefer === 'pnpm'
        ? ['pnpm', 'npm']
        : ['pnpm', 'npm'];
  const available = order.filter((pm) => (pm === 'pnpm' ? pnpmPath : npmPath));
  if (!available.length) {
    throw new Error('Neither pnpm nor npm was found on PATH. Install Node.js or set kylrix.cliPath.');
  }

  const failures: string[] = [];
  for (const pm of available) {
    const executable = resolveExecutable(pm, envPath, platform);
    const args = installArgsFor(pm, cliDir);
    opts.logger?.(`Installing ${CLI_PACKAGE}@latest via ${pm}...`);
    const result = await runProcess(executable, args, {
      env: { ...process.env, PATH: envPath },
      timeoutMs: 180_000,
    });
    if (result.code === 0) {
      const command = managedCliCommand(storageDir, platform);
      if (!fs.existsSync(command)) {
        throw new Error(`Installed ${CLI_PACKAGE} but did not find the managed binary at ${command}`);
      }
      return {
        command,
        packageManager: pm,
        output: `${result.stdout}${result.stderr}`.trim(),
      };
    }
    const message = `${pm} exited with code ${result.code}: ${(result.stderr || result.stdout).trim()}`;
    failures.push(message);
    opts.logger?.(message);
  }

  throw new Error(`Failed to install ${CLI_PACKAGE}: ${failures.join(' | ')}`);
}

function expandConfiguredPath(raw: string): string {
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return raw;
}

export async function resolveCliBinary(opts: ResolveCliOptions): Promise<CliLocation | null> {
  const platform = opts.platform ?? process.platform;
  const envPath = opts.envPath ?? process.env.PATH ?? '';

  const configured = opts.configuredPath?.trim();
  if (configured) {
    const expanded = expandConfiguredPath(configured);
    if (expanded.includes('/') || expanded.includes('\\') || path.isAbsolute(expanded)) {
      if (fs.existsSync(expanded)) {
        return { command: expanded, source: 'config' };
      }
      opts.logger?.(`Configured kylrix.cliPath does not exist: ${expanded}`);
    } else {
      const onPath = findExecutableOnPath(expanded, envPath, platform);
      if (onPath) return { command: onPath, source: 'config' };
      opts.logger?.(`Configured kylrix.cliPath was not found on PATH: ${configured}`);
    }
  }

  const pathBinary = findExecutableOnPath('kylrix', envPath, platform);
  if (pathBinary) return { command: pathBinary, source: 'path' };

  const managed = managedCliCommand(opts.storageDir, platform);
  if (fs.existsSync(managed)) return { command: managed, source: 'managed' };

  if (opts.autoInstall === false) return null;

  opts.logger?.(`Kylrix CLI not found; installing ${CLI_PACKAGE}@latest into extension storage...`);
  const install =
    opts.install ??
    ((dir: string) => installCli(dir, { envPath, platform, logger: opts.logger }));
  const result = await install(opts.storageDir);
  const installed = fs.existsSync(result.command)
    ? result.command
    : managedCliCommand(opts.storageDir, platform);
  return { command: installed, source: 'managed' };
}

export async function runCliCapture(
  cli: CliLocation,
  args: string[],
  options: RunOptions = {},
): Promise<RunResult> {
  const env = {
    ...(options.env ?? process.env),
    KYLRIX_NO_AUTO_UPDATE: '1',
  };
  return runProcess(cli.command, args, {
    cwd: options.cwd,
    env,
    timeoutMs: options.timeoutMs ?? 15_000,
  });
}

export function parseCliArgs(input: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let started = false;

  const flush = () => {
    if (started) {
      args.push(current);
      current = '';
      started = false;
    }
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === '\\' && quote === '"' && i + 1 < input.length) {
        current += input[++i];
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
      continue;
    }
    if (/\s/.test(ch)) {
      flush();
      continue;
    }
    if (ch === '\\' && i + 1 < input.length) {
      current += input[++i];
      started = true;
      continue;
    }
    current += ch;
    started = true;
  }

  if (quote) throw new Error('Unterminated quote in CLI arguments');
  flush();
  return args;
}

export function parseCliJson<T = any>(stdout: string): T | null {
  const text = stdout.trim();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
