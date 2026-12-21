import { spawn } from 'node:child_process';
import pc from 'picocolors';
import { shouldUseAetMode, resolveAetToken, warnIfAetFromFlag, noAgentKeyMessage } from '../aet/token';
import {
  AetSession,
  buildAetEnvVars,
  decryptSealedVaultFields,
  fetchSealedVaultRow,
  fetchSealedVaultRows,
  openAetSession,
} from '../aet/session';
import { resolveEnvInvocationTargets, resolveEnvSources } from './envs';
import { printError, printJson } from '../formatter';
import { stripCliOptions } from '../lib/utils/args';

export { buildAetEnvVars };

const MAX_SEALED_ROWS = 200;
const EXEC_VALUE_OPTIONS = [
  '-e',
  '--env',
  '--share-key',
  '--agent-token',
  '-u',
  '--url',
  '-t',
  '--token',
  '-w',
  '--workspace',
] as const;

/**
 * Pure argv resolution for `kylrix exec`. Non-AET behavior is unchanged:
 * idOrUrl is required and everything after `--` is the command.
 */
export function resolveExecArgs(
  idOrUrl: string | undefined,
  commandArgs: string[] | undefined,
  rawArgs: string[],
  aetMode: boolean
): { idOrUrl?: string; command: string[] } {
  const sep = rawArgs.indexOf('--');
  if (sep >= 0) {
    const before = stripCliOptions(rawArgs.slice(0, sep), EXEC_VALUE_OPTIONS);
    // With `--`, only operands before it can be the secret. Commander otherwise
    // captures the first command token after `--` as idOrUrl, which broke
    // `kylrix exec -- <cmd>` (the SECRETS_ID default never applied).
    return { idOrUrl: before[0], command: rawArgs.slice(sep + 1) };
  }
  if (commandArgs && commandArgs.length > 0) {
    return { idOrUrl, command: commandArgs };
  }
  if (!aetMode) {
    const operands = stripCliOptions(rawArgs, EXEC_VALUE_OPTIONS);
    let skippedId = false;
    const command = operands.filter((token) => {
      if (!skippedId && idOrUrl && token === idOrUrl) {
        skippedId = true;
        return false;
      }
      return true;
    });
    return { idOrUrl, command };
  }
  return { idOrUrl, command: [] };
}

async function decryptGrantedRows(session: AetSession, items: any[]) {
  const taken = new Set<string>();
  const vars: Record<string, string> = {};
  const names: string[] = [];
  for (const item of items) {
    const unsealed = await decryptSealedVaultFields(session, item);
    if (!unsealed) continue; // not granted: stays locked
    Object.assign(vars, buildAetEnvVars(item, unsealed, taken));
    names.push(unsealed.name || item.name || item.id);
  }
  return { vars, names };
}

