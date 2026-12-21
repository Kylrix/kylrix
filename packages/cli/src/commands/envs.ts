import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import pc from 'picocolors';
import { getClient, hasAuth } from '../client';
import { resolveEnvironment } from '../config';
import { printError, printInfo, printJson, printSuccess, printTable, printWarning } from '../formatter';
import { getVaultSession } from '../crypto/session';
import { LocalStore } from '../local/store';
import { stripCliOptions } from '../lib/utils/args';
import {
  shouldUseAetMode,
  resolveAetToken,
  warnIfAetFromFlag,
  noAgentKeyMessage,
} from '../aet/token';
import {
  openAetSession,
  fetchSealedVaultRows,
  fetchSealedVaultRow,
  decryptSealedVaultItem,
  type AetSession,
} from '../aet/session';
import {
  resolveManifestEnvironmentTargets,
  type ResolvedManifestEnvironment,
} from '../project';
import {
  diffEnvMaps,
  envTextOf,
  formatEnvCustomFields,
  isEnvItem,
  itemRepoSyncMeta,
  looksLikeCiphertext,
  matchEnvSyncTarget,
  normalizeSecretName,
  parseRepoSyncMeta,
  resolveRepoIdentity,
  stripRepoSyncMeta,
  withRepoSyncMeta,
  type EnvMatch,
} from './env-sync';

export function parseEnvContent(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw) return result;

  // If it's a JSON string of key-value pairs
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        for (const [k, v] of Object.entries(parsed)) {
          if (k === 'SECRETS_ID') continue;
          result[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
        return result;
      }
    } catch {}
  }

  // Structured web custom fields: [{ label, value }, ...]
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (!entry || typeof entry !== 'object') continue;
          const record = entry as Record<string, unknown>;
          const key = String(record.label ?? record.key ?? record.name ?? '').trim();
          if (!key || key === 'SECRETS_ID' || key.startsWith('#')) continue;
          result[key] = String(record.value ?? '');
        }
        return result;
      }
    } catch {}
  }

  // Parse standard line-by-line dotenv
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine || trimmedLine.startsWith('#')) continue;

    const eqIndex = trimmedLine.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmedLine.slice(0, eqIndex).trim().replace(/^export\s+/, '').trim();
    let val = trimmedLine.slice(eqIndex + 1).trim();

    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }

    // SECRETS_ID points at the vault row; it must never be synced as a value.
    if (key && key !== 'SECRETS_ID') {
      result[key] = val;
    }
  }

  return result;
}

export function parseEnvSampleKeys(raw: string): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const push = (value: unknown) => {
    const key = String(value ?? '').trim().replace(/=.*$/, '');
    if (!key || key === 'SECRETS_ID' || key.startsWith('#') || seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  };
  const text = String(raw ?? '').trim();
  if (!text) return keys;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (typeof entry === 'string') push(entry);
        else if (entry && typeof entry === 'object') {
          const row = entry as Record<string, unknown>;
          push(row.label ?? row.key ?? row.name);
        }
      }
      return keys;
    }
    if (parsed && typeof parsed === 'object') {
      for (const key of Object.keys(parsed as Record<string, unknown>)) push(key);
      return keys;
    }
  } catch {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.replace(/^export\s+/, '');
    const eq = withoutExport.indexOf('=');
    if (eq >= 0) push(withoutExport.slice(0, eq));
    else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(withoutExport)) push(withoutExport);
  }
  return keys;
}

function targetIdFromReference(raw: string): string {
  let target = String(raw || '').trim();
  if (target.includes('/vault/public/')) {
    target = target.split('/vault/public/')[1].split(/[#/?]/)[0];
  } else if (target.includes('/public/vault/')) {
    target = target.split('/public/vault/')[1].split(/[#/?]/)[0];
  } else if (target.includes('#')) {
    target = target.split('#')[0];
  }
  return target.trim();
}

export function resolveProjectName(cwd: string = process.cwd()): string {
  let dir = path.resolve(cwd);
  for (;;) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        const raw = typeof pkg?.name === 'string' ? pkg.name.trim() : '';
        if (raw) return raw.replace(/^@[^/]+\//, '');
      } catch {}
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  try {
    const remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
      cwd,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const base = remote.replace(/\.git$/, '').split(/[/:]/).filter(Boolean).pop();
    if (base) return base;
  } catch {}
  return path.basename(path.resolve(cwd)) || 'env';
}

/** Rewrites a dotenv file to name-only placeholders plus a SECRETS_ID reference. */
export function rewriteEnvNamesOnly(raw: string, secretsId: string): string {
  const out: string[] = [];
  let replaced = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      out.push(line);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq === -1) {
      out.push(line);
      continue;
    }
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '').trim();
    if (!key) {
      out.push(line);
      continue;
    }
    if (key === 'SECRETS_ID') {
      if (!replaced) {
        out.push(`SECRETS_ID=${secretsId}`);
        replaced = true;
      }
      continue;
    }
    out.push(`${key}=`);
  }
  while (out.length > 0 && out[out.length - 1].trim() === '') out.pop();
  if (!replaced) {
    if (out.length > 0) out.push('');
    out.push(`SECRETS_ID=${secretsId}`);
  }
  return out.join('\n') + '\n';
}

export function readSecretsIdFromFile(filePath: string): string | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?SECRETS_ID\s*=\s*(.*)$/.exec(line);
      if (!m) continue;
      let value = m[1].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      return value.trim() || null;
    }
  } catch {}
  return null;
}

/** Resolves the vault secret id from process env, then .env.local, then .env. */
export function resolveSecretsId(cwd: string = process.cwd()): string | null {
  const fromProcess = (process.env.SECRETS_ID || '').trim();
  if (fromProcess) return fromProcess;
  for (const file of ['.env.local', '.env']) {
    const fromFile = readSecretsIdFromFile(path.join(cwd, file));
    if (fromFile) return fromFile;
  }
  return null;
}

export function formatEnvNamesLines(names: string[]): string {
  return names.map((key) => `${key}=`).join('\n');
}

export function namesOnlyVariables(vars: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.keys(vars).map((key) => [key, '']));
}

export function formatEnvLines(vars: Record<string, string>, pure = true): string {
  const lines: string[] = [];
  if (!pure) {
    lines.push('# Generated by Kylrix CLI');
    lines.push(`# Timestamp: ${new Date().toISOString()}`);
    lines.push('');
  }
  for (const [k, v] of Object.entries(vars)) {
    const needsQuote = v.includes(' ') || v.includes('\n') || v.includes('"') || v.includes('#') || v.length === 0;
    const escaped = v.replace(/"/g, '\\"');
    lines.push(needsQuote ? `${k}="${escaped}"` : `${k}=${v}`);
  }
  return lines.join('\n');
}

export interface ResolvedEnvResult {
  id?: string;
  name?: string;
  isPublic?: boolean;
  variables: Record<string, string>;
  rawText: string;
}

export async function resolveEnvSource(
  idOrUrl: string,
  opts: { url?: string; token?: string; shareKey?: string; decrypt?: boolean; namesOnly?: boolean } = {}
): Promise<ResolvedEnvResult> {
  const namesOnly = opts.namesOnly === true;
  let target = idOrUrl.trim();
  let extractedKey = opts.shareKey || null;

  // 1. Detect public vault URL or hash fragments:
  // e.g. https://kylrix.space/vault/public/sec_123#mykey or sec_123#mykey
  if (target.includes('/vault/public/')) {
    const parts = target.split('/vault/public/')[1].split(/[#\/?]/);
    target = parts[0];
    if (parts[1] && !extractedKey) extractedKey = parts[1];
  } else if (target.includes('/public/vault/')) {
    const parts = target.split('/public/vault/')[1].split(/[#\/?]/);
    target = parts[0];
    if (parts[1] && !extractedKey) extractedKey = parts[1];
  } else if (target.includes('#')) {
    const [idPart, keyPart] = target.split('#');
    target = idPart;
    if (keyPart && !extractedKey) extractedKey = keyPart;
  }

  const env = resolveEnvironment(opts);
  const isAuthed = hasAuth(opts);

  // If public or extracted key present, try public vault route first
  if (extractedKey || target.startsWith('http')) {
    try {
      const publicEndpoint = `${env.apiUrl}/api/v1/vault/public/${encodeURIComponent(target)}`;
      const query = new URLSearchParams({ format: namesOnly ? 'names' : 'env' });
      if (extractedKey) query.set('shareKey', extractedKey);

      const resp = await fetch(`${publicEndpoint}?${query.toString()}`, {
        headers: { Accept: 'application/json' },
      });

      if (resp.ok) {
        const data = await resp.json();
        const payload = data.data || data;
        const parsedNames = Array.isArray(payload.names)
          ? Object.fromEntries(
              payload.names
                .map((key: unknown) => String(key ?? '').trim())
                .filter((key: string) => Boolean(key) && key !== 'SECRETS_ID')
                .map((key: string) => [key, '']),
            )
          : null;
        const text = payload.envText || payload.customFields || payload.password || '';
        const variables =
          namesOnly
            ? parsedNames ?? namesOnlyVariables(parseEnvContent(text))
            : parseEnvContent(text);
        return {
          id: payload.id || target,
          name: payload.name || 'Public Vault Secret',
          isPublic: true,
          variables,
          rawText: namesOnly ? formatEnvNamesLines(Object.keys(variables)) : text,
        };
      }
    } catch {}
  }

  // Next, try authenticated cloud fetch if logged in
  if (isAuthed) {
    try {
      const session = opts.decrypt !== false ? getVaultSession() : null;
      const client = getClient(opts);
      const res = await client.vault.get(target, {
        mek: session?.mekHex,
        format: namesOnly ? 'names' : 'env',
      });

      const parsedNames = Array.isArray((res as any).names)
        ? Object.fromEntries(
            ((res as any).names as unknown[])
              .map((key) => String(key ?? '').trim())
              .filter((key: string) => Boolean(key) && key !== 'SECRETS_ID')
              .map((key: string) => [key, '']),
          )
        : null;
      const text = res.envText || (typeof res.customFields === 'string' ? res.customFields : JSON.stringify(res.customFields || {})) || res.password || '';
      const variables =
        namesOnly
          ? parsedNames ?? namesOnlyVariables(parseEnvContent(text))
          : parseEnvContent(text);
      return {
        id: res.id || target,
        name: res.name || target,
        isPublic: Boolean(res.isPublic),
        variables,
        rawText: namesOnly ? formatEnvNamesLines(Object.keys(variables)) : text,
      };
    } catch (cloudErr: any) {
      // Fall through to local check
    }
  }

  // Finally, fallback to local store
  try {
    const local = LocalStore.getVault(target);
    if (local) {
      const text = local.customFields
        ? typeof local.customFields === 'string'
          ? local.customFields
          : JSON.stringify(local.customFields)
        : local.password || '';
      const parsed = parseEnvContent(text);
      const variables = namesOnly ? namesOnlyVariables(parsed) : parsed;
      return {
        id: local.id,
        name: local.name,
        isPublic: false,
        variables,
        rawText: namesOnly ? formatEnvNamesLines(Object.keys(variables)) : text,
      };
    }
  } catch {}

  throw new Error(`Could not resolve environment secret "${idOrUrl}". Verify the secret ID, public link, or run \`kylrix vault unlock\`.`);
}

export interface ResolvedEnvBundle {
  variables: Record<string, string>;
  name: string;
  items: ResolvedEnvResult[];
}

export async function resolveEnvSources(
  targets: string[],
  opts: { url?: string; token?: string; shareKey?: string; decrypt?: boolean; namesOnly?: boolean } = {},
): Promise<ResolvedEnvBundle> {
  if (targets.length === 0) {
    throw new Error('No environment secret IDs to load.');
  }
  const items: ResolvedEnvResult[] = [];
  for (const target of targets) {
    items.push(await resolveEnvSource(target, opts));
  }
  const variables: Record<string, string> = {};
  for (const item of items) {
    Object.assign(variables, item.variables);
  }
  const names = Array.from(
    new Set(items.map((item) => String(item.name || item.id || 'secret'))),
  );
  return {
    variables,
    items,
    name: names.length === 1 ? names[0] : names.join(', '),
  };
}

export async function resolveEnvInvocationTargets(
  explicitId: string | undefined,
  opts: { env?: string; url?: string; token?: string; workspace?: string },
  cwd: string = process.cwd(),
): Promise<{ targets: string[]; manifestEnv?: string; manifestPath?: string }> {
  const explicit = (explicitId || '').trim();
  if (explicit) return { targets: [explicit] };

  const requestedEnv = (opts.env || '').trim();
  let manifestTarget: ResolvedManifestEnvironment | null = null;
  manifestTarget = resolveManifestEnvironmentTargets(cwd, opts.env);

  if (manifestTarget && manifestTarget.secretIds.length > 0) {
    return {
      targets: manifestTarget.secretIds,
      manifestEnv: manifestTarget.env,
      manifestPath: manifestTarget.manifestPath,
    };
  }

  if (requestedEnv) {
    if (!manifestTarget) {
      throw new Error(
        `No kylrix.json found for --env ${requestedEnv}. Run \`kylrix init --env ${requestedEnv} --secret <id>\`.`,
      );
    }
    throw new Error(
      `Environment "${manifestTarget.env}" in ${manifestTarget.manifestPath} has no secret IDs. Run \`kylrix init --env ${manifestTarget.env} --secret <id>\`.`,
    );
  }

  const legacy = resolveSecretsId(cwd);
  if (legacy) return { targets: [legacy] };

  const identity = resolveRepoIdentity(cwd);
  if (identity.repoUri) {
    const session = getVaultSession();
    const items = hasAuth(opts)
      ? await getClient(opts)
          .vault.list({ limit: 100, workspaceId: opts.workspace, mek: session?.mekHex })
          .then((listed: any) => listed?.items || (Array.isArray(listed) ? listed : []))
          .catch(() => [])
      : LocalStore.listVault();
    const match = matchEnvSyncTarget(items, identity);
    if (match) return { targets: [match.item.id] };
  }

  return { targets: [] };
}

const ENV_RUN_VALUE_OPTIONS = [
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

export function resolveEnvRunArgs(
  idOrUrl: string | undefined,
  commandArgs: string[] | undefined,
  rawArgs: string[],
): { idOrUrl?: string; command: string[] } {
  const sep = rawArgs.indexOf('--');
  if (sep >= 0) {
    const before = stripCliOptions(rawArgs.slice(0, sep), ENV_RUN_VALUE_OPTIONS);
    return { idOrUrl: before[0], command: rawArgs.slice(sep + 1) };
  }
  if (commandArgs && commandArgs.length > 0) {
    return { idOrUrl, command: commandArgs };
  }
  const operands = stripCliOptions(rawArgs, ENV_RUN_VALUE_OPTIONS);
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

function aetEnvLike(item: any): boolean {
  if (isEnvItem(item)) return true;
  const notes = typeof item?.notes === 'string' ? item.notes : '';
  if (/^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/m.test(notes)) return true;
  const cf = item?.customFields;
  if (typeof cf === 'string') {
    const trimmed = cf.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed) || (parsed && typeof parsed === 'object')) return true;
      } catch {}
    }
    if (/^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/m.test(cf)) return true;
  } else if (cf && typeof cf === 'object') {
    return true;
  }
  return false;
}

async function resolveAetEnvInvocationTargets(
  session: AetSession,
  explicitId: string | undefined,
  opts: { env?: string; workspace?: string },
  cwd: string = process.cwd(),
): Promise<{ targets: string[]; manifestEnv?: string; manifestPath?: string }> {
  const explicit = (explicitId || '').trim();
  if (explicit) return { targets: [explicit] };

  const requestedEnv = (opts.env || '').trim();
  const manifestTarget = resolveManifestEnvironmentTargets(cwd, opts.env);
  if (manifestTarget && manifestTarget.secretIds.length > 0) {
    return {
      targets: manifestTarget.secretIds,
      manifestEnv: manifestTarget.env,
      manifestPath: manifestTarget.manifestPath,
    };
  }
  if (requestedEnv) {
    if (!manifestTarget) {
      throw new Error(
        `No kylrix.json found for --env ${requestedEnv}. Run \`kylrix init --env ${requestedEnv} --secret <id>\`.`,
      );
    }
    throw new Error(
      `Environment "${manifestTarget.env}" in ${manifestTarget.manifestPath} has no secret IDs. Run \`kylrix init --env ${manifestTarget.env} --secret <id>\`.`,
    );
  }

  const legacy = resolveSecretsId(cwd);
  if (legacy) return { targets: [legacy] };

  const identity = resolveRepoIdentity(cwd);
  if (identity.repoUri) {
    const rows = await fetchSealedVaultRows(session, {
      limit: 200,
      workspaceId: opts.workspace,
    });
    const items: any[] = [];
    for (const row of rows) {
      const decrypted = await decryptSealedVaultItem(session, row);
      if (!decrypted) continue;
      const view = decrypted.view;
      if (aetEnvLike(view)) items.push({ ...view, isEnv: true });
    }
    const match = matchEnvSyncTarget(items, identity);
    if (match) return { targets: [match.item.id] };
  }

  return { targets: [] };
}

async function resolveAetEnvSources(
  session: AetSession,
  targets: string[],
): Promise<ResolvedEnvBundle> {
  if (targets.length === 0) throw new Error('No environment secret IDs to load.');
  const items: ResolvedEnvResult[] = [];
  const variables: Record<string, string> = {};
  for (const rawTarget of targets) {
    const target = targetIdFromReference(rawTarget) || rawTarget.trim();
    const row = await fetchSealedVaultRow(session, target);
    if (!row) {
      throw new Error(
        `Could not resolve environment secret "${rawTarget}". Verify the secret ID or agent key access.`,
      );
    }
    const decrypted = await decryptSealedVaultItem(session, row, { format: 'env' });
    if (!decrypted) {
      throw new Error('This agent key does not grant access to that secret.');
    }
    const unsealed = decrypted.unsealed;
    const text =
      decrypted.view.envText ||
      (typeof unsealed.customFields === 'string' && unsealed.customFields.trim()
        ? unsealed.customFields
        : unsealed.customFields
          ? JSON.stringify(unsealed.customFields)
          : unsealed.password || '');
    const vars = parseEnvContent(text);
    Object.assign(variables, vars);
    items.push({
      id: String(row.id || target),
      name: String(decrypted.view.name || row.name || target),
      variables: vars,
      rawText: text,
    });
  }
  const names = Array.from(
    new Set(items.map((item) => String(item.name || item.id || 'secret'))),
  );
  return {
    variables,
    items,
    name: names.length === 1 ? names[0] : names.join(', '),
  };
}

async function runAetEnvCommand(
  idOrUrl: string | undefined,
  commandArgs: string[],
  opts: {
    url?: string;
    token?: string;
    agentToken?: string;
    workspace?: string;
    env?: string;
  },
) {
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
    printError('Missing command to execute. Usage: `kylrix env run [id-or-url] -- <command...>`');
    process.exit(1);
  }

  let session: AetSession | null = null;
  try {
    session = await openAetSession(resolvedToken.token, {
      url: opts.url,
      workspace: opts.workspace,
    });

    const targetInfo = await resolveAetEnvInvocationTargets(session, idOrUrl, opts);
    if (targetInfo.targets.length === 0) {
      printError(
        'No secret specified. Pass an id or public link, configure kylrix.json with `kylrix init`, or keep SECRETS_ID in .env.local (set by `kylrix env push --names-only`).',
      );
      process.exit(1);
    }

    const resolved = await resolveAetEnvSources(session, targetInfo.targets);
    const varCount = Object.keys(resolved.variables).length;
    const sourceLabel =
      targetInfo.targets.length === 1
        ? `"${resolved.name || targetInfo.targets[0]}"`
        : `${targetInfo.targets.length} secrets from kylrix.json (${resolved.name})`;

    session.close();

    console.log(
      pc.dim(`⚡ Loaded ${varCount} environment variable(s) from ${sourceLabel} into process memory`),
    );

    const childEnv = { ...process.env, ...resolved.variables };
    delete childEnv.KYLRIX_AGENT_KEY;
    delete childEnv.KYLRIX_TOKEN;
    const [bin, ...args] = commandArgs;

    const child = spawn(bin, args, {
      stdio: 'inherit',
      env: childEnv,
      shell: process.platform === 'win32',
    });
    child.on('error', (e) => {
      printError(`Could not start ${bin}`, e);
      process.exit(127);
    });
    child.on('exit', (code, signal) => {
      for (const key of Object.keys(resolved.variables)) {
        delete (childEnv as any)[key];
        delete (resolved.variables as any)[key];
      }
      if (signal) process.kill(process.pid, signal);
      else process.exit(code ?? 0);
    });
  } catch (err: any) {
    printError(`Failed to run command with env "${idOrUrl || opts.env || 'kylrix.json'}"`, err);
    process.exit(1);
  } finally {
    session?.close();
  }
}

export async function getEnvCommand(
  idOrUrl: string,
  opts: {
    url?: string;
    token?: string;
    shareKey?: string;
    pure?: boolean;
    json?: boolean;
    decrypt?: boolean;
    namesOnly?: boolean;
  }
) {
  try {
    const resolved = await resolveEnvSource(idOrUrl, opts);
    const names = Object.keys(resolved.variables);

    if (opts.json) {
      printJson(resolved.variables);
      return;
    }

    if (opts.pure) {
      console.log(
        opts.namesOnly ? formatEnvNamesLines(names) : formatEnvLines(resolved.variables, true),
      );
      return;
    }

    console.log('\n' + pc.bold(resolved.name || 'Environment Variables'));
    console.log(pc.dim('─'.repeat(45)));
    console.log(`Secret ID: ${pc.cyan(resolved.id || idOrUrl)}`);
    console.log(`Access:    ${resolved.isPublic ? pc.green('Public / Shared') : pc.yellow('Vault Protected')}`);
    console.log(`${opts.namesOnly ? 'Names' : 'Variables'}: ${names.length} found`);
    console.log(pc.dim('─'.repeat(45)));
    console.log(
      opts.namesOnly ? formatEnvNamesLines(names) : formatEnvLines(resolved.variables, false),
    );
    console.log();
  } catch (err: any) {
    printError(`Failed to get env "${idOrUrl}"`, err);
    process.exit(1);
  }
}

export async function pullEnvCommand(
  idOrUrl?: string,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    file?: string;
    append?: boolean;
    overwrite?: boolean;
    shareKey?: string;
    json?: boolean;
    namesOnly?: boolean;
  } = {}
) {
  try {
    const targetFile = path.resolve(process.cwd(), opts.file || '.env');
    const identity = resolveRepoIdentity();
    let varsToPull: Record<string, string> = {};
    let secretName = 'Active Environment';
    let remoteRaw = '';
    let matchedRepo = false;

    if (idOrUrl) {
      const resolved = await resolveEnvSource(idOrUrl, opts);
      varsToPull = resolved.variables;
      remoteRaw = resolved.rawText;
      secretName = resolved.name || idOrUrl;
    } else {
      // Pull all env-tagged secrets from current workspace. Inside a repo,
      // prefer the bundle that belongs to this repository over the whole set.
      const isAuthed = hasAuth(opts);
      const session = getVaultSession();
      const items = isAuthed
        ? await getClient(opts).vault.list({
            limit: 100,
            workspaceId: opts.workspace,
            mek: session?.mekHex,
          })
        : LocalStore.listVault();

      const envItems = (items || []).filter(isEnvItem);
      if (envItems.length === 0) {
        throw new Error('No environment secrets found in the current workspace. Provide a secret ID or public share link.');
      }

      let selected = envItems;
      if (identity.repoUri) {
        const match = matchEnvSyncTarget(envItems, identity);
        if (match) {
          selected = [match.item];
          matchedRepo = true;
        }
      }

      for (const item of selected) {
        try {
          const text = envTextOf(item);
          if (looksLikeCiphertext(text)) {
            const isMine =
              !item.userId || String(item.userId) === String(resolveEnvironment(opts).userId || '');
            printWarning(
              isMine
                ? `Skipping "${item.name || item.id}": locked with your personal key. Run \`kylrix vault unlock\` and retry.`
                : `Skipping "${item.name || item.id}": encrypted with the owner's personal key.`,
            );
            continue;
          }
          const res = await resolveEnvSource(item.id, opts);
          Object.assign(varsToPull, res.variables);
          remoteRaw = res.rawText;
          secretName = res.name || item.name || item.id;
        } catch {}
      }
    }

    const keyCount = Object.keys(varsToPull).length;
    if (keyCount === 0) {
      printWarning('No environment variables found in specified secret.');
      return;
    }

    let existingVars: Record<string, string> = {};
    if (fs.existsSync(targetFile) && opts.append) {
      const existingRaw = fs.readFileSync(targetFile, 'utf-8');
      existingVars = parseEnvContent(existingRaw);
    }

    const merged = opts.namesOnly
      ? namesOnlyVariables({ ...existingVars, ...varsToPull })
      : { ...existingVars, ...varsToPull };
    let content = (opts.namesOnly ? formatEnvNamesLines(Object.keys(merged)) : formatEnvLines(merged, false)) + '\n';

    // Carry repo identity into pulled files so a later push from a workstation
    // without git metadata still attaches to the same bundle.
    const remoteMetaRaw = parseRepoSyncMeta(remoteRaw);
    const remoteMeta =
      remoteMetaRaw.repoUri || !(matchedRepo && identity.repoUri)
        ? remoteMetaRaw
        : {
            repoUri: identity.repoUri,
            repoPath: identity.repoPath,
            aliases: identity.aliases,
          };
    if (remoteMeta.repoUri) {
      content = withRepoSyncMeta(content, remoteMeta);
    }

    fs.writeFileSync(targetFile, content, { encoding: 'utf-8', mode: 0o600 });

    if (opts.json) {
      printJson({
        file: targetFile,
        count: keyCount,
        keys: Object.keys(varsToPull),
        repo: remoteMeta.repoUri,
        matchedRepo,
      });
      return;
    }

    printSuccess(`Pulled ${keyCount} environment variable(s) from "${pc.bold(secretName)}" into ${pc.cyan(path.relative(process.cwd(), targetFile) || targetFile)}`);
    if (remoteMeta.repoUri) {
      console.log(pc.dim(`Repo: ${remoteMeta.repoUri}${remoteMeta.repoPath ? ` (${remoteMeta.repoPath})` : ' (root)'}${matchedRepo ? ' · matched this checkout' : ''}`));
    }
    console.log(pc.dim(`Keys loaded: ${Object.keys(varsToPull).join(', ')}`));
  } catch (err: any) {
    printError('Failed to pull environment variables', err);
    process.exit(1);
  }
}

export async function runEnvCommand(
  idOrUrl: string | undefined,
  commandArgs: string[],
  opts: {
    url?: string;
    token?: string;
    agentToken?: string;
    workspace?: string;
    shareKey?: string;
    env?: string;
    aetMode?: boolean;
  }
) {
  if (opts.aetMode ?? shouldUseAetMode(opts)) {
    return runAetEnvCommand(idOrUrl, commandArgs, opts);
  }
  try {
    if (!commandArgs || commandArgs.length === 0) {
      printError('Missing command to execute. Usage: `kylrix env run [id-or-url] -- <command...>`');
      process.exit(1);
    }

    const targetInfo = await resolveEnvInvocationTargets(idOrUrl, opts);
    if (targetInfo.targets.length === 0) {
      printError(
        'No secret specified. Pass an id or public link, configure kylrix.json with `kylrix init`, or keep SECRETS_ID in .env.local (set by `kylrix env push --names-only`).',
      );
      process.exit(1);
    }

    const resolved = await resolveEnvSources(targetInfo.targets, opts);
    const varCount = Object.keys(resolved.variables).length;
    const sourceLabel =
      targetInfo.targets.length === 1
        ? `"${resolved.name || targetInfo.targets[0]}"`
        : `${targetInfo.targets.length} secrets from kylrix.json (${resolved.name})`;

    console.log(pc.dim(`⚡ Loaded ${varCount} environment variable(s) from ${sourceLabel} into process memory`));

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
    printError(`Failed to run command with env "${idOrUrl || opts.env || 'kylrix.json'}"`, err);
    process.exit(1);
  }
}

export async function pushEnvCommand(
  name: string | undefined,
  opts: {
    url?: string;
    token?: string;
    file?: string;
    workspace?: string;
    isPublic?: boolean;
    namesOnly?: boolean;
    json?: boolean;
    new?: boolean;
    prune?: boolean;
  }
) {
  try {
    const filePath = path.resolve(process.cwd(), opts.file || '.env');
    if (!fs.existsSync(filePath)) {
      throw new Error(`Environment file not found: ${filePath}`);
    }

    const raw = fs.readFileSync(filePath, 'utf-8');
    const existingId = readSecretsIdFromFile(filePath) || (process.env.SECRETS_ID || '').trim() || null;
    const content = raw
      .split(/\r?\n/)
      .filter((line) => !/^\s*(?:export\s+)?SECRETS_ID\s*=/.test(line))
      .join('\n');
    const parsed = parseEnvContent(content);
    const keyCount = Object.keys(parsed).length;

    if (keyCount === 0) {
      throw new Error(`${filePath} contains no environment variables. Run \`kylrix env pull\` first if the file was previously cleaned with --names-only.`);
    }
    const populated = Object.values(parsed).filter((v) => v.trim() !== '').length;
    if (populated === 0) {
      throw new Error(`${filePath} looks name-only (all values empty). Run \`kylrix env pull ${resolveSecretsId() || '<id>'}\` first.`);
    }

    const identity = resolveRepoIdentity();
    const isAuthed = hasAuth(opts);
    const client = isAuthed ? getClient(opts) : null;
    const session = getVaultSession();
    const requestedName = (name || '').trim();
    const secretName = requestedName || resolveProjectName();

    const envItems: any[] = client
      ? await client.vault
          .list({ limit: 100, workspaceId: opts.workspace, mek: session?.mekHex })
          .then((listed: any) => (listed?.items || (Array.isArray(listed) ? listed : [])).filter(isEnvItem))
          .catch(() => [])
      : LocalStore.listVault().filter(isEnvItem);

    let existingItem: any = null;
    let matchedBy: EnvMatch['reason'] | 'id' | null = null;
    let ambiguous: number | undefined;

    if (existingId) {
      existingItem = envItems.find((item) => String(item.id) === existingId) || null;
      if (existingItem) {
        matchedBy = 'id';
      } else if (client) {
        try {
          const fetched = await client.vault.get(existingId, { mek: session?.mekHex });
          if (isEnvItem(fetched)) {
            existingItem = fetched;
            matchedBy = 'id';
          }
        } catch {}
      }
    }

    if (!existingItem) {
      const match = matchEnvSyncTarget(envItems, identity, secretName);
      if (match) {
        existingItem = match.item;
        matchedBy = match.reason;
        ambiguous = match.ambiguous;
      }
    }

    if (existingItem && opts.new) {
      printWarning(
        `This repository already has an env bundle ("${existingItem.name}" · ${existingItem.id}). Creating a duplicate because --new was passed.`,
      );
      existingItem = null;
      matchedBy = null;
    } else if (
      existingItem &&
      requestedName &&
      normalizeSecretName(requestedName) !== normalizeSecretName(existingItem.name || existingItem.title)
    ) {
      printWarning(
        `This repository is already synced as "${existingItem.name}" (${existingItem.id}). Updating that bundle instead of creating "${requestedName}". Pass --new to force a duplicate.`,
      );
    }

    if (existingItem && ambiguous && ambiguous > 1 && matchedBy !== 'id') {
      printWarning(
        `Multiple env bundles match this repository; using "${existingItem.name}" (${existingItem.id}).`,
      );
    }

    const remoteRaw = existingItem ? envTextOf(existingItem) : '';
    if (existingItem && looksLikeCiphertext(remoteRaw)) {
      const isMine =
        !existingItem.userId ||
        String(existingItem.userId) === String(resolveEnvironment(opts).userId || '');
      throw new Error(
        isMine
          ? `"${existingItem.name}" is locked with your personal key. Run \`kylrix vault unlock\` and retry, or enable managed keys in Settings → Security.`
          : `"${existingItem.name}" is encrypted with the owner's personal key, so it cannot be diffed. Ask the owner to enable managed keys or update it from their account.`,
      );
    }

    const remoteVars = existingItem ? parseEnvContent(stripRepoSyncMeta(remoteRaw)) : {};
    const diff = diffEnvMaps(parsed, remoteVars);
    // Local wins on conflicts; remote-only keys survive unless --prune is explicit.
    const merged = opts.prune ? { ...parsed } : { ...remoteVars, ...parsed };

    const storedContent = formatEnvLines(merged, true);

    const payload: Record<string, any> = {
      name: requestedName || existingItem?.name || secretName,
      customFields: formatEnvCustomFields(merged),
      isEnv: true,
      itemType: 'env',
    };
    if (identity.repoUri) payload.url = `https://${identity.repoUri}`;
    if (opts.isPublic) payload.isPublic = true;

    let item: any = null;
    let created = false;
    if (client) {
      if (existingItem?.id) {
        item = await client.vault.update(existingItem.id, payload, { mek: session?.mekHex });
      } else {
        item = await client.vault.create(payload, {
          mek: session?.mekHex,
          workspaceId: opts.workspace,
        });
        created = true;
      }
    } else if (existingItem?.id) {
      item = LocalStore.updateVault(existingItem.id, payload);
    } else {
      item = LocalStore.createVault(payload);
      created = true;
    }

    let rewritten = false;
    if (opts.namesOnly && item?.id) {
      fs.writeFileSync(filePath, rewriteEnvNamesOnly(storedContent, item.id), {
        encoding: 'utf-8',
        mode: 0o600,
      });
      rewritten = true;
    }

    if (opts.json) {
      printJson({
        ...item,
        file: path.relative(process.cwd(), filePath) || filePath,
        namesOnly: rewritten,
        created,
        matchedBy,
        repo: identity,
        diff,
      });
      return;
    }

    printSuccess(`Pushed ${keyCount} environment variable(s) from ${pc.dim(opts.file || '.env')} to secret "${pc.bold(item.name || item.id)}" (ID: ${pc.cyan(item.id)}) [${isAuthed ? 'Cloud' : 'Local'}]`);

    if (identity.repoUri) {
      const where = identity.repoPath ? ` (${identity.repoPath})` : ' (root)';
      console.log(pc.dim(`Repo: ${identity.repoUri}${where}${matchedBy ? ` · matched by ${matchedBy}` : ' · new bundle'}`));
    }
    const summary = [
      `+${diff.added.length} added`,
      `~${diff.updated.length} updated`,
      `=${diff.unchanged.length} unchanged`,
    ];
    if (diff.remoteOnly.length) summary.push(`!${diff.remoteOnly.length} remote-only kept`);
    console.log(pc.dim(summary.join(' · ')));
    if (diff.remoteOnly.length && !opts.prune) {
      console.log(pc.dim('Remote-only keys were kept. Pass --prune to remove them.'));
    }

    if (rewritten) {
      console.log(pc.dim(`Rewrote ${path.relative(process.cwd(), filePath) || filePath} to name-only placeholders; values now load only via \`kylrix env run -- <command>\`.`));
    } else {
      console.log(pc.dim(`Tip: re-run with --names-only to strip values from the file and keep only SECRETS_ID.`));
    }
  } catch (err: any) {
    printError('Failed to push environment variables to vault', err);
    process.exit(1);
  }
}

export async function pruneEnvCommand(
  idOrUrl: string | undefined,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    sample?: string;
    apply?: boolean;
    dryRun?: boolean;
    json?: boolean;
  }
) {
  try {
    const samplePath = path.resolve(process.cwd(), opts.sample || 'env.example');
    if (!fs.existsSync(samplePath)) {
      throw new Error(`Sample file not found: ${samplePath}`);
    }
    const sampleRaw = fs.readFileSync(samplePath, 'utf-8');
    const sampleKeys = parseEnvSampleKeys(sampleRaw);
    if (sampleKeys.length === 0) {
      throw new Error(`Sample file has no environment variable names: ${samplePath}`);
    }

    const isAuthed = hasAuth(opts);
    const session = getVaultSession();
    const identity = resolveRepoIdentity();
    let target = idOrUrl ? targetIdFromReference(idOrUrl) : (resolveSecretsId() || '').trim();

    if (!target) {
      const items = isAuthed
        ? await getClient(opts)
            .vault.list({ limit: 100, workspaceId: opts.workspace, mek: session?.mekHex })
            .then((listed: any) => listed?.items || (Array.isArray(listed) ? listed : []))
            .catch(() => [])
        : LocalStore.listVault();
      const match = matchEnvSyncTarget(items, identity);
      if (match) target = match.item.id;
    }
    if (!target) {
      throw new Error(
        'No secret specified. Pass an id or public link, or keep SECRETS_ID in .env.local.',
      );
    }

    const dryRun = !opts.apply;
    if (isAuthed) {
      const result = await getClient(opts).vault.prune(
        target,
        { sample: sampleRaw, keys: sampleKeys, dryRun },
        { mek: session?.mekHex },
      );
      if (opts.json) {
        printJson(result);
        return;
      }
      printSuccess(
        `${dryRun ? 'Preview' : 'Pruned'} "${pc.bold(result.name || target)}": keep ${result.keptCount}, remove ${result.removedCount} of ${result.totalBefore}`,
      );
      console.log(pc.dim(`Sample keys: ${result.sampleCount} from ${path.basename(samplePath)}`));
      console.log(pc.dim(`Keep: ${(result.kept || []).join(', ') || 'none'}`));
      console.log(pc.dim(`Remove: ${(result.removed || []).join(', ') || 'none'}`));
      if (dryRun) {
        printInfo('Dry run only. Re-run with --apply to prune these variables.');
      }
      return;
    }

    const local = LocalStore.getVault(target);
    if (!local) {
      throw new Error(`Could not resolve environment secret "${target}".`);
    }
    const vars = parseEnvContent(envTextOf(local));
    const allowed = new Set(sampleKeys);
    const allKeys = Object.keys(vars);
    const keptEntries = Object.entries(vars).filter(([key]) => key === 'SECRETS_ID' || allowed.has(key));
    const removed = allKeys.filter((key) => key !== 'SECRETS_ID' && !allowed.has(key));
    const result = {
      id: local.id,
      name: local.name || local.id,
      dryRun,
      applied: !dryRun,
      kept: keptEntries.map(([key]) => key),
      removed,
      keptCount: keptEntries.length,
      removedCount: removed.length,
      sampleCount: sampleKeys.length,
      totalBefore: allKeys.filter((key) => key !== 'SECRETS_ID').length,
    };
    if (!dryRun) {
      LocalStore.updateVault(local.id, {
        name: local.name,
        customFields: formatEnvCustomFields(Object.fromEntries(keptEntries)),
        isEnv: true,
        itemType: 'env',
      });
    }
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(
      `${dryRun ? 'Preview' : 'Pruned'} "${pc.bold(result.name)}": keep ${result.keptCount}, remove ${result.removedCount} of ${result.totalBefore}`,
    );
    console.log(pc.dim(`Sample keys: ${result.sampleCount} from ${path.basename(samplePath)}`));
    console.log(pc.dim(`Keep: ${result.kept.join(', ') || 'none'}`));
    console.log(pc.dim(`Remove: ${result.removed.join(', ') || 'none'}`));
    if (dryRun) {
      printInfo('Dry run only. Re-run with --apply to prune these variables.');
    }
  } catch (err: any) {
    printError('Failed to prune environment variables', err);
    process.exit(1);
  }
}