async function execAetMode(
  idOrUrl: string | undefined,
  commandArgs: string[],
  opts: { url?: string; token?: string; agentToken?: string; workspace?: string; json?: boolean }
) {
  let session: AetSession | null = null;
  let resolvedToken: ReturnType<typeof resolveAetToken> = null;
  try {
    resolvedToken = resolveAetToken(opts);
  } catch (err: any) {
    printError('Invalid agent key', err);
    process.exit(1);
  }
  if (!resolvedToken) {
    printError(noAgentKeyMessage());
    process.exit(1);
  }
  warnIfAetFromFlag(resolvedToken);
  if (!commandArgs || commandArgs.length === 0) {
    printError('Missing command to execute. Usage: `kylrix exec [<id>] -- <command...>`');
    process.exit(1);
  }

  try {
    session = await openAetSession(resolvedToken.token, { url: opts.url, workspace: opts.workspace });

    const items: any[] = [];
    if (idOrUrl) {
      const one = await fetchSealedVaultRow(session, idOrUrl);
      if (one) items.push(one);
    } else {
      items.push(
        ...(await fetchSealedVaultRows(session, { limit: MAX_SEALED_ROWS, workspaceId: opts.workspace })),
      );
    }

    const { vars, names } = await decryptGrantedRows(session, items);
    session.close(); // unlock bytes are no longer needed before spawn

    if (opts.json) {
      printJson({ loaded: names.length, items: names });
    } else {
      console.log(pc.dim(`Loaded ${names.length} secret(s) from your agent key`));
    }

    const childEnv = { ...process.env, ...vars };
    // The child gets the secrets, not the key that unlocks everything else.
    delete childEnv.KYLRIX_AGENT_KEY;
    delete childEnv.KYLRIX_TOKEN;

    const [bin, ...args] = commandArgs;
    const child = spawn(bin, args, { stdio: 'inherit', env: childEnv, shell: process.platform === 'win32' });
    child.on('error', (e) => {
      printError(`Could not start ${bin}`, e);
      process.exit(127);
    });
    child.on('exit', (code, signal) => {
      // Drop references to decrypted values; JS strings cannot be wiped from memory.
      for (const key of Object.keys(vars)) {
        delete (childEnv as any)[key];
        delete (vars as any)[key];
      }
      if (signal) process.kill(process.pid, signal);
      else process.exit(code ?? 0);
    });
  } catch (err: any) {
    printError('Could not unlock items with your agent key', err);
    process.exit(1);
  } finally {
    session?.close();
  }
}

export async function execCommand(
  idOrUrl: string | undefined,
  commandArgs: string[],
  opts: {
    url?: string;
    token?: string;
    agentToken?: string;
    shareKey?: string;
    workspace?: string;
    env?: string;
    json?: boolean;
    aetMode?: boolean;
  }
) {
  const aetMode = opts.aetMode ?? shouldUseAetMode(opts);
  if (aetMode) {
    return execAetMode(idOrUrl, commandArgs, opts);
  }
  try {
    if (!commandArgs || commandArgs.length === 0) {
      printError('Missing command to execute. Usage: `kylrix exec [id-or-url] -- <command...>`');
      process.exit(1);
    }

    const targetInfo = await resolveEnvInvocationTargets(idOrUrl, opts);
    if (targetInfo.targets.length === 0) {
      printError(
        'Missing secret id. Pass one, configure kylrix.json with `kylrix init`, or set SECRETS_ID (e.g. via `kylrix env push --names-only`).',
      );
      process.exit(1);
    }

    const resolved = await resolveEnvSources(targetInfo.targets, opts);
    const varCount = Object.keys(resolved.variables).length;
    const sourceLabel =
      targetInfo.targets.length === 1
        ? `"${resolved.name || targetInfo.targets[0]}"`
        : `${targetInfo.targets.length} secrets from kylrix.json (${resolved.name})`;

    console.log(pc.dim(`⚡ [kylrix exec] Injected ${varCount} zero-leak variable(s) from ${sourceLabel} into process RAM`));

    // Transient memory allocation for child process env
    const childEnv = { ...process.env, ...resolved.variables };
    delete childEnv.KYLRIX_AGENT_KEY;
    delete childEnv.KYLRIX_TOKEN;
    const [bin, ...args] = commandArgs;

    // No POSIX shell: arguments stay literal (no quoting/injection surface).
    // Windows still needs the shell to resolve .cmd shims.
    const child = spawn(bin, args, {
      stdio: 'inherit',
      env: childEnv,
      shell: process.platform === 'win32',
    });

    child.on('exit', (code, signal) => {
      // Drop references to decrypted values; JS strings cannot be wiped from memory.
      for (const key of Object.keys(resolved.variables)) {
        delete (childEnv as any)[key];
        delete (resolved.variables as any)[key];
      }

      if (signal) {
        process.kill(process.pid, signal);
      } else {
        process.exit(code ?? 0);
      }
    });
  } catch (err: any) {
    printError(`Failed to execute process wrapper with secret "${idOrUrl || opts.env || 'kylrix.json'}"`, err);
    process.exit(1);
  }
}