export async function listEnvsCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  json?: boolean;
  limit?: string;
  all?: boolean;
  page?: string;
}) {
  try {
    const isAuthed = hasAuth(opts);
    const session = getVaultSession();
    const limit = opts.all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 50);
    const page = opts.page ? Math.max(1, parseInt(opts.page, 10)) : 1;

    const allItems = isAuthed
      ? await getClient(opts).vault.list({
          limit: 100,
          workspaceId: opts.workspace,
          mek: session?.mekHex,
        })
      : LocalStore.listVault();

    const envItems = (allItems || []).filter(isEnvItem);
    const total = envItems.length;

    let sliced = envItems;
    if (limit > 0) {
      const offset = (page - 1) * limit;
      sliced = envItems.slice(offset, offset + limit);
    }

    if (opts.json) {
      printJson({ items: sliced, total, page, limit });
      return;
    }

    const rows = sliced.map((v: any) => {
      const meta = itemRepoSyncMeta(v);
      return {
        id: v.id,
        name: v.name,
        repo: meta.repoUri ? `${meta.repoUri}${meta.repoPath ? `/${meta.repoPath}` : ''}` : '-',
        variables: v.customFields ? Object.keys(parseEnvContent(envTextOf(v))).length : '-',
        access: v.isPublic ? pc.green('public') : pc.dim('private'),
        mode: isAuthed ? (v.workspaceId || 'cloud') : pc.dim('local'),
        updatedAt: v.updatedAt?.substring(0, 10) || '',
      };
    });

    printTable(rows, ['id', 'name', 'repo', 'variables', 'access', 'mode', 'updatedAt']);

    if (total > sliced.length) {
      const start = limit > 0 ? (page - 1) * limit + 1 : 1;
      const end = limit > 0 ? Math.min(page * limit, total) : total;
      console.log(pc.dim(`\nShowing ${start}–${end} of ${total} environment secret sets. Use --page <N> or --all to view more.`));
    }
  } catch (err: any) {
    printError('Failed to list environment secrets', err);
    process.exit(1);
  }
}
